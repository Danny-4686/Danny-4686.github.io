import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import * as T from "../vendor/three.module.min.js";
import {
  decodeRockGeometry,
  ROCK_IDS,
  rockComposition,
} from "../rock-library.js";
import { AsteroidBelt } from "../asteroid-belt.js";
import { MiningEffects } from "../mining-effects.js";
import { fractureRock, normalizeRock } from "../tools/rock-mesh-tools.mjs";
import { field } from "../config.js";
const library = {
  rocks: await Promise.all(
    ROCK_IDS.map(async (id) => {
      const root = new URL("../assets/rocks/" + id + "/", import.meta.url),
        metadata = JSON.parse(await readFile(new URL("geometry.json", root))),
        bytes = gunzipSync(await readFile(new URL("geometry.bin.gz", root))),
        buffer = bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength,
        );
      return {
        material: new T.MeshStandardMaterial(),
        geometries: metadata.levels.map((e) => decodeRockGeometry(buffer, e)),
        fragments: metadata.fragments.map((e) => ({
          geometry: decodeRockGeometry(buffer, e),
          origin: new T.Vector3(...e.origin),
        })),
      };
    }),
  ),
};
function fixture() {
  const rocks = field(),
    scene = new T.Scene(),
    belt = new AsteroidBelt(scene, library, rocks);
  belt.update(rocks, new T.Vector3(0, 0, 45), 0, "high");
  const effects = new MiningEffects(scene, library, belt);
  return { rocks, scene, belt, effects };
}
const settings = { shadows: true },
  ship = new T.Vector3(0, 0, 45),
  direction = new T.Vector3(0, 0, -1);
test("mining contact resolves to a real rock surface and the first target is rough stone", () => {
  const { belt, rocks } = fixture();
  const hit = belt.surface(0, ship, direction);
  assert.equal(rockComposition(0), 0);
  assert.ok(hit.point.distanceTo(hit.center) <= hit.radius * 1.001);
  assert.ok(Math.abs(hit.normal.length() - 1) < 1e-6);
  assert.ok(
    hit.localPoint.clone().applyMatrix4(hit.matrix).distanceTo(hit.point) <
      1e-5,
  );
  for (let i = 1; i < 700; i++) rocks[i * 8 + 4] = 0;
  assert.equal(belt.target(ship, direction), 0);
  assert.equal(belt.target(ship, new T.Vector3(0, 0, 1)), -1);
});
test("impact scars follow the rotating rock and clear when it breaks", () => {
  const { belt, rocks, effects } = fixture(),
    hit = belt.surface(0, ship, direction);
  effects.hit(hit);
  effects.update(0.08, ship, settings, 1080);
  assert.equal(effects.stats.scars, 1);
  const scar = effects.scars.find((s) => s.life > 0);
  belt.time = 40;
  effects.update(0.08, ship, settings, 1080);
  const index = effects.scars.indexOf(scar),
    matrix = new T.Matrix4();
  effects.scarMesh.getMatrixAt(index, matrix);
  const position = new T.Vector3().setFromMatrixPosition(matrix),
    rockMatrix = belt.matrixFor(0),
    normal = scar.normal
      .clone()
      .applyNormalMatrix(new T.Matrix3().getNormalMatrix(rockMatrix)),
    expected = scar.point
      .clone()
      .applyMatrix4(rockMatrix)
      .addScaledVector(normal, hit.radius * 0.003);
  assert.ok(position.distanceTo(expected) < 1e-4);
  rocks[4] = 0;
  effects.update(0.01, ship, settings, 1080);
  assert.equal(effects.stats.scars, 0);
  assert.ok(Number.isFinite(effects.light.intensity));
});
test("destruction uses eight surface-derived pieces; effects never mutate gameplay and all pools remain bounded", () => {
  const { belt, rocks, scene, effects } = fixture(),
    before = Float64Array.from(rocks),
    hit = belt.surface(0, ship, direction),
    children = scene.children.length;
  effects.hit(hit, { destroyed: true, collect: true, density: 1 });
  effects.update(0.1, ship, settings, 1080);
  assert.equal(effects.chunks.filter((p) => p.life > 0 && p.big).length, 8);
  assert.ok(effects.stats.dust > 0 && effects.stats.ore > 0);
  assert.deepEqual(rocks, before);
  for (let i = 0; i < 100; i++) {
    effects.pulse(ship, hit.point);
    effects.hit(hit, { destroyed: i % 3 === 0, collect: true, density: 1 });
    effects.update(0.005, ship, settings, 1080);
  }
  assert.equal(scene.children.length, children);
  assert.ok(
    effects.stats.chunks <= 192 &&
      effects.stats.dust <= 256 &&
      effects.stats.ore <= 64 &&
      effects.stats.scars <= 48 &&
      effects.stats.beams <= 16,
  );
  assert.deepEqual(rocks, before);
  for (const g of effects.fragmentGroups)
    assert.ok(g.mesh.instanceMatrix.array.every(Number.isFinite));
  effects.reset();
  effects.update(0.016, ship, settings, 1080);
  assert.deepEqual(effects.stats, {
    chunks: 0,
    dust: 0,
    scars: 0,
    ore: 0,
    beams: 0,
  });
});
test("duplicate network events are suppressed with a bounded history", () => {
  const { effects } = fixture();
  assert.equal(effects.acceptEvent("12:alice:0:false"), true);
  assert.equal(effects.acceptEvent("12:alice:0:false"), false);
  for (let i = 0; i < 300; i++) effects.acceptEvent(String(i));
  assert.equal(effects.seen.size, 128);
  effects.reset();
  assert.equal(effects.acceptEvent("12:alice:0:false"), true);
});
test("precut fragments conserve the original outer surface area", () => {
  const geometry = new T.BoxGeometry(2, 2, 2);
  normalizeRock(geometry);
  const pieces = fractureRock(geometry);
  assert.equal(pieces.length, 8);
  const area = (g, count = g.index.count) => {
    let sum = 0;
    const p = g.attributes.position,
      t = new T.Triangle();
    for (let i = 0; i < count; i += 3) {
      t.a.fromBufferAttribute(p, g.index.getX(i));
      t.b.fromBufferAttribute(p, g.index.getX(i + 1));
      t.c.fromBufferAttribute(p, g.index.getX(i + 2));
      sum += t.getArea();
    }
    return sum;
  };
  assert.ok(
    Math.abs(
      area(geometry) -
        pieces.reduce(
          (n, p) => n + area(p.geometry, p.geometry.groups[0].count),
          0,
        ),
    ) < 1e-5,
  );
});

test("accelerated rock rays match the mesh and inspect a bounded subset of triangles", async () => {
  const { surfaceIndex } = await import("../rock-surface.js");
  const geometry = library.rocks[0].geometries[0],
    index = surfaceIndex(geometry),
    mesh = new T.Mesh(
      geometry,
      new T.MeshBasicMaterial({ side: T.DoubleSide }),
    ),
    ray = new T.Raycaster();
  mesh.updateMatrixWorld(true);
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2,
      origin = new T.Vector3(Math.cos(angle) * 3, 0.3, Math.sin(angle) * 3),
      direction = origin.clone().negate().normalize();
    ray.set(origin, direction);
    const brute = ray.intersectObject(mesh, false)[0],
      hit = index.intersect(origin, direction);
    assert.equal(!!hit, !!brute);
    if (hit) {
      assert.ok(hit.point.distanceTo(brute.point) < 1e-5);
      assert.ok(hit.triangles < (geometry.index.count / 3) * 0.3);
    }
  }
});
test("accelerated nearest-surface query agrees with exhaustive triangles", async () => {
  const { surfaceIndex } = await import("../rock-surface.js");
  const geometry = library.rocks[0].geometries[2],
    index = surfaceIndex(geometry),
    triangle = new T.Triangle(),
    p = geometry.attributes.position,
    idx = geometry.index.array,
    scratch = new T.Vector3();
  for (const sample of [
    new T.Vector3(0, 0, 1.1),
    new T.Vector3(1.2, 0.3, 0.1),
    new T.Vector3(-0.6, 1.1, -0.7),
  ]) {
    let nearest = Infinity;
    for (let i = 0; i < idx.length; i += 3) {
      triangle.a.fromBufferAttribute(p, idx[i]);
      triangle.b.fromBufferAttribute(p, idx[i + 1]);
      triangle.c.fromBufferAttribute(p, idx[i + 2]);
      triangle.closestPointToPoint(sample, scratch);
      nearest = Math.min(nearest, scratch.distanceToSquared(sample));
    }
    assert.ok(
      Math.abs(
        index.closest(sample).point.distanceToSquared(sample) - nearest,
      ) < 1e-7,
    );
  }
});

test("asteroid detail does not chatter while hovering across a distance threshold", () => {
  const { rocks, belt } = fixture();
  belt.update(rocks, new T.Vector3(0, 0, 70), 0, "high");
  assert.equal(belt.instances.get(0).group.lod, 1);
  belt.update(rocks, new T.Vector3(0, 0, 96), 0, "high");
  assert.equal(belt.instances.get(0).group.lod, 1);
  belt.update(rocks, new T.Vector3(0, 0, 120), 0, "high");
  assert.equal(belt.instances.get(0).group.lod, 2);
});
