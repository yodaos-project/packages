const TILE_SIZE = 256;
const GREEN = '#40ff5e';

export default async function greenonly(blob, layer, signal) {
  const source = createImageProcessor(blob);
  const plan =
    layer === 'vec'
      ? source.edges({ threshold: 6, gain: 2.7, maxIntensity: 176 }).colorize({ color: GREEN })
      : source.colorize({ color: GREEN, inputRange: [114.5, 242], invert: true });
  const bitmap = await plan.toImageBitmap({ signal });
  if (bitmap.width !== TILE_SIZE || bitmap.height !== TILE_SIZE) {
    bitmap.close();
    throw new Error('天地图瓦片尺寸不符合 WMTS 服务定义');
  }
  return bitmap;
}
