export const TidituMap = '@rokid/tianditu-map';

export default async function createMapProvider(host) {
  const { default: getApiKey, tileTheme = 'default' } =
    await import('./.ink-private/deployment-config.js').catch(() => {
      throw new Error('天地图需要 .ink-private/deployment-config.js 提供取 key 的函数');
    });
  if (typeof getApiKey !== 'function') {
    throw new Error('天地图部署配置须默认导出取 key 的函数');
  }
  const apiKey = await getApiKey();
  if (typeof apiKey !== 'string' || apiKey.trim() === '') {
    throw new Error('天地图未取得可用的 key');
  }
  if (tileTheme !== 'default' && tileTheme !== 'greenonly') {
    throw new Error('天地图 tileTheme 只支持 default 和 greenonly');
  }
  if (tileTheme === 'greenonly' && typeof createImageProcessor !== 'function') {
    throw new Error('天地图单绿主题需要支持 edges 和 colorize 的图像处理 API');
  }
  const styleTile =
    tileTheme === 'greenonly' ? (await import('./greenonly.js')).default : undefined;
  const { default: createTidituMap } = await import('./provider.js');
  return createTidituMap(host, apiKey.trim(), styleTile);
}
