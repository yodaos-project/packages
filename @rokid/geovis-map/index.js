export const GeovisMap = '@rokid/geovis-map';

export default async function createMapProvider(host) {
  const { default: getToken } = await import('./.ink-private/deployment-config.js').catch(() => {
    throw new Error('星图部署配置缺少 .ink-private/deployment-config.js');
  });
  if (typeof getToken !== 'function') {
    throw new Error('星图部署配置须默认导出取 token 的函数');
  }
  const token = await getToken();
  if (typeof token !== 'string' || token.trim() === '') {
    throw new Error('星图未取得可用的 token');
  }

  const [{ default: createGeovisMap }, { geovisWorker }] = await Promise.all([
    import('./provider.js'),
    import('./vendor/geovis-worker.js').catch(() => {
      throw new Error('缺少星图 SDK Worker，请在部署前运行 npm ci');
    }),
  ]);
  return createGeovisMap(host, token.trim(), geovisWorker);
}
