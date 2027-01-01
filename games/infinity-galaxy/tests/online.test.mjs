import test from "node:test";
import assert from "node:assert/strict";
import { OnlineSession } from "../online.js";

test("cloud client applies server state and isolates solo on leave", async (t) => {
  const originalFetch = globalThis.fetch,
    originalWS = globalThis.WebSocket;
  const sockets = [];
  class Socket {
    constructor() {
      this.readyState = 1;
      sockets.push(this);
    }
    close() {}
    send(data) {
      this.sent = JSON.parse(data);
    }
  }
  globalThis.WebSocket = Socket;
  globalThis.fetch = async () =>
    Response.json({
      authenticated: true,
      user: { id: "alice", username: "Alice" },
    });
  t.after(() => {
    globalThis.fetch = originalFetch;
    globalThis.WebSocket = originalWS;
  });
  const sim = { state: new Float64Array(14), rocks: new Float64Array(5600) },
    messages = [];
  const online = new OnlineSession(
    sim,
    (m) => messages.push(m),
    () => {},
  );
  t.after(() => online.leave());
  const joined = online.join();
  await new Promise((r) => setTimeout(r, 0));
  const ws = sockets[0];
  const state = Array(14).fill(0);
  state[9] = 60;
  ws.onmessage({
    data: JSON.stringify({
      type: "welcome",
      id: "peer-a",
      tick: 20,
      state,
      q: [0, 0, 0, 1],
      rocks: [[0, 0, 35]],
    }),
  });
  await joined;
  assert.equal(online.ready, true);
  assert.equal(sim.state[9], 60);
  assert.equal(sim.rocks[6], 35);
  online.send(
    { throttle: 1, strafe: 0, boost: false, fire: true },
    { toArray: () => [0, 0, 0, 1] },
  );
  assert.equal(ws.sent.tick, 20);
  assert.equal(ws.sent.seq, 1);
  assert.equal(ws.sent.position, undefined);
  online.leave();
  ws.onmessage({
    data: JSON.stringify({ type: "snapshot", state: Array(14).fill(999) }),
  });
  assert.equal(sim.state[9], 60);
  assert.equal(online.mode, "solo");
  assert.equal(online.ready, false);
});

test("leaving during account lookup cancels the pending connection", async (t) => {
  const original = globalThis.fetch;
  let resolve;
  globalThis.fetch = () => new Promise((r) => (resolve = r));
  t.after(() => {
    globalThis.fetch = original;
  });
  const online = new OnlineSession(
      {},
      () => {},
      () => {},
    ),
    pending = online.join();
  online.leave();
  resolve(
    Response.json({
      authenticated: true,
      user: { id: "alice", username: "Alice" },
    }),
  );
  await assert.rejects(pending, /cancelled/);
  assert.equal(online.mode, "solo");
});
