import { convertIndexedToRgb, decode } from './vendor/png-decoder.js';

const TILE_SIZE = 256;
const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
const ALPHA_SHIFT = LITTLE_ENDIAN ? 24 : 0;
const GREEN_PIXELS = Uint32Array.from({ length: 256 }, (_, intensity) => {
  const red = Math.round((intensity * 64) / 255);
  const blue = Math.round((intensity * 94) / 255);
  return LITTLE_ENDIAN
    ? red | (intensity << 8) | (blue << 16)
    : (red << 24) | (intensity << 16) | (blue << 8);
});

function edgeIntensity(edge) {
  return Math.min(176, Math.max(0, (edge - 6) * 2.7));
}

function labelIntensity(luminance) {
  // Light halos become dark so labels remain legible over roads.
  return Math.min(255, Math.max(0, (242 - luminance) * 2));
}

function paletteEdge(palette, differences, a, b) {
  const key = (a << 8) | b;
  let intensity = differences[key];
  if (intensity === 0) {
    const first = palette[a];
    const second = palette[b];
    const edge = Math.max(
      Math.abs(first[0] - second[0]),
      Math.abs(first[1] - second[1]),
      Math.abs(first[2] - second[2]),
    );
    intensity = Math.round(edgeIntensity(edge)) + 1;
    differences[key] = intensity;
    differences[(b << 8) | a] = intensity;
  }
  return intensity - 1;
}

function recolorIndexed(tile, pixels, layer) {
  const { data, palette, width, height } = tile;
  const target = new Uint32Array(pixels.buffer, pixels.byteOffset, pixels.length / 4);
  const alpha = Uint32Array.from(palette, (color) => (color[3] ?? 255) << ALPHA_SHIFT);

  if (layer !== 'vec') {
    const labels = Uint32Array.from(palette, ([r, g, b], index) => {
      const intensity = Math.round(labelIntensity(r * 0.2126 + g * 0.7152 + b * 0.0722));
      return GREEN_PIXELS[intensity] | alpha[index];
    });
    for (let index = 0; index < data.length; index++) target[index] = labels[data[index]];
    return;
  }

  // Cache the contrast between adjacent palette indices instead of expanding
  // every source pixel to RGB and recalculating the same color difference.
  const differences = new Uint8Array(256 * 256);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    const nextRow = y + 1 < height ? row + width : row;
    for (let x = 0; x < width; x++) {
      const index = row + x;
      const color = data[index];
      const right = x + 1 < width ? data[index + 1] : color;
      const below = data[nextRow + x];
      const horizontal = color === right ? 0 : paletteEdge(palette, differences, color, right);
      const vertical = color === below ? 0 : paletteEdge(palette, differences, color, below);
      target[index] = GREEN_PIXELS[Math.max(horizontal, vertical)] | alpha[color];
    }
  }
}

function colorDifference(pixels, a, b, color) {
  const red = Math.abs(pixels[a] - pixels[b]);
  if (!color) return red;
  return Math.max(
    red,
    Math.abs(pixels[a + 1] - pixels[b + 1]),
    Math.abs(pixels[a + 2] - pixels[b + 2]),
  );
}

function scaleGreen(pixels, index, intensity, alpha) {
  pixels[index] = intensity * (64 / 255);
  pixels[index + 1] = intensity;
  pixels[index + 2] = intensity * (94 / 255);
  pixels[index + 3] = alpha;
}

function outlineBasemap(source, channels, target, width, height) {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      const center = index * channels;
      const right = x + 1 < width ? center + channels : center;
      const below = y + 1 < height ? center + width * channels : center;
      const edge = Math.max(
        colorDifference(source, center, right, channels >= 3),
        colorDifference(source, center, below, channels >= 3),
      );
      const intensity = edgeIntensity(edge);
      const alpha = channels % 2 === 0 ? source[center + channels - 1] : 255;
      scaleGreen(target, index * 4, intensity, alpha);
    }
  }
}

function recolorLabels(source, channels, target) {
  for (let index = 0; index < target.length / 4; index++) {
    const offset = index * channels;
    const luminance =
      channels >= 3
        ? source[offset] * 0.2126 + source[offset + 1] * 0.7152 + source[offset + 2] * 0.0722
        : source[offset];
    const intensity = labelIntensity(luminance);
    const alpha = channels % 2 === 0 ? source[offset + channels - 1] : 255;
    scaleGreen(target, index * 4, intensity, alpha);
  }
}

export default async function greenonly(blob, layer) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const header = new DataView(bytes.buffer);
  if (
    bytes.length < 24 ||
    header.getUint32(16) !== TILE_SIZE ||
    header.getUint32(20) !== TILE_SIZE
  ) {
    throw new Error('天地图瓦片尺寸不符合 WMTS 服务定义');
  }
  const tile = decode(bytes);
  if (!tile.palette && tile.depth !== 8) {
    throw new Error('天地图单绿主题需要索引色或 8 位通道的 PNG');
  }
  const image = new ImageData(tile.width, tile.height);
  if (tile.palette && tile.depth === 8) {
    recolorIndexed(tile, image.data, layer);
    return createImageBitmap(image);
  }
  const pixels = tile.palette ? convertIndexedToRgb(tile) : tile.data;
  const channels = tile.palette ? tile.palette[0].length : tile.channels;
  if (layer === 'vec') {
    outlineBasemap(pixels, channels, image.data, tile.width, tile.height);
  } else {
    recolorLabels(pixels, channels, image.data);
  }
  return createImageBitmap(image);
}
