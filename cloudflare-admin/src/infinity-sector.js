import { DurableObject } from "cloudflare:workers";
import module from "../../games/infinity-galaxy/simulation.wasm";
import { InfinityCore } from "./infinity-core.js";

export class InfinitySector extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.core = new InfinityCore(module);
    this.sockets = new Map();
    this.pendingUsers = new Set();
    this.lastSave = 0;
    this.timer = null;
  }
  async fetch(request) {
    const id = request.headers.get("X-Infinity-User"),
      name = request.headers.get("X-Infinity-Name");
    if (!id || id.length > 100 || !/^[A-Za-z0-9_]{3,20}$/.test(name || ""))
      return new Response("Forbidden", { status: 403 });
    const path = new URL(request.url).pathname;
    if (path === "/progress") {
      const active = this.core.players.get(id);
      return Response.json({
        profile: active
          ? this.core.profile(active)
          : (await this.ctx.storage.get(`player:${id}`)) || null,
      });
    }
    if (
      path !== "/socket" ||
      request.headers.get("Upgrade")?.toLowerCase() !== "websocket"
    )
      return new Response("Not found", { status: 404 });
    if (this.core.players.has(id) || this.pendingUsers.has(id))
      return new Response(
        "This account is already flying. Leave the other session first.",
        { status: 409 },
      );
    if (this.core.players.size + this.pendingUsers.size >= 16)
      return new Response("Haven instance is full.", { status: 503 });
    this.pendingUsers.add(id);
    try {
      const saved = await this.ctx.storage.get(`player:${id}`),
        p = this.core.add(id, name, saved, Date.now());
      p.netId = crypto.randomUUID();
      const pair = new WebSocketPair(),
        client = pair[0],
        server = pair[1];
      server.accept();
      const entry = {
        id,
        opened: Date.now(),
        lastMessage: 0,
        window: Date.now(),
        count: 0,
        closed: false,
      };
      this.sockets.set(server, entry);
      server.addEventListener("message", (e) =>
        this.ctx.waitUntil(
          this.message(server, e.data).catch(() => this.storageFailure()),
        ),
      );
      server.addEventListener("close", () =>
        this.ctx.waitUntil(this.leave(server)),
      );
      server.addEventListener("error", () =>
        this.ctx.waitUntil(this.leave(server)),
      );
      server.send(
        JSON.stringify({
          ...this.core.snapshot(id, true),
          type: "welcome",
          id: p.netId,
        }),
      );
      if (!this.timer)
        this.timer = setInterval(
          () =>
            this.ctx.waitUntil(this.tick().catch(() => this.storageFailure())),
          50,
        );
      return new Response(null, { status: 101, webSocket: client });
    } finally {
      this.pendingUsers.delete(id);
    }
  }
  async message(ws, data) {
    const entry = this.sockets.get(ws);
    if (!entry || entry.closed) return;
    const now = Date.now();
    if (typeof data !== "string" || data.length > 1024) {
      ws.close(1008, "Invalid message");
      return;
    }
    if (now - entry.window > 1000) {
      entry.window = now;
      entry.count = 0;
    }
    if (++entry.count > 40) {
      ws.close(1008, "Input rate exceeded");
      return;
    }
    let msg;
    try {
      msg = JSON.parse(data);
    } catch {
      ws.close(1008, "Invalid JSON");
      return;
    }
    if (msg?.type === "input") {
      if (!this.core.input(entry.id, msg, now)) ws.close(1008, "Invalid input");
      return;
    }
    if (
      !["buy", "service", "recover"].includes(msg?.type) ||
      Object.keys(msg).some((k) => !["type", "upgrade"].includes(k))
    ) {
      ws.close(1008, "Unsupported command");
      return;
    }
    if (now - entry.lastMessage < 250) return;
    entry.lastMessage = now;
    if (this.core.action(entry.id, msg)) {
      await this.save(entry.id);
      ws.send(
        JSON.stringify({
          ...this.core.snapshot(entry.id, true),
          action: msg.type,
        }),
      );
    }
  }
  async tick() {
    if (this.ticking) return;
    this.ticking = true;
    try {
      const now = Date.now();
      if (!this.sockets.size) {
        clearInterval(this.timer);
        this.timer = null;
        return;
      }
      this.core.tick(now);
      if (this.core.economyDirty || now - this.lastSave > 5000) {
        this.lastSave = now;
        await this.saveAll();
        this.core.economyDirty = false;
      }
      for (const [ws, e] of this.sockets) {
        if (e.closed) continue;
        if (this.core.tickNumber - this.core.players.get(e.id).ackTick > 100) {
          ws.close(1008, "Snapshot acknowledgement timed out");
          continue;
        }
        if (ws.bufferedAmount > 65536) {
          ws.close(1008, "Connection too slow");
          continue;
        }
        if (now - e.opened > 5 * 60 * 1000) {
          ws.close(4001, "Reconnect to renew account session");
          continue;
        }
        try {
          ws.send(JSON.stringify(this.core.snapshot(e.id)));
        } catch {
          this.leave(ws);
        }
      }
      this.core.changed.clear();
      this.core.events = [];
    } finally {
      this.ticking = false;
    }
  }
  storageFailure() {
    clearInterval(this.timer);
    this.timer = null;
    for (const [ws, e] of this.sockets) {
      if (!e.closed) ws.close(1011, "Cloud storage unavailable; reconnect");
    }
  }
  async save(id) {
    const p = this.core.players.get(id);
    if (p) await this.ctx.storage.put(`player:${id}`, this.core.profile(p));
  }
  async saveAll() {
    const batch = {};
    for (const p of this.core.players.values())
      batch[`player:${p.id}`] = this.core.profile(p);
    if (Object.keys(batch).length) await this.ctx.storage.put(batch);
  }
  async leave(ws) {
    const e = this.sockets.get(ws);
    if (!e || e.closed) return;
    e.closed = true;
    const player = this.core.players.get(e.id);
    if (player) {
      player.lastInput = 0;
      player.command = { throttle: 0, strafe: 0, boost: false, fire: false };
    }
    try {
      await this.save(e.id);
    } finally {
      this.sockets.delete(ws);
      this.core.remove(e.id);
      if (!this.sockets.size) {
        clearInterval(this.timer);
        this.timer = null;
      }
    }
  }
}
