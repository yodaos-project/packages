import { createStroke, paintPath } from './rasterize.js';

const tileSize = 256;
const cacheCapacity = 24;
const frameInterval = 15;
const labelSettleTime = 105;
const zoomDuration = 240;
const prefetchDelay = 180;
const prefetchLimit = 6;
const black = [0, 0, 0, 255];
const buildingEdge = [34, 129, 54, 255];
const minorRoad = [49, 201, 79, 255];
const majorRoad = [76, 255, 111, 255];
const textColor = [137, 255, 155, 255];
const labelSize = 14;
const buildingStroke = createStroke(buildingEdge, 0.9);
const minorStroke = createStroke(minorRoad, 1.15);
const majorStroke = createStroke(majorRoad, 1.8);
const transport = { addEventListener() {}, removeEventListener() {}, postMessage() {} };

async function decodeGeometry(worker, source, tile, rawData) {
  const { z, x, y, key } = tile;
  const request = {
    url: `https://api.open.geovisearth.com/pj/base/v1/vector/${key}?isEncrypted=true`,
  };
  try {
    await new Promise((resolve, reject) => {
      worker.loadTile(
        0,
        {
          type: 'vector',
          source: 'geovis',
          scope: '',
          uid: key,
          tileID: { overscaledZ: z, wrap: 0, canonical: { z, x, y } },
          zoom: z,
          tileZoom: z,
          tileSize,
          pixelRatio: 1,
          request,
          data: { rawData },
        },
        (error) => (error ? reject(error) : resolve()),
      );
    });
    const layers = source.loaded[key].vectorTile.layers;
    const paths = { buildings: [], roads: [] };
    for (const [layerName, featureType, target] of [
      ['A', 3, paths.buildings],
      ['I', 2, paths.roads],
    ]) {
      const layer = layers[layerName];
      if (!layer) continue;
      for (let index = 0; index < layer.length; index += 1) {
        const feature = layer.feature(index);
        if (feature.type !== featureType) continue;
        for (const ring of feature.loadGeometry()) {
          if (ring.length < (featureType === 3 ? 4 : 2)) continue;
          const points = ring.map(({ x, y }) => [x / layer.extent, y / layer.extent]);
          if (featureType === 3) {
            const first = points[0];
            const last = points.at(-1);
            if (first[0] !== last[0] || first[1] !== last[1]) points.push(first);
            target.push(points);
          } else {
            const name = feature.properties.n;
            target.push({ points, name: typeof name === 'string' ? name.trim() : '' });
          }
        }
      }
    }
    return paths;
  } finally {
    const resource = { type: 'vector', source: 'geovis', scope: '', uid: key };
    worker.abortTile(0, resource, () => {});
    worker.removeTile(0, resource, () => {});
    delete source.deduped.entries[JSON.stringify(request)];
  }
}

function layout(view) {
  const z = Math.max(13, Math.min(18, Math.round(view.zoom)));
  const world = 2 ** z;
  const latitude = Math.min(85.051129, Math.max(-85.051129, view.latitude));
  const centerX = ((view.longitude + 180) / 360) * world * tileSize;
  const centerY =
    ((1 - Math.asinh(Math.tan((latitude * Math.PI) / 180)) / Math.PI) / 2) * world * tileSize;
  const left = centerX - view.width / 2;
  const top = centerY - view.height / 2;
  const positions = [];
  for (
    let y = Math.max(0, Math.floor(top / tileSize));
    y < world && y * tileSize < top + view.height;
    y++
  ) {
    for (
      let column = Math.floor(left / tileSize);
      column * tileSize < left + view.width;
      column++
    ) {
      const x = ((column % world) + world) % world;
      positions.push({ z, x, y, column, key: `${z}/${x}/${y}` });
    }
  }
  const distance = ({ column, y }) =>
    ((column + 0.5) * tileSize - centerX) ** 2 + ((y + 0.5) * tileSize - centerY) ** 2;
  positions.sort((a, b) => distance(a) - distance(b));
  return { z, centerX, centerY, positions };
}

function roadLabelCandidate({ points, name }, width, height) {
  if (!name) return;
  const halfWidth =
    (Array.from(name, (glyph) => (/^[ -~]$/.test(glyph) ? 0.61 : 1)).reduce(
      (width, glyphWidth) => width + glyphWidth,
      0,
    ) *
      labelSize) /
      2 +
    6;
  const insetY = 12;
  const left = halfWidth + 2;
  const right = width - left;
  if (right <= left || height <= insetY * 2) return;
  let visibleLength = 0;
  let bestSegment = null;
  let segmentScore = 0;

  for (let index = 1; index < points.length; index += 1) {
    const [x, y] = points[index - 1];
    const [endX, endY] = points[index];
    const dx = endX - x;
    const dy = endY - y;
    let start = 0;
    let end = 1;
    for (const [direction, distance] of [
      [-dx, x - left],
      [dx, right - x],
      [-dy, y - insetY],
      [dy, height - insetY - y],
    ]) {
      if (direction < 0) start = Math.max(start, distance / direction);
      else if (direction > 0) end = Math.min(end, distance / direction);
      else if (distance < 0) end = -1;
    }
    if (end <= start) continue;
    const length = Math.hypot(dx, dy) * (end - start);
    visibleLength += length;
    const score = length + (Math.abs(dx) * (end - start)) / 2;
    if (score > segmentScore) {
      bestSegment = [
        [x + dx * start, y + dy * start],
        [x + dx * end, y + dy * end],
      ];
      segmentScore = score;
    }
  }
  if (!bestSegment || visibleLength < 16) return;
  return { name, halfWidth, bestSegment, score: visibleLength + segmentScore };
}

function placeRoadLabels(roads, width, height) {
  const candidates = roads.map((road) => roadLabelCandidate(road, width, height)).filter(Boolean);
  candidates.sort((a, b) => b.score - a.score);
  const labels = [];
  const usedNames = new Set();
  const limit = Math.max(4, Math.floor((width * height) / 9500));

  for (const {
    name,
    halfWidth,
    bestSegment: [[x0, y0], [x1, y1]],
  } of candidates) {
    if (labels.length >= limit) break;
    if (usedNames.has(name)) continue;
    for (const ratio of [0.5, 0.25, 0.75]) {
      const x = Math.round(x0 + (x1 - x0) * ratio);
      const y = Math.round(y0 + (y1 - y0) * ratio);
      if (
        labels.some(
          (label) =>
            Math.abs(label.x - x) < label.halfWidth + halfWidth && Math.abs(label.y - y) < 23,
        )
      )
        continue;
      labels.push({ name, x, y, halfWidth });
      usedNames.add(name);
      break;
    }
  }
  return labels;
}

function drawRoadLabels(commands, labels) {
  // Apply a glyph halo over intersecting roads without drawing a filled label box.
  for (const { name, x, y } of labels) {
    for (const [dx, dy] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      commands.push({
        kind: 'text',
        text: name,
        position: [x + dx, y + dy],
        color: black,
        size: labelSize,
      });
    }
    commands.push({
      kind: 'text',
      text: name,
      position: [x, y],
      color: textColor,
      size: labelSize,
    });
  }
}

export default function createGeovisMap(host, token, geovisWorker) {
  const Worker = geovisWorker();
  const worker = new Worker(transport);
  worker.setLayers(0, { scope: '', layers: [] }, () => {});
  worker.spriteLoaded(0, { scope: '', isLoaded: true });
  const source = worker.getWorkerSource(0, 'vector', 'geovis', '');
  // Ink supplies tile bytes directly. Let the Worker consume the cached response synchronously.
  source.deduped.scheduler = undefined;

  const cache = new Map();
  const pending = new Map();
  const ready = [];
  const failures = new Set();
  let view = null;
  let camera = null;
  let previous = null;
  let displayZoom = null;
  let zoomTransition = null;
  let warmTiles = [];
  let warmAfter = Infinity;
  let lastRequestedZoom = null;
  let namedParent = [];
  let labelOrigin = null;
  let labelDeadline = 0;
  let labelsDirty = true;
  let dirty = false;
  let rasterJob = null;
  let rasterizing = false;
  let lastTick = 0;
  let lastFrame = -Infinity;

  function finishRequest(key, controller, failed) {
    if (pending.get(key) !== controller) return;
    pending.delete(key);
    if (failed && !controller.signal.aborted) failures.add(key);
    dirty = true;
  }

  function fetchTile(tile) {
    const { key } = tile;
    if (cache.has(key) || pending.has(key) || failures.has(key)) return;
    const controller = new AbortController();
    pending.set(key, controller);
    const url = `https://api.open.geovisearth.com/pj/base/v1/vector/${key}?format=pbf&isEncrypted=true&token=${encodeURIComponent(token)}`;
    fetch(url, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
      redirect: 'error',
    })
      .then((response) => {
        const type = response.headers.get('content-type');
        if (!response.ok || !type?.includes('protobuf')) throw new Error('Tile request failed');
        return response.arrayBuffer();
      })
      .then((rawData) => {
        if (pending.get(key) === controller) ready.push({ tile, rawData, controller });
      })
      .catch(() => finishRequest(key, controller, true));
  }

  function rasterizeSome(now) {
    if (!rasterJob) return;
    const { tile, controller, paths, data, pixels } = rasterJob;
    const { key } = tile;
    const deadline = Date.now() + (now < labelDeadline ? 4 : 8);
    const pathCount = paths.buildings.length + paths.roads.length;

    while (rasterJob.index < pathCount && Date.now() < deadline) {
      const index = rasterJob.index++;
      if (index < paths.buildings.length) {
        paintPath(pixels, tileSize, paths.buildings[index], buildingStroke);
      } else {
        const { points } = paths.roads[index - paths.buildings.length];
        const dx = (points[0][0] - points.at(-1)[0]) * tileSize;
        const dy = (points[0][1] - points.at(-1)[1]) * tileSize;
        const stroke = dx * dx + dy * dy > 80 * 80 ? majorStroke : minorStroke;
        paintPath(pixels, tileSize, points, stroke);
      }
    }
    if (rasterJob.index < pathCount) return;
    rasterJob = null;

    (pathCount ? createImageBitmap(data) : Promise.resolve(null))
      .then((image) => {
        if (pending.get(key) === controller) {
          cacheTile(tile, { image, namedRoads: paths.roads.filter((road) => road.name) });
          labelsDirty = true;
        } else {
          image?.close();
        }
        finishRequest(key, controller, false);
      })
      .catch(() => finishRequest(key, controller, true))
      .finally(() => {
        rasterizing = false;
      });
  }

  function cacheTile(tile, entry) {
    cache.set(tile.key, { tile, ...entry });
    const previousTiles = previous && previous.z !== camera.z ? cachedFallback(previous.z) : [];
    const visible = new Set(
      [...camera.positions, ...namedParent, ...warmTiles, ...previousTiles].map((tile) => tile.key),
    );
    const capacity = Math.max(cacheCapacity, visible.size);
    for (const [oldKey, oldEntry] of cache) {
      if (cache.size <= capacity) break;
      if (visible.has(oldKey)) continue;
      oldEntry.image?.close();
      cache.delete(oldKey);
    }
  }

  function processNextTile() {
    if (rasterizing || !camera || !ready.length) return;
    const byKey = new Map(ready.map(({ tile }, index) => [tile.key, index]));
    let visibleIndex = -1;
    for (const { key } of [...camera.positions, ...namedParent]) {
      if (!byKey.has(key)) continue;
      visibleIndex = byKey.get(key);
      break;
    }
    if (visibleIndex < 0) {
      const fallback = fallbackLevels();
      visibleIndex = ready.findIndex(
        ({ tile }) =>
          fallback.includes(tile.z) && isWithinView(tileBounds(wrapTile(tile), displayZoom)),
      );
    }
    if (visibleIndex < 0) {
      for (const { key } of warmTiles) {
        if (!byKey.has(key)) continue;
        visibleIndex = byKey.get(key);
        break;
      }
    }
    if (visibleIndex < 0) {
      for (const { tile, controller } of ready.splice(0))
        finishRequest(tile.key, controller, false);
      return;
    }
    const [{ tile, controller, rawData }] = ready.splice(visibleIndex, 1);
    const { key } = tile;
    rasterizing = true;
    decodeGeometry(worker, source, tile, rawData)
      .then((paths) => {
        if (pending.get(key) !== controller) {
          rasterizing = false;
          return;
        }
        const data = new ImageData(tileSize, tileSize);
        rasterJob = {
          tile,
          controller,
          paths,
          data,
          pixels: new Uint32Array(data.data.buffer),
          index: 0,
        };
      })
      .catch(() => {
        finishRequest(key, controller, true);
        rasterizing = false;
      });
  }

  function viewportTiles(tileZoom, renderZoom) {
    if (tileZoom === camera.z && renderZoom === camera.z) return camera.positions;
    const scale = 2 ** (renderZoom - tileZoom);
    return layout({
      ...view,
      zoom: tileZoom,
      width: view.width / scale,
      height: view.height / scale,
    }).positions;
  }

  function wrapTile(tile) {
    const { z, x } = tile;
    const world = 2 ** z;
    const center = (camera.centerX * 2 ** (z - camera.z)) / tileSize;
    const column = x + Math.round((center - x - 0.5) / world) * world;
    return { ...tile, column };
  }

  function isWithinView([x, y, span]) {
    return x < view.width && x + span > 0 && y < view.height && y + span > 0;
  }

  function fallbackLevels() {
    return [...new Set([camera.z - 1, lastRequestedZoom, previous?.z])].filter(
      (z) => z >= 13 && z <= 18 && z !== camera.z,
    );
  }

  function cachedFallback(z) {
    const tiles = [];
    for (const { tile } of cache.values()) {
      if (tile.z !== z) continue;
      const wrapped = wrapTile(tile);
      if (isWithinView(tileBounds(wrapped, displayZoom))) tiles.push(wrapped);
    }
    return tiles;
  }

  function tileBounds(tile, renderZoom = camera.z) {
    const scale = 2 ** (renderZoom - camera.z);
    const span = tileSize * 2 ** (renderZoom - tile.z);
    const x = tile.column * span - camera.centerX * scale + view.width / 2;
    const y = tile.y * span - camera.centerY * scale + view.height / 2;
    return [x, y, span, span];
  }

  function updateDisplayZoom(now) {
    if (!zoomTransition) return;
    const { from, to, started } = zoomTransition;
    const progress = Math.min(1, (now - started) / zoomDuration);
    displayZoom = from + (to - from) * (1 - (1 - progress) ** 3);
    if (progress === 1) zoomTransition = null;
  }

  function prefetchZoomOut(now) {
    if (now < warmAfter || zoomTransition || camera.z <= 13) return;
    if (camera.positions.some(({ key }) => !cache.has(key))) return;
    warmAfter = Infinity;
    const z = camera.z - 1;
    warmTiles = viewportTiles(z, z).slice(0, prefetchLimit);
    for (const tile of warmTiles) fetchTile(tile);
  }

  function addNamedRoads(roads, tile) {
    const bounds = tileBounds(tile);
    if (!isWithinView(bounds)) return;
    const [x, y, span] = bounds;
    for (const { points, name } of cache.get(tile.key).namedRoads) {
      roads.push({ name, points: points.map(([px, py]) => [x + px * span, y + py * span]) });
    }
  }

  function prepareLabels(tiles, allVisible) {
    const { width, height } = view;
    const roads = [];
    for (const tile of tiles) addNamedRoads(roads, tile);
    let labels = placeRoadLabels(roads, width, height);
    if (camera.z > 16 && labels.length < 3 && allVisible) {
      const scale = 2 ** (camera.z - 16);
      namedParent = layout({
        ...view,
        zoom: 16,
        width: width / scale,
        height: height / scale,
      }).positions;
      for (const tile of namedParent) {
        if (cache.has(tile.key)) addNamedRoads(roads, tile);
        else fetchTile(tile);
      }
      labels = placeRoadLabels(roads, width, height);
    }
    labelOrigin = { camera, labels };
    labelsDirty = false;
  }

  function visibleLabels() {
    if (!labelOrigin) return [];
    const { camera: origin, labels } = labelOrigin;
    const scale = 2 ** (displayZoom - origin.z);
    const currentScale = 2 ** (displayZoom - camera.z);
    const world = tileSize * 2 ** displayZoom;
    const dx = origin.centerX * scale - camera.centerX * currentScale;
    const wrap = dx - Math.round(dx / world) * world;
    const dy = origin.centerY * scale - camera.centerY * currentScale;
    const cx = view.width / 2;
    const cy = view.height / 2;
    const visible = [];
    for (const label of labels) {
      const { halfWidth } = label;
      const x = Math.round(cx + (label.x - cx) * scale + wrap);
      const y = Math.round(cy + (label.y - cy) * scale + dy);
      if (x <= halfWidth || x >= view.width - halfWidth || y < 12 || y >= view.height - 12)
        continue;
      if (
        scale < 1 &&
        visible.some((p) => Math.abs(p.x - x) < p.halfWidth + halfWidth && Math.abs(p.y - y) < 23)
      )
        continue;
      visible.push({ ...label, x, y });
    }
    return visible;
  }

  function drawTiles(commands, tiles, replace) {
    for (const tile of tiles) {
      const { image } = cache.get(tile.key);
      const bounds = tileBounds(tile, displayZoom);
      if (!isWithinView(bounds)) continue;
      if (replace) commands.push({ kind: 'rect', bounds, color: black });
      if (image) commands.push({ kind: 'image', image, bounds, rotation: 0 });
    }
  }

  function paint() {
    const { width, height } = view;
    const commands = [];
    const currentTiles = camera.positions.filter((tile) => cache.has(tile.key));
    const allVisible = currentTiles.length === camera.positions.length;
    const resting = !zoomTransition;
    const targetSettled = camera.positions.every(({ key }) => cache.has(key) || failures.has(key));

    const fallbackZooms = allVisible && displayZoom >= camera.z ? [] : fallbackLevels();
    const fallbackLayers = fallbackZooms.map(cachedFallback);
    // Replace the exact footprint of a ready tile while keeping the backdrop elsewhere.
    for (const tiles of fallbackLayers) drawTiles(commands, tiles, commands.length > 0);
    drawTiles(commands, currentTiles, commands.length > 0);

    if (resting && labelsDirty && lastTick >= labelDeadline && (targetSettled || !labelOrigin)) {
      const fallback = fallbackLayers.at(-1) ?? [];
      prepareLabels(currentTiles.length ? currentTiles : fallback, allVisible);
    }
    drawRoadLabels(commands, visibleLabels());

    if (!commands.length) {
      const loading = camera.positions.some((tile) => pending.has(tile.key));
      const failed = camera.positions.some((tile) => failures.has(tile.key));
      const text = loading
        ? '正在加载星图地图…'
        : failed
          ? '瓦片加载失败，切换缩放重试'
          : '这里没有道路或建筑数据';
      commands.push({
        kind: 'text',
        text,
        position: [width / 2, height / 2],
        color: textColor,
        size: 18,
      });
    }
    if (resting && allVisible) previous = camera;
    host.present({ width, height, commands });
  }

  function cancelRequests() {
    for (const controller of pending.values()) controller.abort();
    pending.clear();
    ready.length = 0;
    if (rasterJob) {
      rasterJob = null;
      rasterizing = false;
    }
  }

  return {
    setViewport(next) {
      if (!next) {
        view = null;
        camera = null;
        namedParent = [];
        labelOrigin = null;
        previous = null;
        displayZoom = null;
        zoomTransition = null;
        warmTiles = [];
        lastRequestedZoom = null;
        cancelRequests();
        return;
      }
      const sameSize = view && view.width === next.width && view.height === next.height;
      const nextCamera = layout(next);
      const zooming = sameSize && camera && nextCamera.z !== camera.z;
      const panning =
        sameSize &&
        camera &&
        nextCamera.z === camera.z &&
        (nextCamera.centerX !== camera.centerX || nextCamera.centerY !== camera.centerY);
      if (zooming) {
        lastRequestedZoom = camera.z;
        zoomTransition = { from: displayZoom, to: nextCamera.z, started: lastTick };
        labelDeadline = lastTick + zoomDuration;
        namedParent = [];
        failures.clear();
      } else if (panning) {
        labelDeadline = Math.max(labelDeadline, lastTick + labelSettleTime);
      } else if (!sameSize || displayZoom === null) {
        displayZoom = nextCamera.z;
        zoomTransition = null;
        labelOrigin = null;
        labelDeadline = 0;
        namedParent = [];
        failures.clear();
      }
      view = next;
      camera = nextCamera;
      warmTiles = [];
      warmAfter = Math.max(lastTick, labelDeadline) + prefetchDelay;
      labelsDirty = true;
      for (const tile of camera.positions) fetchTile(tile);
      dirty = true;
    },
    tick(now) {
      lastTick = now;
      if (!view) return;
      const animating = zoomTransition !== null;
      const readyToRelabel =
        !animating &&
        labelsDirty &&
        labelOrigin &&
        now >= labelDeadline &&
        camera.positions.every(({ key }) => cache.has(key) || failures.has(key));
      if ((dirty || animating || readyToRelabel) && now - lastFrame >= frameInterval) {
        dirty = false;
        lastFrame = now;
        updateDisplayZoom(now);
        paint();
      }
      rasterizeSome(now);
      processNextTile();
      prefetchZoomOut(now);
    },
    dispose() {
      cancelRequests();
      for (const { image } of cache.values()) image?.close();
      cache.clear();
    },
  };
}
