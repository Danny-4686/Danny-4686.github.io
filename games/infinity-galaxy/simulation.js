import { field, UPGRADES, price } from "./config.js";
export class Simulation {
  static async create(state) {
    const response = await fetch(new URL("./simulation.wasm", import.meta.url));
    if (!response.ok)
      throw Error("Simulation download failed. Reload to retry.");
    const { instance } = await WebAssembly.instantiate(
      await response.arrayBuffer(),
      {},
    );
    return new Simulation(instance.exports, state);
  }
  constructor(e, state) {
    this.e = e;
    e.__wasm_call_ctors?.();
    this.sp = e.blood_alloc(14 * 8, 16) >>> 0;
    this.rp = e.blood_alloc(700 * 8 * 8, 16) >>> 0;
    this.ip = e.blood_alloc(5 * 8, 16) >>> 0;
    if (!this.sp || !this.rp || !this.ip)
      throw Error("Simulation memory allocation failed");
    this.state.set(state);
    this.rocks.set(field());
  }
  get state() {
    return new Float64Array(this.e.memory.buffer, this.sp, 14);
  }
  get rocks() {
    return new Float64Array(this.e.memory.buffer, this.rp, 700 * 8);
  }
  step(direction, throttle, boost, dt) {
    this.e.ig_tick_rocks(this.rp, 5600, dt);
    new Float64Array(this.e.memory.buffer, this.ip, 5).set([
      direction.x,
      direction.y,
      direction.z,
      throttle,
      boost ? 1 : 0,
    ]);
    this.e.ig_step(this.sp, 14, this.rp, 5600, this.ip, 5, dt);
  }
  mine(d) {
    return this.e.ig_mine(this.sp, 14, this.rp, 5600, d.x, d.y, d.z);
  }
  buy(index) {
    const u = UPGRADES[index];
    return !!this.e.ig_buy(
      this.sp,
      14,
      u.slot,
      price(u, this.state[u.slot]),
      u.max,
    );
  }
}
