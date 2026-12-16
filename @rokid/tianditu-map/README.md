# Tianditu Map for AIUI

`@rokid/tianditu-map` exports `TidituMap`, a provider for AIUI's `<map>` component. It combines the Tianditu Web Mercator basemap (`vec_w`) with its Chinese annotation layer (`cva_w`). The WMTS service delivers these layers as 256 × 256 rendered image tiles. The provider supports zoom levels 1–18.

## Configuration

Use an [AIUI-compatible runtime with map provider support](../../README.md#requirements) and a Tianditu key authorized for native WMTS requests. From the repository root, copy the [configuration template](./deployment-config.example.js).

```sh
mkdir -p @rokid/tianditu-map/.ink-private
cp @rokid/tianditu-map/deployment-config.example.js \
  @rokid/tianditu-map/.ink-private/deployment-config.js
```

Edit `.ink-private/deployment-config.js` inside the package so its default export is a function that returns a non-empty key string or a promise for one. For a managed deployment, the function can fetch the key from your authenticated HTTPS endpoint. Keep the deployment configuration in the ignored `.ink-private` directory.

## Usage

Save this page as `tianditu.ink` at the repository root.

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

```sh
ink-open --host-packages-dir ./@rokid --networking-transport native tianditu.ink
```

## Map themes

Set `tileTheme` in the deployment configuration.

| Value       | Appearance                                                |
| ----------- | --------------------------------------------------------- |
| `default`   | Original Tianditu tiles and labels                        |
| `greenonly` | Green outlines and labels on black for monochrome glasses |

```js
export const tileTheme = 'greenonly';
```

The monochrome theme requires a runtime that exposes `createImageProcessor()` with `edges()` and `colorize()` to map providers. The runtime decodes the tiles, traces boundaries in the basemap, and tints the annotation layer while preserving its transparency. The provider caches the resulting bitmaps and scales them while tiles at the new zoom level arrive.

## Troubleshooting

If WMTS requests fail with error `301012`, verify that the key's application type allows native requests. Browser-only keys can return this error when used by a native host. [Tianditu WMTS layer and key reference](https://heilongjiang.tianditu.gov.cn/iportal/iClient/forJavaScript/docs/openlayers/ol.source.Tianditu.html)
