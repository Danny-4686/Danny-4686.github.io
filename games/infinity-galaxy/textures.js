import * as T from "./vendor/three.module.min.js";
import { HAVEN_POSITION } from "./lighting.js";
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
  const planet = HAVEN_POSITION.clone().normalize();
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const longitude = (x / width - 0.5) * Math.PI * 2;
      const latitude = (y / height - 0.5) * Math.PI;
      const dot =
        Math.cos(latitude) * Math.cos(longitude) * planet.x +
        Math.sin(latitude) * planet.y +
        Math.cos(latitude) * Math.sin(longitude) * planet.z;
      const earthshine = Math.exp((dot - 1) * 18) * 0.22;
      pixels.set(
        [
          0.018 + earthshine * 0.34,
          0.02 + earthshine * 0.62,
          0.024 + earthshine,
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
