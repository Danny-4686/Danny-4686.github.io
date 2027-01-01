import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { InfinityCore } from "../src/infinity-core.js";
import { handleInfinityApi } from "../src/infinity-api.js";
const module = await WebAssembly.compile(
  await readFile(
    new URL("../../games/infinity-galaxy/simulation.wasm", import.meta.url),
  ),
);
const input = (seq, fire = true) => ({
  type: "input",
  seq,
  tick: 0,
  q: [0, 0, 0, 1],
  throttle: 0,
  strafe: 0,
  boost: false,
  fire,
});
test("real Blood multiplayer mining shares asteroid health and never duplicates rewards", () => {
  const c = new InfinityCore(module),
    a = c.add("alice", "Alice", null, 0),
    b = c.add("bob", "Bob", null, 0);
  a.netId = "A";
  b.netId = "B";
  c.input("alice", input(1), 0);
  c.input("bob", input(1), 0);
  for (const t of [50, 250]) c.tick(t);
  assert.ok(c.rocks[4] <= 0);
  assert.equal(c.state(a)[9] + c.state(b)[9], 60);
  assert.ok(c.state(a)[9] > 0);
  assert.ok(c.state(b)[9] > 0);
  c.input("alice", input(2, false), 300);
  c.input("bob", input(2, false), 300);
  c.tick(350);
  assert.equal(c.state(a)[9] + c.state(b)[9], 60);
  assert.equal(c.snapshot("alice").players.length, 1);
  assert.equal(c.snapshot("alice").players[0].id, "B");
});
test("server rejects currency injection, teleport claims, replays, invalid quaternions and excess turning", () => {
  const c = new InfinityCore(module);
  c.add("alice", "Alice", null, 0);
  assert.equal(c.input("alice", { ...input(1), coins: 100000 }, 50), false);
  assert.equal(
    c.input("alice", { ...input(1), position: [999, 0, 0] }, 50),
    false,
  );
  assert.equal(c.input("alice", { ...input(1), q: [0, 0, 0, 100] }, 50), false);
  assert.equal(c.input("alice", { ...input(1), q: [0, 1, 0, 0] }, 50), false);
  assert.equal(c.input("alice", input(1, false), 50), true);
  assert.equal(c.input("alice", input(1, false), 60), false);
});
test("one sector tick advances respawn once regardless of player count and profiles restore on another connection", () => {
  const c = new InfinityCore(module),
    a = c.add("alice", "Alice", null, 0);
  c.add("bob", "Bob", null, 0);
  c.rocks[4] = 0;
  c.rocks[6] = 10;
  c.tick(50);
  assert.ok(Math.abs(c.rocks[6] - 9.95) < 0.00001);
  c.state(a)[9] = 120;
  assert.equal(c.action("alice", { type: "buy", upgrade: 0 }), true);
  assert.equal(c.state(a)[9], 40);
  const profile = c.profile(a);
  c.remove("alice");
  const restored = c.add("alice", "Alice", profile, 100);
  assert.equal(c.state(restored)[9], 40);
  assert.equal(c.state(restored)[10], 1);
});
test("gateway requires allowed origin and real session and strips caller identity headers", async () => {
  let forwarded;
  const env = {
    INFINITY: {
      idFromName: () => 1,
      get: () => ({
        fetch: async (url, init) => {
          forwarded = init.headers;
          return Response.json({ profile: null });
        },
      }),
    },
  };
  const json = (data, status = 200) => Response.json(data, { status }),
    origins = new Set(["https://danny4686.com"]),
    session = {
      authenticated: true,
      user: { id: "real-owner", username: "Alice" },
    };
  const request = new Request(
    "https://api.danny4686.com/v1/infinity/progress",
    {
      headers: { Origin: "https://danny4686.com", "X-Infinity-User": "victim" },
    },
  );
  assert.equal(
    (
      await handleInfinityApi(request, env, {
        session: { authenticated: false },
        origins,
        json,
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await handleInfinityApi(
        new Request(request.url, {
          headers: { Origin: "https://evil.example" },
        }),
        env,
        { session, origins, json },
      )
    ).status,
    403,
  );
  assert.equal(
    (await handleInfinityApi(request, env, { session, origins, json })).status,
    200,
  );
  assert.equal(forwarded.get("X-Infinity-User"), "real-owner");
});

test("sector caps occupancy, rejects corrupted profiles, clamps resources and keeps peer economy private", () => {
  const c = new InfinityCore(module),
    bad = { version: 1, state: Array(14).fill(0) };
  bad.state[9] = Infinity;
  const a = c.add("a", "Alice", bad, 0);
  a.netId = "A";
  assert.equal(c.state(a)[9], 0);
  const saved = c.profile(a);
  saved.state[9] = 100;
  saved.state[6] = 999;
  saved.state[7] = -5;
  saved.state[8] = 999;
  const b = c.add("b", "Bob", saved, 0);
  b.netId = "B";
  assert.equal(c.state(b)[6], 100);
  assert.equal(c.state(b)[7], 1);
  assert.equal(c.state(b)[8], 100);
  const snapshot = c.snapshot("a");
  assert.equal(snapshot.state[9], 0);
  assert.equal(snapshot.players[0].state, undefined);
  assert.equal(snapshot.players[0].coins, undefined);
  assert.equal(snapshot.players[0].id, "B");
  assert.throws(() => c.add("a", "Alice", null, 0));
  for (let i = 2; i < 16; i++) c.add(String(i), "Pilot", null, 0);
  assert.throws(() => c.add("overflow", "Pilot", null, 0));
});

test("stale controls stop firing, buying requires station proximity, invalid snapshot acknowledgements fail", () => {
  const c = new InfinityCore(module),
    a = c.add("a", "Alice", null, 0);
  assert.equal(c.input("a", { ...input(1), tick: 999 }, 0), false);
  assert.equal(c.input("a", input(1), 0), true);
  c.tick(600);
  assert.equal(c.rocks[4], 65);
  c.state(a)[9] = 1000;
  c.state(a)[0] = 1000;
  assert.equal(c.action("a", { type: "buy", upgrade: 0 }), false);
  assert.equal(c.state(a)[9], 1000);
  assert.equal(c.action("a", { type: "buy", upgrade: 99 }), false);
  assert.equal(c.action("a", { type: "recover" }), true);
  assert.equal(c.action("a", { type: "buy", upgrade: 0 }), true);
});
