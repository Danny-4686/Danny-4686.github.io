import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { graphicsPreset, customGraphics } from "../graphics.js";
const read = (path) => readFile(new URL("../" + path, import.meta.url));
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
test("three scanned rock families include valid UVs, PBR slots and usable distance LODs", async () => {
  for (const id of ["moon_rock_01", "moon_rock_04", "moon_rock_06"]) {
    const j = JSON.parse(await read(`assets/${id}/${id}_2k.gltf`));
    const p = j.meshes[0].primitives[0];
    assert.ok(j.accessors[p.indices].count / 3 > 6000);
    assert.ok(p.attributes.TEXCOORD_0 !== undefined);
    assert.ok(j.materials[0].normalTexture);
    for (const image of j.images) {
      const data = await read(`assets/${id}/${image.uri}`);
      assert.ok(data.length > 1000);
    }
    if (id !== "moon_rock_01") {
      const lod = JSON.parse(await read(`assets/${id}/lod-low.json`));
      assert.ok(lod.data.index.array.length / 3 < 1300);
    }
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
