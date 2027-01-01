import test from "node:test";
import assert from "node:assert/strict";
import { FlightFeel } from "../flight-feel.js";
import { surfaceData } from "../textures.js";
test("flight motion is bounded and reduced-motion mode disables shake and banking", () => {
  const f = new FlightFeel();
  f.intensity = 0;
  f.kick(100);
  for (let i = 0; i < 120; i++)
    f.update({
      speed: 150,
      boost: true,
      yaw: 1,
      strafe: 1,
      vitality: 100,
      dt: 1 / 60,
      time: i / 60,
    });
  assert.equal(Math.abs(f.shakeX), 0);
  assert.equal(Math.abs(f.shakeY), 0);
  assert.equal(f.bank, 0);
  assert.equal(f.fov, 64);
});
test("boost widens field of view while recoil and collision impulses decay", () => {
  const f = new FlightFeel();
  f.kick(0.3);
  f.update({
    speed: 100,
    boost: true,
    yaw: 1,
    vitality: 200,
    dt: 1 / 60,
    time: 0.01,
  });
  assert.ok(f.fov > 64 && f.fov < 80);
  assert.ok(f.bank > 0);
  const before = f.impulse;
  f.update({ speed: 0, boost: false, vitality: 190, dt: 1 / 60, time: 0.03 });
  assert.ok(f.impulse > before);
  for (let i = 0; i < 240; i++)
    f.update({
      speed: 0,
      boost: false,
      vitality: 190,
      dt: 1 / 60,
      time: i / 60,
    });
  assert.ok(f.impulse < 0.001);
  assert.ok(Math.abs(f.shakeX) < 0.001);
  assert.ok(f.fov < 64.01);
});
test("original surface maps are deterministic, non-flat and have valid normal vectors", () => {
  for (const kind of ["hull", "rock"]) {
    const a = surfaceData(kind, 64),
      b = surfaceData(kind, 64);
    assert.deepEqual(a, b);
    assert.equal(a.normal.length, 64 * 64 * 4);
    assert.ok(Math.max(...a.albedo) - Math.min(...a.albedo) > 40);
    assert.ok(new Set(a.roughness).size > 8);
    for (let i = 0; i < a.normal.length; i += 4) {
      const length = Math.hypot(
        a.normal[i] / 127.5 - 1,
        a.normal[i + 1] / 127.5 - 1,
        a.normal[i + 2] / 127.5 - 1,
      );
      assert.ok(Math.abs(length - 1) < 0.03);
      assert.equal(a.normal[i + 3], 255);
    }
  }
});
