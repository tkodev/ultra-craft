import {planVivoLayerAssets} from './native-vivo-layers.mjs';

// Desktop PixmapToLVGLBinUtils, arm64 0x1000fde48 and x86-64 0x100102280.
// Input is tightly packed, unpremultiplied RGBA8888, after image decoding/scaling.
export function encodeVivoImage({width, height, rgba} = {}) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height)
      || width < 1 || height < 1 || width > 2047 || height > 2047
      || width * height > 1048576 || !(rgba instanceof Uint8Array)
      || rgba.byteLength !== width * height * 4) {
    throw new Error('Invalid Vivo Cube RGBA image');
  }
  let alpha = false;
  for (let i = 3; i < rgba.length; i += 4) {
    if (rgba[i] !== 255) { alpha = true; break; }
  }
  const stride = alpha ? 3 : 2, size = width * height * stride;
  const result = Buffer.alloc(8 + size);
  result.writeUInt32LE(((alpha ? 5 : 4) | (width << 10) | (height << 21)) >>> 0);
  result.writeUInt32LE(size, 4);
  for (let source = 0, destination = 8; source < rgba.length; source += 4) {
    const rgb565 = ((rgba[source] & 248) << 8) | ((rgba[source + 1] & 252) << 3) | (rgba[source + 2] >>> 3);
    result.writeUInt16BE(rgb565, destination);
    if (alpha) result[destination + 2] = rgba[source + 3];
    destination += stride;
  }
  return result;
}

// Resource preparation only: this does not create a complete network config or
// upload anything. Each image must already be decoded with the desktop's sizing.
export function buildVivoLayerResources(dataConfig, images) {
  if (!(images instanceof Map)) throw new Error('Vivo Cube images must be an attachment map');
  const plan = planVivoLayerAssets(dataConfig), files = new Map();
  let bytes = 0;
  for (const resource of plan.resources) {
    for (const state of ['unpressed', 'pressed']) {
      const {attachment, destination} = resource[state];
      if (!images.has(attachment)) throw new Error(`Missing Vivo Cube image: ${attachment}`);
      const encoded = encodeVivoImage(images.get(attachment));
      bytes += encoded.length;
      // Conservative policy, not a measured firmware storage limit.
      if (bytes > 1024 * 1024) throw new Error('Vivo Cube resources exceed the 1 MiB preparation limit');
      files.set(destination, encoded);
    }
  }
  return {config: plan.config, files, bytes, deployable: false};
}
