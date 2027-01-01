import { Simulation } from "./simulation.js";
import { GalaxyRenderer, T } from "./renderer.js";
import { Input } from "./input.js";
import { load, save } from "./persistence.js";
import { UPGRADES, price, capacity, format } from "./config.js";
import { FlightAudio } from "./audio.js";
const audio = new FlightAudio();
const $ = (id) => document.getElementById(id);
let sim,
  view,
  input,
  started = false,
  last = 0,
  accumulator = 0,
  time = 0,
  shotTime = 0,
  lastHud = 0,
  toastUntil = 0,
  frames = 0,
  frameSum = 0,
  fps = 0;
const orientation = new T.Quaternion(),
  rotation = new T.Quaternion(),
  euler = new T.Euler(0, 0, 0, "YXZ"),
  forward = new T.Vector3(),
  right = new T.Vector3(),
  direction = new T.Vector3(),
  from = new T.Vector3(),
  to = new T.Vector3();
const panel = $("panel");
function toast(text) {
  $("toast").textContent = text;
  toastUntil = time + 3;
}
function persist() {
  if (sim)
    $("saveStatus").textContent = save(sim.state)
      ? "Saved on this device"
      : "Storage unavailable — keep this tab open";
}
function distance() {
  const s = sim.state;
  return Math.hypot(s[0], s[1], s[2] - 80);
}
function services() {
  if (!started) return;
  audio.update(0,false,false);
  $("panelTitle").textContent = "Flight paused";
  renderShop();
  panel.showModal();
  input.keys.clear();
  input.fire = false;
  persist();
}
function renderShop() {
  const s = sim.state,
    near = distance() < 90;
  $("dockStatus").textContent = near
    ? "Docking link established. Repairs and fuel are complimentary."
    : `Haven station · ${Math.round(distance())} m away. Approach within 90 m for service, or request a free tow.`;
  $("refuel").disabled = !near;
  $("upgrades").replaceChildren(
    ...UPGRADES.map((u, i) => {
      const row = document.createElement("div");
      row.className = "upgrade";
      const text = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = u.name;
      const detail = document.createElement("small");
      detail.textContent = `${u.detail} · Level ${s[u.slot]}/${u.max}`;
      text.append(title, detail);
      const button = document.createElement("button");
      button.type = "button";
      button.textContent =
        s[u.slot] >= u.max
          ? "Fully upgraded"
          : `${format(price(u, s[u.slot]))} coins`;
      button.disabled =
        !near || s[9] < price(u, s[u.slot]) || s[u.slot] >= u.max;
      button.addEventListener("click", () => {
        if (distance() < 90 && sim.buy(i)) {
          persist();
          renderShop();
        }
      });
      row.append(text, button);
      return row;
    }),
  );
}
$("close").onclick = () => panel.close();
$("menu").onclick = services;
$("dock").onclick = services;
$("refuel").onclick = () => {
  if (distance() < 90) {
    sim.state[6] = capacity(sim.state);
    sim.state[7] = sim.state[8] = 100;
    persist();
    renderShop();
  }
};
$("recover").onclick = () => {
  sim.state.set([0, 0, 45, 0, 0, 0]);
  sim.state[6] = capacity(sim.state);
  sim.state[7] = sim.state[8] = 100;
  orientation.identity();
  persist();
  renderShop();
};
$("quality").onchange = () => {
  $("adaptive").checked = false;
  if (view) view.adaptive = false;
  view?.setQuality($("quality").value);
  try {
    localStorage.setItem("ig:quality", $("quality").value);
  } catch {}
};
$("adaptive").onchange = () => {
  if (view) view.adaptive = $("adaptive").checked;
};
$("volume").oninput = () => {
  audio.setVolume(Number($("volume").value));
  try {
    localStorage.setItem("ig:volume", $("volume").value);
  } catch {}
};
$("debug").onchange = () => {
  $("performance").hidden = !$("debug").checked;
};
$("motion").oninput = () => {
  if (view) view.feel.intensity = Number($("motion").value);
  try {
    localStorage.setItem("ig:motion", $("motion").value);
  } catch {}
};
addEventListener("keydown", (e) => {
  if (e.code === "KeyH" && !panel.open) services();
  if (e.code === "Escape" && !panel.open) {
    e.preventDefault();
    services();
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && started && !panel.open) services();
});
addEventListener("pagehide", persist);
setInterval(persist, 15000);
function radar() {
  const c = $("radar"),
    ctx = c.getContext("2d"),
    s = sim.state,
    a = sim.rocks;
  ctx.clearRect(0, 0, 160, 160);
  ctx.strokeStyle = "#62808c55";
  ctx.beginPath();
  ctx.arc(80, 80, 58, 0, Math.PI * 2);
  ctx.moveTo(80, 8);
  ctx.lineTo(80, 152);
  ctx.moveTo(8, 80);
  ctx.lineTo(152, 80);
  ctx.stroke();
  ctx.fillStyle = "#8bddd3";
  ctx.fillRect(78, 77, 4, 6);
  const inv = orientation.clone().invert(),
    v = new T.Vector3();
  for (let i = 0; i < a.length; i += 8)
    if (a[i + 4] > 0) {
      v.set(a[i] - s[0], a[i + 1] - s[1], a[i + 2] - s[2]).applyQuaternion(inv);
      if (v.lengthSq() < 360000) {
        ctx.fillStyle = i % 72 === 0 ? "#9ce7e7" : "#677e8b";
        ctx.fillRect(80 + v.x * 0.12, 80 + v.z * 0.12, 2, 2);
      }
    }
  v.set(-s[0], -s[1], 80 - s[2]).applyQuaternion(inv);
  ctx.fillStyle = "#f7df9d";
  ctx.fillRect(78 + v.x * 0.12, 78 + v.z * 0.12, 5, 5);
}
function hud() {
  const s = sim.state;
  $("coins").textContent = format(s[9]);
  $("hull").value = s[7];
  $("shield").value = s[8];
  $("fuel").max = capacity(s);
  $("fuel").value = s[6];
  $("speed").textContent = Math.round(Math.hypot(s[3], s[4], s[5]));
  $("mission").textContent =
    s[13] < 3
      ? `Mine ${3 - s[13]} more asteroids. Fit your first upgrade.`
      : s[10] + s[11] + s[12] < 1
        ? "Return to Haven and fit your first upgrade."
        : "First contract complete. Explore the belt and improve your Scout.";
  $("drive").textContent =
    s[6] < 15 ? "LOW FUEL / REQUEST TOW IN SERVICES" : "VECTOR DRIVE / SCOUT";
  if (time > toastUntil) $("toast").textContent = "";
  $("performance").textContent =
    `${fps > 0 ? `${fps.toFixed(0)} FPS · ${(1000 / fps).toFixed(1)} ms` : "Sampling frame times…"}\n${view.renderer.info.render.calls} draw calls · ${view.renderer.info.render.triangles.toLocaleString()} triangles\n700 asteroids · 180 sparks · 48 debris slots\nBloom: ${view.post.enabled && view.post.supported ? "HDR" : "off"} · Motion: ${view.feel.intensity.toFixed(1)}\nMemory: ${Math.round(sim.e.memory.buffer.byteLength / 1024)} KiB WASM\nNetwork: local solo`;
  radar();
}
function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = last ? Math.max(0, (now - last) / 1000) : 0;
  const dt = Math.min(0.05, elapsed);
  last = now;
  frames++;
  frameSum += elapsed;
  if (frameSum > 1) {
    fps = frames / frameSum;
    frames = frameSum = 0;
  }
  if (!sim || !view) return;
  const controls = input.sample(),
    active = started && !panel.open;
  audio.update(
    Math.hypot(sim.state[3], sim.state[4], sim.state[5]),
    controls.boost,
    active,
  );
  view.measure(elapsed, active);
  $("quality").value = view.quality;
  if (active) {
    time += dt;
    accumulator += dt;
    while (accumulator >= 1 / 60) {
      const h = 1 / 60;
      euler.set(controls.pitch * h, controls.yaw * h, controls.roll * h);
      rotation.setFromEuler(euler);
      orientation.multiply(rotation).normalize();
      forward.set(0, 0, -1).applyQuaternion(orientation);
      right.set(1, 0, 0).applyQuaternion(orientation);
      direction
        .copy(forward)
        .multiplyScalar(controls.throttle)
        .addScaledVector(right, controls.strafe * 0.7);
      const strength = direction.length();
      if (strength > 0) direction.normalize();
      sim.step(direction, Math.min(1, strength), controls.boost, h);
      accumulator -= h;
    }
    if (controls.fire && time - shotTime > 0.18) {
      shotTime = time;
      forward.set(0, 0, -1).applyQuaternion(orientation);
      const index = sim.mine(forward),
        s = sim.state;
      from.set(s[0], s[1], s[2]);
      to.copy(forward).multiplyScalar(240).add(from);
      let destroyed = false;
      if (index >= 0) {
        const b = index * 8,
          a = sim.rocks;
        to.set(a[b], a[b + 1], a[b + 2]);
        destroyed = a[b + 4] <= 0;
        $("target").textContent = destroyed
          ? "RESOURCE COLLECTED"
          : `ASTEROID / ${Math.max(0, Math.ceil(a[b + 4]))} HULL`;
        if (destroyed)
          toast(`+${format(a[b + 5])} coins · Magnetic collection`);
      } else $("target").textContent = "PULSE LASER / RANGE 260 m";
      view.shot(from, to, destroyed);
      audio.shot(destroyed);
    }
    const s = sim.state;
    if (s[7] <= 0 || Math.hypot(s[0], s[1], s[2]) > 2800) {
      s.set([0, 0, 45, 0, 0, 0]);
      s[6] = capacity(s);
      s[7] = s[8] = 100;
      orientation.identity();
      toast("Haven recovery complete. Ship repaired; progress retained.");
    }
  } else accumulator = 0;
  view.draw(
    sim.state,
    orientation,
    active ? controls : { throttle: 0, boost: false, yaw: 0, strafe: 0 },
    dt,
    time,
    sim.rocks,
  );
  if (now - lastHud > 125) {
    hud();
    lastHud = now;
  }
}
async function boot() {
  try {
    sim = await Simulation.create(load());
    view = new GalaxyRenderer($("space"), sim.rocks);
    input = new Input($("space"));
    let motion = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : 0.7;
    try {
      const saved = localStorage.getItem("ig:motion");
      if (saved !== null && Number.isFinite(Number(saved)))
        motion = Math.min(1, Math.max(0, Number(saved)));
    } catch {}
    view.feel.intensity = motion;
    $("motion").value = String(motion);
    try {
      const volume = localStorage.getItem("ig:volume");
      if (volume !== null)
        audio.setVolume(Math.min(1, Math.max(0, Number(volume) || 0)));
    } catch {}
    $("volume").value = String(audio.volume);
    try {
      const q = localStorage.getItem("ig:quality");
      if (["low", "medium", "high"].includes(q)) {
        $("quality").value = q;
        view.setQuality(q);
      } else if (matchMedia("(pointer:coarse)").matches) {
        $("quality").value = "low";
        view.setQuality("low");
      }
    } catch {}
    $("launch").disabled = false;
    $("launch").textContent = "Launch into Haven →";
    $("bootStatus").textContent = "Flight systems ready";
    $("launch").onclick = () => {
      audio.start().catch(() => {});
      started = true;
      $("welcome").hidden = true;
      $("hud").hidden = false;
      toast(
        "Haven online. First asteroid directly ahead — hold Space to mine.",
      );
    };
    requestAnimationFrame(frame);
  } catch (error) {
    $("bootStatus").textContent =
      `Unable to launch: ${error.message}. WebGL2 and WebAssembly are required.`;
    console.error(error);
  }
}
boot();
