const API = "https://api.danny4686.com/v1";
export class OnlineSession {
  constructor(sim, onSnapshot, onStatus) {
    this.sim = sim;
    this.onSnapshot = onSnapshot;
    this.onStatus = onStatus;
    this.mode = "solo";
    this.ready = false;
    this.seq = 0;
    this.id = null;
    this.retry = 0;
    this.generation = 0;
  }
  async join() {
    const generation = ++this.generation;
    this.onStatus("Checking CloudLab account…");
    const r = await fetch(`${API}/session`, {
        credentials: "include",
        cache: "no-store",
      }),
      session = await r.json();
    if (generation !== this.generation) throw Error("Connection cancelled");
    if (!r.ok) throw Error("CloudLab account service unavailable");
    if (!session.authenticated)
      throw Error("Sign in to your CloudLab account first.");
    this.accountId = session.user.id;
    this.mode = "online";
    this.ready = false;
    this.socket?.close(1000, "Replacing connection");
    return new Promise((resolve, reject) => {
      const ws = (this.socket = new WebSocket(
        "wss://api.danny4686.com/v1/infinity/socket",
      ));
      let welcomed = false;
      const timer = setTimeout(() => {
        ws.close();
        reject(Error("Online sector did not respond"));
      }, 15000);
      ws.onmessage = (e) => {
        if (this.socket !== ws) return;
        let msg;
        try {
          msg = JSON.parse(e.data);
        } catch {
          return;
        }
        if (
          !["welcome", "snapshot"].includes(msg.type) ||
          !Array.isArray(msg.state) ||
          msg.state.length !== 14 ||
          !msg.state.every(Number.isFinite)
        )
          return;
        if (msg.type === "welcome") {
          clearTimeout(timer);
          welcomed = true;
          this.id = msg.id;
          this.seq = 0;
          this.ready = true;
          this.retry = 0;
          clearInterval(this.sessionTimer);
          this.sessionTimer = setInterval(() => this.checkAccount(), 30000);
          this.sim.state.set(msg.state);
          this.onStatus(
            `Connected as ${session.user.username} · Cloud progress active`,
          );
          resolve();
        }
        this.lastTick = msg.tick;
        const s = this.sim.state,
          error = Math.hypot(...[0, 1, 2].map((i) => msg.state[i] - s[i]));
        for (let i = 0; i < 6; i++)
          s[i] =
            error > 25 || msg.action === "recover"
              ? msg.state[i]
              : s[i] + (msg.state[i] - s[i]) * 0.45;
        for (let i = 6; i < 14; i++) s[i] = msg.state[i];
        for (const [index, h, t] of msg.rocks || [])
          if (Number.isInteger(index) && index >= 0 && index < 700) {
            this.sim.rocks[index * 8 + 4] = h;
            this.sim.rocks[index * 8 + 6] = t;
          }
        this.onSnapshot(msg);
      };
      ws.onerror = () => {
        clearTimeout(timer);
        if (!welcomed)
          reject(
            Error(
              "Could not join Haven. Check your connection and leave any other active device session.",
            ),
          );
      };
      ws.onclose = (event) => {
        clearTimeout(timer);
        if (this.socket !== ws) return;
        this.ready = false;
        this.onStatus("Disconnected · Flight paused; cloud progress is kept");
        if (
          welcomed &&
          [4001, 1006].includes(event.code) &&
          this.mode === "online" &&
          this.retry++ < 3
        )
          this.reconnectTimer = setTimeout(() => {
            if (this.mode === "online")
              this.join().catch((e) => this.onStatus(e.message));
          }, 1500);
        if (!welcomed) reject(Error("Online sector unavailable"));
      };
    });
  }
  send(controls, q) {
    if (!this.ready || this.socket?.readyState !== 1) return;
    this.socket.send(
      JSON.stringify({
        type: "input",
        seq: ++this.seq,
        tick: this.lastTick,
        q: q.toArray(),
        throttle: controls.throttle,
        strafe: controls.strafe,
        boost: Boolean(controls.boost),
        fire: Boolean(controls.fire),
      }),
    );
  }
  action(type, upgrade) {
    if (this.ready)
      this.socket.send(
        JSON.stringify({ type, ...(type === "buy" ? { upgrade } : {}) }),
      );
  }
  leave() {
    this.generation++;
    clearTimeout(this.reconnectTimer);
    clearInterval(this.sessionTimer);
    this.mode = "solo";
    this.ready = false;
    const ws = this.socket;
    this.socket = null;
    ws?.close(1000, "Leaving sector");
    this.onStatus("Solo · Progress saved on this device");
  }
  async checkAccount() {
    try {
      const r = await fetch(`${API}/session`, {
        credentials: "include",
        cache: "no-store",
      });
      if (!r.ok) return;
      const session = await r.json();
      if (!session.authenticated || session.user?.id !== this.accountId) {
        this.leave();
        location.reload();
      }
    } catch {}
  }
}
