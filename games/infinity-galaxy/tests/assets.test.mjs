import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { graphicsPreset, customGraphics } from "../graphics.js";
const read = (path) => readFile(new URL("../" + path, import.meta.url));
test("mapped moon is the attributed JPEG recorded in the asset manifest", async () => {
  const { createHash } = await import("node:crypto");
  const bytes = await read("assets/haven-moon.jpg");
  const manifest = JSON.parse(await read("assets/asset-manifest.json"));
  const entry = manifest.assets.find((a) => a.path === "haven-moon.jpg");
  assert.equal(bytes.readUInt16BE(0), 0xffd8);
  assert.equal(entry.bytes, bytes.length);
  assert.equal(entry.sha256, createHash("sha256").update(bytes).digest("hex"));
  assert.deepEqual(entry.dimensions, { width: 2048, height: 1024 });
  assert.equal(manifest.sources.astronomy.license, "CC-BY-4.0");
});
test("licensed spacecraft has real GLB geometry, compressed 2K PBR maps and a lighter LOD", async () => {
  const high = await read("assets/interceptor-high.glb"),
    low = await read("assets/interceptor-low.glb");
  assert.equal(high.toString("ascii", 0, 4), "glTF");
  assert.ok(low.length < high.length / 3);
  const j = JSON.parse(high.subarray(20, 20 + high.readUInt32LE(12)));
  assert.ok(j.meshes.length > 10);
  assert.match(j.asset.copyright, /CC0/);
  assert.ok(j.extensionsUsed.includes("KHR_texture_basisu"));
  assert.ok(j.extensionsUsed.includes("EXT_meshopt_compression"));
  const bin = 20 + high.readUInt32LE(12) + 8;
  for (const image of j.images) {
    const view = j.bufferViews[image.bufferView];
    assert.equal(image.mimeType, "image/ktx2");
    assert.equal(high.readUInt32LE(bin + (view.byteOffset || 0) + 20), 2048);
  }
  assert.ok(
    j.materials.some(
      (m) =>
        m.normalTexture &&
        m.occlusionTexture &&
        m.pbrMetallicRoughness.metallicRoughnessTexture,
    ),
  );
});
test("three volumetric scanned rocks have PBR maps, four LODs and eight cut pieces", async () => {
  const { gunzipSync } = await import("node:zlib");
  const { decodeRockGeometry, ROCK_IDS } = await import("../rock-library.js");
  for (const id of ROCK_IDS) {
    const metadata = JSON.parse(await read(`assets/rocks/${id}/geometry.json`)),
      bytes = gunzipSync(await read(`assets/rocks/${id}/geometry.bin.gz`)),
      buffer = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      );
    assert.equal(metadata.schema, 2);
    assert.equal(metadata.levels.length, 4);
    assert.equal(metadata.fragments.length, 8);
    assert.equal(metadata.license, "CC0-1.0");
    const limits = [70000, 22000, 3500, 180];
    for (let i = 0; i < 4; i++) {
      const geometry = decodeRockGeometry(buffer, metadata.levels[i]);
      assert.ok(geometry.index.count / 3 <= limits[i]);
      const size = geometry.boundingBox.getSize({
        subVectors(a, b) {
          this.x = a.x - b.x;
          this.y = a.y - b.y;
          this.z = a.z - b.z;
          return this;
        },
      });
      if (i === 0)
        assert.ok(
          Math.min(size.x, size.y, size.z) / Math.max(size.x, size.y, size.z) >
            0.4,
        );
    }
    for (const entry of [...metadata.levels, ...metadata.fragments]) {
      const geometry = decodeRockGeometry(buffer, entry),
        position = geometry.attributes.position,
        normal = geometry.attributes.normal,
        tangent = geometry.attributes.tangent;
      for (let i = 0; i < position.count; i++) {
        assert.ok(
          Number.isFinite(
            position.getX(i) + position.getY(i) + position.getZ(i),
          ),
        );
        assert.ok(
          Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) > 0.9,
        );
        assert.ok(
          Math.hypot(tangent.getX(i), tangent.getY(i), tangent.getZ(i)) > 0.9,
        );
        assert.equal(Math.abs(tangent.getW(i)), 1);
      }
      for (const index of geometry.index.array)
        assert.ok(index < position.count);
    }
    for (const piece of metadata.fragments) {
      assert.equal(piece.groups.length, 2);
      assert.ok(piece.groups[1].count > 0);
      assert.ok(piece.origin.every(Number.isFinite));
    }
    for (const tier of ["1k", "2k"])
      for (const kind of ["diff", "nor_gl", "arm"])
        assert.ok(
          (await read(`assets/rocks/${id}/textures/${id}_${kind}_${tier}.jpg`))
            .length > 1000,
        );
  }
});

test("graphics presets scale real render costs without sharing mutable state", () => {
  const low = graphicsPreset("low"),
    ultra = graphicsPreset("ultra");
  assert.ok(low.resolution < ultra.resolution);
  assert.ok(low.density < ultra.density);
  assert.equal(low.shadows, false);
  assert.equal(ultra.shadows, true);
  low.resolution = 9;
  assert.notEqual(graphicsPreset("low").resolution, 9);
});

test("custom graphics reject corrupt values and bound render costs", () => {
  const settings = customGraphics({
    resolution: 999,
    density: -8,
    particles: NaN,
    reflections: Infinity,
    shadows: "yes",
    bloom: false,
  });
  assert.equal(settings.resolution, 2);
  assert.equal(settings.density, 0.25);
  assert.equal(settings.particles, 1);
  assert.equal(settings.reflections, 0.65);
  assert.equal(settings.shadows, true);
  assert.equal(settings.bloom, false);
});
