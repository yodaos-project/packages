import { copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const worker = require.resolve('@gvol-org/open-mapbox-sdk/geovis-worker-v3.js');
const vendor = new URL('../vendor/', import.meta.url);
await mkdir(vendor, { recursive: true });
await copyFile(worker, new URL('geovis-worker.js', vendor));
