import test from "node:test";
import assert from "node:assert/strict";
import * as T from "../vendor/three.module.min.js";
import { prepareShips } from "../ship-presentation.js";
function fixture(length) {
  const scene = new T.Group();
  scene.name = "ship";
  scene.add(
    new T.Mesh(new T.BoxGeometry(6, 2, length), new T.MeshStandardMaterial()),
  );
  const glass = new T.Mesh(
    new T.BoxGeometry(2, 1, 3),
    new T.MeshPhysicalMaterial({ anisotropy: 0.6, transmission: 1 }),
  );
  glass.material.name = "canopy_glass";
  glass.position.y = 1.5;
  scene.add(glass);
  const gear = new T.Mesh(
    new T.BoxGeometry(20, 20, 20),
    new T.MeshStandardMaterial(),
  );
  gear.name = "gear_nose";
  gear.position.set(30, -20, 0);
  scene.add(gear);
  for (const x of [-1, 1]) {
    const engine = new T.Mesh(
      new T.PlaneGeometry(0.7, 0.7),
      new T.MeshStandardMaterial(),
    );
    engine.material.name = "engine_glow";
    engine.position.set(x, 0, -5);
    scene.add(engine);
  }
  return scene;
}
test("cockpit glass remains isotropic and opaque; texture filtering remains independent", () => {
  const high = fixture(14),
    low = fixture(13);
  prepareShips(high, low, 8);
  for (const scene of [high, low]) {
    const glass = scene.children.find(
      (m) => m.material?.name === "canopy_glass",
    );
    assert.equal(glass.material.anisotropy, 0);
    assert.equal(glass.material.transmission, 0);
    assert.equal(glass.material.transparent, false);
    assert.equal(glass.material.side, T.FrontSide);
    assert.equal(scene.getObjectByName("gear_nose").visible, false);
  }
});
test("different LOD extents share the same frame and preserve paired hardpoints", () => {
  const { shipHigh, shipLow } = prepareShips(fixture(14), fixture(13));
  assert.deepEqual(
    shipHigh.children[0].matrixWorld.elements,
    shipLow.children[0].matrixWorld.elements,
  );
  assert.equal(shipHigh.scale.x, 12 / 14);
  const { thrusters, mounts } = shipHigh.userData;
  assert.equal(thrusters.length, 2);
  assert.ok(thrusters[0].x < 0 && thrusters[1].x > 0);
  assert.ok(thrusters.every((p) => p.z > 0));
  assert.equal(mounts.length, 2);
  assert.ok(mounts.every((p) => p.z < 0));
  assert.ok(Math.abs(Math.abs(mounts[0].x) - Math.abs(mounts[1].x)) < 1e-12);
});
