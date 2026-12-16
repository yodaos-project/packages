const TILE_ORIGIN = 'https://t0.tianditu.gov.cn';
const TILE_SIZE = 256;
const MIN_ZOOM = 1;
const MAX_ZOOM = 18;
const MERCATOR_LIMIT = 85.0511287798;
const MAX_IN_FLIGHT = 6;
const CACHE_TILES = 48;
const MAX_ATTEMPTS = 2;

class TileAccessError extends Error {}

function tilesForView({ width, height, longitude, latitude, zoom }) {
  const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(zoom)));
  const world = 2 ** z;
  const lat = (Math.max(-MERCATOR_LIMIT, Math.min(MERCATOR_LIMIT, latitude)) * Math.PI) / 180;
  const centerX = ((longitude + 180) / 360) * world * TILE_SIZE;
  const centerY = ((1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2) * world * TILE_SIZE;
  const left = Math.round(centerX - width / 2);
  const top = Math.round(centerY - height / 2);
  const positions = [];
  for (
    let y = Math.max(0, Math.floor(top / TILE_SIZE));
    y < world && y * TILE_SIZE < top + height;
    y++
  ) {
    for (let column = Math.floor(left / TILE_SIZE); column * TILE_SIZE < left + width; column++) {
      const x = ((column % world) + world) % world;
      const dx = column * TILE_SIZE - left;
      const dy = y * TILE_SIZE - top;
      positions.push({
        z,
        x,
        y,
        base: `vec/${z}/${x}/${y}`,
        labels: `cva/${z}/${x}/${y}`,
        bounds: [dx, dy, TILE_SIZE, TILE_SIZE],
        distance: (dx + TILE_SIZE / 2 - width / 2) ** 2 + (dy + TILE_SIZE / 2 - height / 2) ** 2,
      });
    }
  }
  positions.sort((a, b) => a.distance - b.distance);
  return { z, left, top, positions };
}

function projectCachedTiles(previous, layout, { width, height }, cache) {
  const scale = 2 ** (layout.z - previous.z);
  const tileSize = TILE_SIZE * scale;
  const world = TILE_SIZE * 2 ** layout.z;
  const wrap = Math.round((layout.left - previous.left * scale) / world) * world;
  return previous.positions.flatMap(({ base, labels, bounds: [x, y] }) => {
    const left = Math.round((x + previous.left) * scale + wrap - layout.left);
    const top = Math.round((y + previous.top) * scale - layout.top);
    if (
      !cache.has(base) ||
      left >= width ||
      top >= height ||
      left + tileSize <= 0 ||
      top + tileSize <= 0
    ) {
      return [];
    }
    return [{ base, labels, bounds: [left, top, tileSize, tileSize] }];
  });
}

async function fetchTile({ layer, z, x, y }, apiKey, signal, styleTile) {
  const url =
    `${TILE_ORIGIN}/${layer}_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0` +
    `&LAYER=${layer}&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles` +
    `&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}&tk=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    redirect: 'error',
  });
  if (response.status === 401 || response.status === 403) {
    let code;
    try {
      code = (await response.json())?.code;
    } catch {
      // Some gateways return an empty body or an HTML error page.
    }
    if (String(code) === '301012') {
      throw new TileAccessError('天地图拒绝原生 WMTS 请求（301012），请检查 key 的应用类型');
    }
    throw new TileAccessError(`天地图拒绝 WMTS 请求（HTTP ${response.status}）`);
  }
  if (!response.ok) throw new Error(`天地图瓦片请求失败（HTTP ${response.status}）`);
  return styleTile(await response.blob(), layer, signal);
}

export default function createTidituMap(
  host,
  apiKey,
  styleTile = (blob) => createImageBitmap(blob),
) {
  const cache = new Map();
  const pending = new Map();
  const failures = new Map();
  let wanted = new Map();
  let view = null;
  let layout = null;
  let drawnLayout = null;
  let fallback = [];
  let fallbackKeys = new Set();
  let accessError = null;
  let dirty = false;
  let now = 0;

  function evict() {
    for (const [key, image] of cache) {
      if (cache.size <= CACHE_TILES) break;
      if (!wanted.has(key) && !fallbackKeys.has(key)) {
        image.close();
        cache.delete(key);
      }
    }
  }

  function load(key, tile) {
    const controller = new AbortController();
    pending.set(key, controller);
    fetchTile(tile, apiKey, controller.signal, styleTile).then(
      (image) => {
        if (pending.get(key) !== controller) {
          image.close();
          return;
        }
        pending.delete(key);
        failures.delete(key);
        cache.set(key, image);
        evict();
        dirty = true;
      },
      (error) => {
        if (pending.get(key) !== controller) return;
        pending.delete(key);
        if (error instanceof TileAccessError && tile.layer === 'vec') {
          accessError = error;
          return;
        }
        failures.set(key, {
          attempts:
            error instanceof TileAccessError
              ? MAX_ATTEMPTS
              : (failures.get(key)?.attempts ?? 0) + 1,
          retryAt: now + 500,
        });
        dirty = true;
      },
    );
  }

  function drawTiles(commands, positions) {
    for (const { base, bounds } of positions) {
      commands.push({ kind: 'image', image: cache.get(base), bounds, rotation: 0 });
    }
    for (const { labels, bounds } of positions) {
      const image = cache.get(labels);
      if (image) commands.push({ kind: 'image', image, bounds, rotation: 0 });
    }
  }

  return {
    setViewport(next) {
      view = next;
      layout = next && tilesForView(next);
      fallback =
        next && drawnLayout && drawnLayout.z !== layout.z
          ? projectCachedTiles(drawnLayout, layout, next, cache)
          : [];
      fallbackKeys = new Set(fallback.flatMap(({ base, labels }) => [base, labels]));
      wanted = new Map();
      if (layout) {
        for (const tile of layout.positions) wanted.set(tile.base, { ...tile, layer: 'vec' });
        for (const tile of layout.positions) wanted.set(tile.labels, { ...tile, layer: 'cva' });
      }
      for (const [key, controller] of pending) {
        if (!wanted.has(key)) {
          pending.delete(key);
          controller.abort();
        }
      }
      for (const key of failures.keys()) {
        if (!wanted.has(key)) failures.delete(key);
      }
      for (const key of wanted.keys()) {
        const image = cache.get(key);
        if (image) {
          cache.delete(key);
          cache.set(key, image);
        }
      }
      evict();
      dirty = true;
    },

    tick(time) {
      now = time;
      if (accessError) throw accessError;
      if (!view) return;
      for (const [key, tile] of wanted) {
        if (pending.size >= MAX_IN_FLIGHT) break;
        if (cache.has(key) || pending.has(key)) continue;
        const failure = failures.get(key);
        if (!failure || (failure.attempts < MAX_ATTEMPTS && now >= failure.retryAt)) {
          load(key, tile);
        }
      }
      if (!dirty) return;

      const bases = layout.positions.filter(({ base }) => cache.has(base));
      const basesComplete = bases.length === layout.positions.length;
      const commands = [];
      if (
        bases.length === 0 &&
        layout.positions.every(({ base }) => failures.get(base)?.attempts >= MAX_ATTEMPTS)
      ) {
        throw new Error('天地图底图瓦片加载失败');
      }
      if (!basesComplete) drawTiles(commands, fallback);
      drawTiles(commands, bases);
      if (commands.length === 0) return;
      host.present({ width: view.width, height: view.height, commands });
      if (basesComplete || fallback.length === 0) {
        drawnLayout = layout;
        fallback = [];
        fallbackKeys.clear();
        evict();
      }
      dirty = false;
    },

    dispose() {
      for (const controller of pending.values()) controller.abort();
      pending.clear();
      for (const image of cache.values()) image.close();
      cache.clear();
      wanted.clear();
    },
  };
}
