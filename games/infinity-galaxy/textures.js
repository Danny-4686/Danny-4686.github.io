import * as T from "./vendor/three.module.min.js";
export function dustSprite() {
  const n = 32,
    data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const r = ((x - 15.5) / 15.5) ** 2 + ((y - 15.5) / 15.5) ** 2,
        b = (y * n + x) * 4;
      data.set([255, 255, 255, Math.max(0, Math.exp(-r * 4) - 0.02) * 255], b);
    }
  const map = new T.DataTexture(data, n, n);
  map.needsUpdate = true;
  map.magFilter = T.LinearFilter;
  return map;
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
