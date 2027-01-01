import test from "node:test";
import assert from "node:assert/strict";
import * as T from "../vendor/three.module.min.js";
import { buildHaven } from "../planet.js";
import {
  SUN_DIRECTION,
  HAVEN_POSITION,
  MOON_POSITION,
  PLANET_RADIUS,
  createSun,
} from "../lighting.js";
const fixture = () =>
  buildHaven(
    Object.fromEntries(
      ["day", "clouds", "night", "moonMap"].map((k) => [k, new T.Texture()]),
    ),
  );

test("planet, clouds and airless moon share a fixed distant light as geography rotates", () => {
  const p = fixture(),
    sun = p.uniforms.sun.value.clone();
  p.update(3600);
  p.group.updateMatrixWorld(true);
  assert.ok(p.surface.rotation.y > 0 && p.surface.rotation.y < 0.3);
  assert.equal(p.cloudLayer.rotation.y, p.surface.rotation.y);
  assert.ok(p.uniforms.sun.value.equals(sun));
  assert.ok(sun.equals(SUN_DIRECTION));
  assert.equal(
    p.cloudLayer.material.uniforms.sun,
    p.surface.material.uniforms.sun,
  );
  assert.equal(p.moon.material.uniforms.sun, p.surface.material.uniforms.sun);
  assert.ok(
    p.moon.getWorldPosition(new T.Vector3()).distanceTo(MOON_POSITION) < 1e-8,
  );
  assert.ok(p.group.position.equals(HAVEN_POSITION));
});
test("low detail reuses resources, keeps cloud cover, and removes expensive shell overdraw", () => {
  const p = fixture(),
    count = p.group.children.length,
    hero = p.surface.geometry;
  const materials = p.group.children.map((o) => o.material);
  p.setQuality({ atmosphere: false });
  const low = p.surface.geometry;
  assert.ok(low.index.count < hero.index.count / 2);
  assert.equal(p.cloudLayer.visible, false);
  assert.equal(p.atmosphere.visible, false);
  assert.equal(p.uniforms.layered.value, 0);
  for (let i = 0; i < 20; i++) {
    p.setQuality({ atmosphere: true });
    assert.equal(p.surface.geometry, hero);
    p.setQuality({ atmosphere: false });
    assert.equal(p.surface.geometry, low);
  }
  assert.equal(p.group.children.length, count);
  assert.deepEqual(
    p.group.children.map((o) => o.material),
    materials,
  );
});
test("planetary bodies remain outside the playable sector and shells preserve the visible limb", () => {
  const p = fixture();
  assert.ok(HAVEN_POSITION.length() - PLANET_RADIUS > 2800);
  assert.ok(MOON_POSITION.length() - p.moon.geometry.parameters.radius > 2800);
  assert.ok(
    p.cloudLayer.scale.x > 1 && p.cloudLayer.scale.x < p.atmosphere.scale.x,
  );
  assert.ok(p.atmosphere.scale.x < 1.025);
  assert.equal(p.cloudLayer.material.depthWrite, false);
  assert.equal(p.atmosphere.material.depthWrite, false);
  assert.equal(p.ring, undefined);
});
test("visible solar disk points toward the same direction as the key light", () => {
  const sun = createSun(),
    normal = new T.Vector3(0, 0, 1).applyQuaternion(sun.quaternion);
  assert.ok(normal.dot(SUN_DIRECTION) < -0.999999);
  assert.equal(sun.material.depthWrite, false);
  assert.equal(sun.material.depthTest, true);
  assert.ok(sun.renderOrder < 0);
  assert.ok(Math.abs(SUN_DIRECTION.length() - 1) < 1e-12);
});
