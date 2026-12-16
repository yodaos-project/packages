# YodaOS AIUI Packages

Official host packages for [AIUI](https://open.rokid.com/aiui), the framework for building agents on Rokid AI glasses. This repository includes map providers that AIUI apps can pass to the `<map>` component. The host supplies each package and its service credentials, while the app selects the provider.

## Packages

| Package                                        | Provider export | Map data                                                                                     |
| ---------------------------------------------- | --------------- | -------------------------------------------------------------------------------------------- |
| [`@rokid/tianditu-map`](./@rokid/tianditu-map) | `TidituMap`     | Tianditu WMTS images with Chinese labels and an optional monochrome green theme              |
| [`@rokid/geovis-map`](./@rokid/geovis-map)     | `GeovisMap`     | Geovis Earth PBF vector tiles rendered as green road and building outlines with street names |

## Requirements

- An AIUI-compatible runtime with host package loading and support for `<map provider>`. For local previews, have the `ink-open` desktop simulator available on your `PATH`.
- Credentials for the map service you want to use. Each package guide describes the required permissions and deployment configuration.
- Node.js and npm for preparing the Geovis SDK Worker.

## Quick start

Clone the repository and prepare the Geovis example.

```sh
git clone https://github.com/yodaos-project/packages.git
cd packages
(cd @rokid/geovis-map && npm ci)
mkdir -p @rokid/geovis-map/.ink-private
cp @rokid/geovis-map/deployment-config.example.js \
  @rokid/geovis-map/.ink-private/deployment-config.js
```

Edit the copied configuration to return an authorized Geovis token. Then run the included example from the repository root.

```sh
ink-open --host-packages-dir ./@rokid --networking-transport native \
  --theme yodaos-sprite-greenonly @rokid/geovis-map/examples/preview.ink
```

For Tianditu setup and a minimal AIUI page, see the [Tianditu package guide](./@rokid/tianditu-map/README.md).

## Contributing

Use [GitHub Issues](https://github.com/yodaos-project/packages/issues) to report package bugs or propose changes. For map rendering issues, include the provider, runtime version, host platform, theme, and steps to reproduce. Redact credentials from URLs and logs before posting them.

When opening a pull request, explain how you verified the change in an AIUI app and update the package guide for any change to setup, configuration, or public exports.

## License

The project is released under the [MIT License](./LICENSE).

The Tianditu package includes a PNG decoder with its [third-party license notices](./@rokid/tianditu-map/THIRD_PARTY_LICENSES). The Geovis package prepares its SDK Worker from the version pinned in the [package lockfile](./@rokid/geovis-map/package-lock.json).
