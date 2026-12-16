# Geovis Earth Map for AIUI

`@rokid/geovis-map` exports `GeovisMap`, a provider for AIUI's `<map>` component. It draws road and building outlines in green on black and places street names from Geovis Earth PBF vector tiles. The Geovis service provides worldwide coverage at zoom level 13 and mainland China coverage at levels 14–18. [Geovis PBF API documentation](https://open.geovisearth.com/support/document?detail=client&docId=1000003)

## Setup

Use an [AIUI-compatible runtime with map provider support](../../README.md#requirements) and a static Geovis token with **Vector Map (PBF)** access. The pan gesture in the preview also requires `enable-pan` support. Run these commands from the repository root.

```sh
(cd @rokid/geovis-map && npm ci)
mkdir -p @rokid/geovis-map/.ink-private
cp @rokid/geovis-map/deployment-config.example.js \
  @rokid/geovis-map/.ink-private/deployment-config.js
```

The `prepare` script copies the Worker from `@gvol-org/open-mapbox-sdk@1.0.3` to `vendor/geovis-worker.js` inside the package. Edit `.ink-private/deployment-config.js` inside the package, using the [configuration template](./deployment-config.example.js) as a starting point. Its default export is a function that returns a non-empty token string or a promise for one.

When deploying the host package, include both the generated Worker and the deployment configuration. Keep credentials in the ignored `.ink-private` directory.

## Usage

```ink
<script setup>
import { GeovisMap } from '@rokid/geovis-map';

export default {
  data: { GeovisMap, longitude: 120.15405, latitude: 30.27303, zoom: 16 },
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

The [Hangzhou preview](./examples/preview.ink) includes pan gestures and zoom buttons. Launch it with `ink-open` from the repository root.

```sh
ink-open --host-packages-dir ./@rokid --networking-transport native \
  --theme yodaos-sprite-greenonly @rokid/geovis-map/examples/preview.ink
```

## Rendering

The provider decodes PBF tiles in QuickJS and caches the rendered outlines. It moves cached tiles during a pan and scales them during zoom, then replaces them as new tiles arrive. Street labels move with the map and their layout is recalculated when the view settles.

The decoder adapter uses internal interfaces from the Geovis SDK Worker. When changing the pinned SDK version, verify tile decoding, outlines, labels, and zoom in an AIUI app.
