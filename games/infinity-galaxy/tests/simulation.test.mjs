import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fresh, load, save } from "../persistence.js";
import { field, UPGRADES, price } from "../config.js";
async function fixture() {
  const module = await WebAssembly.compile(
    await readFile(new URL("../simulation.wasm", import.meta.url)),
  );
  assert.deepEqual(WebAssembly.Module.imports(module), []);
  const e = (await WebAssembly.instantiate(module, {})).exports;
  e.__wasm_call_ctors?.();
  const sp = e.blood_alloc(112, 16),
    rp = e.blood_alloc(64, 16),
    ip = e.blood_alloc(40, 16);
  const s = new Float64Array(e.memory.buffer, sp, 14),
    r = new Float64Array(e.memory.buffer, rp, 8),
    input = new Float64Array(e.memory.buffer, ip, 5);
  s.set(fresh());
  r.set([0, 0, -20, 4, 10, 25, 0, 10]);
  return {
    e,
    s,
    r,
    input,
    step: () => {
      e.ig_tick_rocks(rp, 8, 1 / 60);
      return e.ig_step(sp, 14, rp, 8, ip, 5, 1 / 60);
    },
    mine: () => e.ig_mine(sp, 14, rp, 8, 0, 0, -1),
    buy: (cost = 80) => e.ig_buy(sp, 14, 10, cost, 8),
  };
}
test("WASM mining rewards exactly once until respawn", async () => {
  const f = await fixture();
  assert.equal(f.mine(), 0);
  assert.equal(f.s[9], 25);
  assert.equal(f.mine(), -1);
  assert.equal(f.s[9], 25);
  for (let i = 0; i < 2200; i++) f.step();
  assert.ok(f.r[4] > 0);
  assert.equal(f.mine(), 0);
  assert.equal(f.s[9], 50);
});
test("WASM flight accelerates, drains fuel and brakes when released", async () => {
  const f = await fixture();
  f.r[4] = 0;
  f.r[6] = 100;
  f.input.set([1, 0, 0, 1, 0]);
  for (let i = 0; i < 60; i++) f.step();
  assert.ok(f.s[0] > 20);
  assert.ok(f.s[3] > 35);
  assert.ok(f.s[6] < 100);
  f.input[3] = 0;
  for (let i = 0; i < 180; i++) f.step();
  assert.ok(f.s[3] < 1);
});
test("WASM empty fuel disables thrust and dt is bounded", async () => {
  const f = await fixture();
  f.s[6] = 0;
  f.input.set([1, 0, 0, 1, 1]);
  f.step();
  assert.equal(f.s[3], 0);
  assert.equal(f.s[6], 0);
});
test("WASM collision consumes shield before hull", async () => {
  const f = await fixture();
  f.r.set([0, 0, 45, 8, 100, 25, 0, 100]);
  f.s[8] = 0;
  f.step();
  assert.ok(f.s[7] < 100);
  assert.ok(f.s[7] > 98);
});
test("WASM purchases enforce balance and max levels", async () => {
  const f = await fixture();
  assert.equal(f.buy(), 0);
  f.s[9] = 100;
  assert.equal(f.buy(), 1);
  assert.equal(f.s[9], 20);
  f.s[9] = 100;
  f.s[10] = 8;
  assert.equal(f.buy(), 0);
  assert.equal(f.s[9], 100);
});
test("versioned local saves round-trip and reject invalid data", () => {
  let value = null;
  const storage = { getItem: () => value, setItem: (k, v) => (value = v) };
  const s = fresh();
  s[9] = 900;
  s[12] = 3;
  assert.ok(save(s, storage));
  assert.equal(load(storage)[9], 900);
  assert.equal(load(storage)[12], 3);
  value = '{"version":99}';
  assert.deepEqual(load(storage), fresh());
  value = "{broken";
  assert.deepEqual(load(storage), fresh());
  value = JSON.stringify({
    version: 1,
    state: [...fresh().slice(0, 12), 999, 0],
  });
  assert.deepEqual(load(storage), fresh());
  assert.equal(
    save(s, {
      setItem() {
        throw Error("full");
      },
    }),
    false,
  );
});
test("field and upgrade content are deterministic and bounded", () => {
  assert.deepEqual(field(), field());
  assert.equal(field().length, 5600);
  for (const u of UPGRADES) {
    assert.ok(price(u, 1) > price(u, 0));
    assert.ok(u.max <= 8);
  }
});
