import {
  field,
  UPGRADES,
  price,
  capacity,
} from "../../games/infinity-galaxy/config.js";
import { fresh } from "../../games/infinity-galaxy/persistence.js";

export class InfinityCore {
  constructor(module) {
    this.e = new WebAssembly.Instance(module, {}).exports;
    this.e.__wasm_call_ctors?.();
    this.rp = this.e.blood_alloc(5600 * 8, 16);
    this.rocks.set(field());
    this.players = new Map();
    this.contributors = new Map();
    this.changed = new Set();
    this.tickNumber = 0;
    this.events = [];
    this.economyDirty = false;
  }
  get rocks() {
    return new Float64Array(this.e.memory.buffer, this.rp, 5600);
  }
  state(p) {
    return new Float64Array(this.e.memory.buffer, p.sp, 14);
  }
  add(id, name, saved, now) {
    if (this.players.has(id) || this.players.size >= 16)
      throw Error("Sector full or account already connected");
    const p = {
      id,
      name,
      sp: this.e.blood_alloc(112, 16),
      ip: this.e.blood_alloc(40, 16),
      q: [0, 0, 0, 1],
      command: { throttle: 0, strafe: 0, boost: false, fire: false },
      seq: -1,
      lastInput: now,
      lastShot: -1e6,
      dirty: false,
      ackTick: this.tickNumber,
    };
    const s = this.state(p);
    s.set(fresh());
    if (
      saved?.version === 1 &&
      Array.isArray(saved.state) &&
      saved.state.length === 14 &&
      saved.state.every(Number.isFinite) &&
      saved.state[9] >= 0 &&
      saved.state[9] <= 1e15 &&
      saved.state[13] >= 0 &&
      saved.state
        .slice(10, 13)
        .every((n) => Number.isInteger(n) && n >= 0 && n <= 8)
    ) {
      for (const i of [6, 7, 8, 9, 10, 11, 12, 13]) s[i] = saved.state[i];
      s[6] = Math.max(0, Math.min(capacity(s), s[6]));
      s[7] = Math.max(1, Math.min(100, s[7]));
      s[8] = Math.max(0, Math.min(100, s[8]));
    }
    s.set([0, 0, 45, 0, 0, 0]);
    this.players.set(id, p);
    return p;
  }
  remove(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.e.blood_free(p.sp, 112);
    this.e.blood_free(p.ip, 40);
    this.players.delete(id);
    for (const contributors of this.contributors.values())
      contributors.delete(id);
  }
  input(id, msg, now) {
    const p = this.players.get(id);
    if (
      !p ||
      !msg ||
      !Number.isSafeInteger(msg.seq) ||
      msg.seq <= p.seq ||
      msg.seq > 1e9
    )
      return false;
    const keys = [
      "type",
      "seq",
      "q",
      "throttle",
      "strafe",
      "boost",
      "fire",
      "tick",
    ];
    if (Object.keys(msg).some((k) => !keys.includes(k))) return false;
    if (
      !Number.isSafeInteger(msg.tick) ||
      msg.tick < 0 ||
      msg.tick > this.tickNumber
    )
      return false;
    if (
      !Array.isArray(msg.q) ||
      msg.q.length !== 4 ||
      !msg.q.every(Number.isFinite) ||
      Math.abs(Math.hypot(...msg.q) - 1) > 0.005
    )
      return false;
    if (
      !Number.isFinite(msg.throttle) ||
      msg.throttle < -0.5 ||
      msg.throttle > 1 ||
      !Number.isFinite(msg.strafe) ||
      Math.abs(msg.strafe) > 1 ||
      typeof msg.boost !== "boolean" ||
      typeof msg.fire !== "boolean"
    )
      return false;
    const dot = Math.min(
        1,
        Math.abs(p.q.reduce((s, x, i) => s + x * msg.q[i], 0)),
      ),
      angle = 2 * Math.acos(dot),
      dt = Math.max(0.05, Math.min(1, (now - p.lastInput) / 1000));
    if (angle > dt * 3.5 + 0.15) return false;
    p.q = msg.q;
    p.command = msg;
    p.seq = msg.seq;
    p.lastInput = now;
    p.ackTick = msg.tick;
    return true;
  }
  forward(q) {
    const [x, y, z, w] = q;
    return [
      -2 * (x * z + w * y),
      -2 * (y * z - w * x),
      -(1 - 2 * (x * x + y * y)),
    ];
  }
  tick(now) {
    this.tickNumber++;
    const rocks = this.rocks,
      before = [];
    for (let i = 0; i < 700; i++) if (rocks[i * 8 + 4] <= 0) before.push(i);
    this.e.ig_tick_rocks(this.rp, 5600, 0.05);
    for (const i of before) if (rocks[i * 8 + 4] > 0) this.changed.add(i);
    for (const p of this.players.values()) {
      const s = this.state(p),
        c =
          now - p.lastInput > 500
            ? { throttle: 0, strafe: 0, boost: false, fire: false }
            : p.command,
        [x, y, z, w] = p.q,
        f = this.forward(p.q),
        right = [
          1 - 2 * (y * y + z * z),
          2 * (x * y + w * z),
          2 * (x * z - w * y),
        ],
        direction = f.map((n, i) => n * c.throttle + right[i] * c.strafe * 0.7),
        strength = Math.hypot(...direction),
        input = new Float64Array(this.e.memory.buffer, p.ip, 5);
      input.set([
        ...direction.map((n) => (strength ? n / strength : 0)),
        Math.min(1, strength),
        c.boost ? 1 : 0,
      ]);
      this.e.ig_step(p.sp, 14, this.rp, 5600, p.ip, 5, 0.05);
      if (s[7] <= 0 || Math.hypot(s[0], s[1], s[2]) > 2800) {
        s.set([0, 0, 45, 0, 0, 0]);
        s[6] = capacity(s);
        s[7] = s[8] = 100;
      }
      if (c.fire && now - p.lastShot >= 180) {
        p.lastShot = now;
        const previous = Float64Array.from(rocks);
        const index = this.e.ig_mine(p.sp, 14, this.rp, 5600, ...f);
        if (index >= 0) {
          const b = index * 8,
            damage = Math.min(previous[b + 4], 18 + s[12] * 8);
          if (!this.contributors.has(index))
            this.contributors.set(index, new Map());
          const contributions = this.contributors.get(index);
          contributions.set(p.id, (contributions.get(p.id) || 0) + damage);
          this.changed.add(index);
          this.events.push({
            by: p.netId,
            index,
            from: Array.from(s.slice(0, 3)),
            destroyed: rocks[b + 4] <= 0,
          });
          if (rocks[b + 4] <= 0) {
            this.economyDirty = true;
            const reward = rocks[b + 5];
            s[9] -= reward;
            const eligible = [...contributions].filter(([id]) =>
              this.players.has(id),
            );
            const total = eligible.reduce((n, [, d]) => n + d, 0);
            let distributed = 0;
            for (const [id, d] of eligible) {
              const amount = Math.floor((reward * d) / total);
              this.state(this.players.get(id))[9] += amount;
              if (id !== p.id) this.state(this.players.get(id))[13] += 1;
              distributed += amount;
            }
            s[9] += reward - distributed;
            this.contributors.delete(index);
          }
        }
      }
      p.dirty = true;
    }
  }
  action(id, msg) {
    const p = this.players.get(id);
    if (!p) return false;
    const s = this.state(p),
      near = Math.hypot(s[0], s[1], s[2] - 80) < 90;
    if (
      msg.type === "buy" &&
      near &&
      Number.isInteger(msg.upgrade) &&
      UPGRADES[msg.upgrade]
    ) {
      const u = UPGRADES[msg.upgrade];
      return !!this.e.ig_buy(p.sp, 14, u.slot, price(u, s[u.slot]), u.max);
    }
    if (msg.type === "service" && near) {
      s[6] = capacity(s);
      s[7] = s[8] = 100;
      return true;
    }
    if (msg.type === "recover") {
      s.set([0, 0, 45, 0, 0, 0]);
      s[6] = capacity(s);
      s[7] = s[8] = 100;
      p.q = [0, 0, 0, 1];
      p.command = { throttle: 0, strafe: 0, boost: false, fire: false };
      return true;
    }
    return false;
  }
  profile(p) {
    return {
      version: 1,
      state: Array.from(this.state(p)),
      updatedAt: Date.now(),
    };
  }
  snapshot(id, full = false) {
    const p = this.players.get(id),
      s = this.state(p);
    return {
      type: "snapshot",
      tick: this.tickNumber,
      ack: p.seq,
      state: Array.from(s),
      q: p.q,
      players: [...this.players.values()]
        .filter((other) => other.id !== id)
        .filter((other) => {
          const a = this.state(other);
          return Math.hypot(a[0] - s[0], a[1] - s[1], a[2] - s[2]) < 1000;
        })
        .map((other) => ({
          id: other.netId,
          name: other.name,
          position: Array.from(this.state(other).slice(0, 3)),
          q: other.q,
        })),
      events: this.events.filter(
        (e) =>
          Math.hypot(e.from[0] - s[0], e.from[1] - s[1], e.from[2] - s[2]) <
          1000,
      ),
      rocks: (full
        ? Array.from({ length: 700 }, (_, i) => i)
        : [...this.changed]
      ).map((i) => [i, this.rocks[i * 8 + 4], this.rocks[i * 8 + 6]]),
    };
  }
}
