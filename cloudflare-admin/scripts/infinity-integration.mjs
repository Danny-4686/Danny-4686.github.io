// Local runtime test. Calls the internal Durable Object binding, never a public
// test-auth endpoint. The production gateway separately verifies CloudLab sessions.
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { readdirSync } from "node:fs";
import assert from "node:assert/strict";
import { resolve } from "node:path";
const directory = resolve(".wrangler/infinity-test-build");
const modules = readdirSync(directory)
  .filter((f) => f === "entry.js" || f.endsWith(".wasm"))
  .map((f) => ({
    type: f.endsWith(".wasm") ? "CompiledWasm" : "ESModule",
    path: resolve(directory, f),
  }));
const mf = new Miniflare(
  convertV4MiniflareOptions({
    modules,
    modulesRoot: directory,
    name: "infinity-test",
    compatibilityDate: "2026-08-01",
    durableObjects: {
      INFINITY: { className: "InfinitySector", useSQLite: true },
    },
    port: 0,
  }),
);
const namespace = await mf.getDurableObjectNamespace("INFINITY");
const room = namespace.get(namespace.idFromName("integration-haven"));
const connect = async (id, name) => {
  const response = await room.fetch("https://infinity.internal/socket", {
    headers: {
      Upgrade: "websocket",
      "X-Infinity-User": id,
      "X-Infinity-Name": name,
    },
  });
  assert.equal(response.status, 101);
  const ws = response.webSocket;
  const state = { latest: null, welcome: null };
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    state.latest = msg;
    if (msg.type === "welcome") state.welcome = msg;
  });
  ws.accept();
  return { ws, state };
};
const wait = async (check) => {
  const until = Date.now() + 10000;
  while (Date.now() < until) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw Error("Integration wait timed out");
};
try {
  const alice = await connect("test-alice", "Alice"),
    bob = await connect("test-bob", "Bob");
  await wait(() => alice.state.welcome && bob.state.welcome);
  let seq = 0;
  const send = () => {
    const data = JSON.stringify({
      type: "input",
      seq: ++seq,
      tick: 0,
      q: [0, 0, 0, 1],
      throttle: 0,
      strafe: 0,
      boost: false,
      fire: true,
    });
    alice.ws.send(data);
    bob.ws.send(data);
  };
  send();
  const timer = setInterval(send, 100);
  await wait(
    () => alice.state.latest.state[9] + bob.state.latest.state[9] >= 60,
  );
  clearInterval(timer);
  const noop = JSON.stringify({
    type: "input",
    seq: ++seq,
    tick: 0,
    q: [0, 0, 0, 1],
    throttle: 0,
    strafe: 0,
    boost: false,
    fire: false,
  });
  alice.ws.send(noop);
  bob.ws.send(noop);
  assert.ok(alice.state.latest.players.length === 1);
  assert.ok(alice.state.latest.state[9] > 0 && bob.state.latest.state[9] > 0);
  const coins = alice.state.latest.state[9];
  alice.ws.close(1000, "Change device");
  bob.ws.close(1000, "Done");
  await new Promise((r) => setTimeout(r, 250));
  const anotherDevice = await connect("test-alice", "Alice");
  await wait(() => anotherDevice.state.welcome);
  assert.equal(anotherDevice.state.welcome.state[9], coins);
  anotherDevice.ws.close(1000, "Done");
  console.log(
    "PASS: actual two-client WebSockets, shared Blood mining, peer snapshots and account-keyed cloud persistence across connections",
  );
} finally {
  await mf.dispose();
}
