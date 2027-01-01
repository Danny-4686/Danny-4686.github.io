import * as T from "./vendor/three.module.min.js";

// Original, deterministic texture recipes. Generated once, no runtime downloads.
export function surfaceData(kind, size = 256) {
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const roughness = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  const hash = (x, y) => {
    let n = Math.imul(x + 731, 374761393) ^ Math.imul(y + 97, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x,
        b = i * 4,
        noise = hash(x, y);
      let h, tone, rough;
      if (kind === "hull") {
        const seam = x % 64 < 2 || y % 64 < 2;
        const bolt = ((x % 64) - 6) ** 2 + ((y % 64) - 6) ** 2 < 4;
        const scratch = hash(x, Math.floor(y / 32)) > 0.989;
        h = seam ? 0.05 : bolt ? 0.9 : 0.55 + noise * 0.04;
        tone = seam
          ? 55
          : bolt
            ? 150
            : 176 +
              hash(Math.floor(x / 64), Math.floor(y / 64)) * 34 +
              noise * 12 -
              (scratch ? 32 : 0);
        rough = seam ? 185 : 85 + noise * 35 + (scratch ? 40 : 0);
      } else {
        const u = (x / size) * Math.PI * 2,
          v = (y / size) * Math.PI * 2;
        h =
          0.5 +
          Math.sin(u * 7 + Math.sin(v * 4)) * 0.15 +
          Math.sin(v * 13 + Math.cos(u * 9)) * 0.09 +
          noise * 0.05;
        const cx = (x % 64) - 31,
          cy = (y % 64) - 30,
          d = Math.hypot(cx, cy);
        h -= Math.max(0, 1 - d / 15) * 0.3;
        h += Math.exp(-((d - 16) ** 2) / 7) * 0.07;
        tone = 95 + h * 115 + noise * 18;
        rough = 200 + noise * 40;
      }
      height[i] = h;
      albedo.set([tone, tone, tone, 255], b);
      roughness.set([rough, rough, rough, 255], b);
    }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const at = (a, b) =>
        height[((b + size) % size) * size + ((a + size) % size)];
      const dx = (at(x - 1, y) - at(x + 1, y)) * 2.3;
      const dy = (at(x, y - 1) - at(x, y + 1)) * 2.3;
      const length = Math.hypot(dx, dy, 1),
        i = (y * size + x) * 4;
      normal.set(
        [
          ((dx / length) * 0.5 + 0.5) * 255,
          ((dy / length) * 0.5 + 0.5) * 255,
          ((1 / length) * 0.5 + 0.5) * 255,
          255,
        ],
        i,
      );
    }
  return { albedo, normal, roughness, size };
}

export function surfaceMaps(kind) {
  const data = surfaceData(kind);
  const make = (pixels, color = false) => {
    const map = new T.DataTexture(pixels, data.size, data.size);
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.magFilter = T.LinearFilter;
    map.minFilter = T.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.colorSpace = color ? T.SRGBColorSpace : T.NoColorSpace;
    map.needsUpdate = true;
    return map;
  };
  return {
    map: make(data.albedo, true),
    normalMap: make(data.normal),
    roughnessMap: make(data.roughness),
  };
}

export function environment(renderer) {
  const width = 256,
    height = 128,
    pixels = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const u = x / width,
        v = y / height;
      const band = Math.exp(-((v - 0.47 - Math.sin(u * 9) * 0.06) ** 2) * 100);
      const star = Math.exp(-((u - 0.18) ** 2 + (v - 0.34) ** 2) * 16000) * 45;
      const softbox =
        Math.exp(-((u - 0.64) ** 2 * 80 + (v - 0.44) ** 2 * 150)) * 2;
      pixels.set(
        [
          0.035 + band * 0.22 + star + softbox * 0.45,
          0.05 + band * 0.13 + star * 0.85 + softbox * 0.7,
          0.09 + band * 0.3 + star * 0.64 + softbox,
        ],
        (y * width + x) * 4,
      );
      pixels[(y * width + x) * 4 + 3] = 1;
    }
  const texture = new T.DataTexture(
    pixels,
    width,
    height,
    T.RGBAFormat,
    T.FloatType,
  );
  texture.mapping = T.EquirectangularReflectionMapping;
  texture.needsUpdate = true;
  const generator = new T.PMREMGenerator(renderer);
  const result = generator.fromEquirectangular(texture);
  texture.dispose();
  generator.dispose();
  return result;
}
