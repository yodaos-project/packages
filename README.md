# YodaOS 官方 Packages

这里维护 YodaOS 官方提供的 Ink 扩展包。应用可以从包入口导入地图 provider，并将它传给 `<map>` 的 `provider` 属性。

| 包 | 导出 | 底图 |
| --- | --- | --- |
| [`@rokid/tianditu-map`](./@rokid/tianditu-map) | `TidituMap` | 天地图 WMTS 底图与中文注记，支持单绿主题 |
| [`@rokid/geovis-map`](./@rokid/geovis-map) | `GeovisMap` | 星图地球 PBF 矢量瓦片，绘制单绿线框和街道名称 |

## 接入

使用包含 `<map provider>` 支持的 Ink 版本。[Ink #990](https://github.com/jsar-project/ink/pull/990)

按对应包的 README 准备服务授权和本地部署配置。使用 GeovisMap 时，先在包目录运行 `npm ci`，安装脚本会准备官方 SDK Worker。使用 `ink-open` 调试时，从仓库根目录传入 `--host-packages-dir ./@rokid`。
