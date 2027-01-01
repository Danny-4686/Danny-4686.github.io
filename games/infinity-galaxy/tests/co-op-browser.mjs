// Local account fixtures bridge two real browsers to the actual Worker runtime. Never a production auth bypass.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { readdirSync, mkdirSync } from "node:fs";
const screenshots = process.env.SCREENSHOT_DIR || "outputs";
mkdirSync(screenshots, { recursive: true });
const require = createRequire(import.meta.url),
  { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright"),
  {
    Miniflare,
    convertV4MiniflareOptions,
  } = require("../../../cloudflare-admin/node_modules/miniflare");
const directory = resolve("cloudflare-admin/.wrangler/infinity-test-build"),
  modules = readdirSync(directory)
    .filter((f) => f === "entry.js" || f.endsWith(".wasm"))
    .map((f) => ({
      type: f.endsWith(".wasm") ? "CompiledWasm" : "ESModule",
      path: resolve(directory, f),
    }));
const mf = new Miniflare(
  convertV4MiniflareOptions({
    modules,
    modulesRoot: directory,
    name: "infinity-browser",
    compatibilityDate: "2026-08-01",
    durableObjects: {
      INFINITY: { className: "InfinitySector", useSQLite: true },
    },
    port: 0,
  }),
);
const ns = await mf.getDurableObjectNamespace("INFINITY"),
  room = ns.get(ns.idFromName("browser-haven"));
const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
    args: process.env.SOFTWARE_WEBGL
      ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
      : [],
  }),
  errors = [];
async function player(id, name) {
  const context = await browser.newContext({
      viewport: { width: 720, height: 480 },
    }),
    page = await context.newPage();
  const channels = [];
  context.on("close", () => {
    for (const ws of channels) {
      try {
        ws.close(1000, "Device closed");
      } catch {}
    }
  });
  page.on("framenavigated", (f) => {
    if (f === page.mainFrame()) console.log(name, "URL", f.url());
  });
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log("PAGEERROR", e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.route("https://api.danny4686.com/**", (r) =>
    r.fulfill({
      json: r.request().url().includes("/session")
        ? { authenticated: true, user: { id, username: name } }
        : { ok: true, siteClosed: false },
    }),
  );
  await page.routeWebSocket(
    "wss://api.danny4686.com/v1/infinity/socket",
    async (socket) => {
      const response = await room.fetch("https://infinity.internal/socket", {
        headers: {
          Upgrade: "websocket",
          "X-Infinity-User": id,
          "X-Infinity-Name": name,
        },
      });
      if (response.status !== 101) {
        socket.close();
        return;
      }
      const ws = response.webSocket;
      channels.push(ws);
      ws.addEventListener("message", (e) => socket.send(e.data));
      socket.onMessage((data) => ws.send(data));
      socket.onClose(() => ws.close(1000, "Browser left"));
      ws.accept();
    },
  );
  await page.goto("http://127.0.0.1:8765/games/infinity-galaxy/");
  await page.waitForFunction(
    () =>
      document.querySelector("#launch") &&
      !document.querySelector("#launch").disabled,
    { timeout: 60000 },
  );
  console.log(name, "READY", await page.title());
  await page.screenshot({
    path: screenshots + "/coop-before-" + name + ".png",
  });
  await page.click("#launch");
  await page.click("#dock");
  await page.click("#connectOnline");
  await page.waitForFunction(
    () =>
      document
        .querySelector("#onlineStatus")
        .textContent.includes("Connected as"),
    { timeout: 20000 },
  );
  await page.click("#close");
  return { page, context };
}
try {
  const a = await player("alice-fixture", "Alice"),
    b = await player("bob-fixture", "Bob");
  await a.page.keyboard.down("Space");
  await b.page.keyboard.down("Space");
  await a.page.waitForFunction(
    () => Number(document.querySelector("#coins").textContent) > 0,
    { timeout: 30000 },
  );
  await b.page.waitForFunction(
    () => Number(document.querySelector("#coins").textContent) > 0,
    { timeout: 30000 },
  );
  await a.page.keyboard.up("Space");
  await b.page.keyboard.up("Space");
  await a.page.screenshot({ path: screenshots + "/infinity-coop-alice.png" });
  await b.page.screenshot({ path: screenshots + "/infinity-coop-bob.png" });
  const coins = await a.page.locator("#coins").innerText();
  await a.context.close();
  await new Promise((r) => setTimeout(r, 300));
  const restored = await player("alice-fixture", "Alice");
  await restored.page.waitForFunction(
    (expected) => document.querySelector("#coins").textContent === expected,
    coins,
    { timeout: 20000 },
  );
  console.log(
    JSON.stringify({
      cooperativeBrowserMining: true,
      cloudRestoredCoins: coins,
      errors,
    }),
  );
  if (errors.length) throw Error(errors.join("\n"));
} finally {
  await browser.close();
  await mf.dispose();
}
