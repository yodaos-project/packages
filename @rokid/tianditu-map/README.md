# 天地图 Host Package

从 `@rokid/tianditu-map` 导入 `TidituMap`，绑定到 Ink 的地图组件。

```ink
<script setup>
import { TidituMap } from '@rokid/tianditu-map';

export default {
  data: { TidituMap, longitude: 113.9433, latitude: 22.5325 },
};
</script>

<page>
  <map
    provider="{{TidituMap}}"
    longitude="{{longitude}}"
    latitude="{{latitude}}"
    zoom="15"
    style="width: 100%; height: 255px;"
  />
</page>
```

底图使用天地图 Web 墨卡托 WMTS 的 `vec_w`，上面叠加中文注记
`cva_w`。天地图将这套线划地图称为矢量底图，WMTS `GetTile` 提供已渲染的
256 × 256 图片。本包用 `fetch` 和 `createImageBitmap` 读取瓦片并提交给
Ink 绘制。支持 1–18 级缩放。

## 地图主题

在部署配置中导出 `tileTheme`。使用 `default` 显示天地图原样瓦片，或使用
`greenonly` 显示适合单绿眼镜的黑底轮廓与绿色中文注记。

```js
export const tileTheme = 'greenonly';
```

单绿主题在瓦片下载后提取颜色边界，处理好的图片随瓦片一起缓存。PNG 解码器
打包自 fast-png 8.0.0，仅在单绿主题加载，许可证见
[THIRD_PARTY_LICENSES](./THIRD_PARTY_LICENSES)。

缩放时先按新比例显示已有缓存瓦片，再用逐张就绪的新瓦片覆盖。

## 部署

在包内创建 `.ink-private/deployment-config.js`。以
[配置示例](./deployment-config.example.js)为起点，默认导出一个返回 key
字符串的异步函数，由函数调用平台鉴权后的 HTTPS 接口。选择授权原生 WMTS
请求的 key。浏览器端 key 在原生环境可能返回权限类型错误 `301012`。

`provider` 需要 [Ink #990](https://github.com/jsar-project/ink/pull/990) 的支持。从本仓库根目录运行时，可以挂载 `./@rokid` 目录。

```sh
ink-open --host-packages-dir ./@rokid /path/to/demo.ink
```

[天地图地图服务](http://lbs.tianditu.gov.cn/server/MapService.html)
