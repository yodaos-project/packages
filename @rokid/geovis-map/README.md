# 星图地球 Host Package

通过 `@rokid/geovis-map` 为 Ink 的 `<map>` 提供星图地球矢量底图。底图以黑底绿线绘制道路和建筑轮廓，街道名称来自瓦片数据。

## 安装

在这个目录执行以下命令。安装脚本会将锁定的 `@gvol-org/open-mapbox-sdk@1.0.3` 中的官方 Worker 复制到 `vendor/geovis-worker.js`，供 Ink 加载。

```sh
npm ci
mkdir -p .ink-private
cp deployment-config.example.js .ink-private/deployment-config.js
```

部署配置默认导出一个返回 token 的函数，支持异步请求。为应用配置已开通星图「矢量地图（PBF）」权限的静态 token。将准备好的包目录挂载到 Ink 的 host packages 下，部署时一并提供 `vendor/geovis-worker.js` 和 `.ink-private/deployment-config.js`。

## 在页面里使用

```ink
<script setup>
import { GeovisMap } from '@rokid/geovis-map';

export default {
  data: {
    GeovisMap,
    longitude: 120.15405,
    latitude: 30.27303,
    zoom: 16,
  },
};
</script>

<page>
  <map
    provider="{{GeovisMap}}"
    enable-pan="{{true}}"
    longitude="{{longitude}}"
    latitude="{{latitude}}"
    zoom="{{zoom}}"
    style="width: 100%; height: 275px;"
  />
</page>
```

`provider` 和 `enable-pan` 需要 [Ink #990](https://github.com/jsar-project/ink/pull/990) 的支持。可以从本仓库根目录打开带缩放按钮的杭州示例。

```sh
ink-open --host-packages-dir ./@rokid --networking-transport native \
  --theme yodaos-sprite-greenonly @rokid/geovis-map/examples/preview.ink
```

## 渲染和覆盖范围

provider 在 QuickJS 中解码星图 PBF，并缓存绘制后的线框瓦片。平移时移动缓存瓦片，缩放时先连续调整已有瓦片的比例，再逐块替换为目标瓦片。路名随地图移动，停稳后重新避让。星图服务在 z13 提供全球数据，在 z14–18 提供中国大陆数据。[星图 PBF 接口文档](https://open.geovisearth.com/support/document?detail=client&docId=1000003)

当前解码适配使用官方 Worker 的内部接口。升级 SDK 版本时应重新验证瓦片解码、线框绘制和缩放。
