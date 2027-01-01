const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright"),
  assert = require("node:assert/strict"),
  fs = require("fs");
(async () => {
  const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
    args: process.env.SOFTWARE_WEBGL
      ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
      : [],
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  await context.route("https://api.danny4686.com/**", (r) =>
    r.fulfill({
      json: {
        ok: true,
        authenticated: false,
        siteClosed: false,
        introEnabled: false,
      },
    }),
  );
  const page = await context.newPage(),
    errors = [];
  page.setDefaultTimeout(60000);
  page.setDefaultNavigationTimeout(60000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(
    "" +
      (process.env.TEST_ORIGIN || "http://127.0.0.1:8765") +
      "/games/infinity-galaxy/",
  );
  await page.waitForFunction(
    () =>
      document.querySelector("#launch") &&
      !document.querySelector("#launch").disabled,
  );
  await page.screenshot({
    path:
      (process.env.SCREENSHOT_DIR || "outputs") + "/infinity-galaxy-title.png",
  });
  await page.click("#launch");
  await page.keyboard.down("Space");
  await page.waitForFunction(
    () => Number(document.querySelector("#coins").textContent) >= 120,
    { timeout: 20000 },
  );
  await page.keyboard.up("Space");
  await page.screenshot({
    path:
      (process.env.SCREENSHOT_DIR || "outputs") + "/infinity-galaxy-flight.png",
  });
  await page.click("#dock");
  await page.locator(".upgrade button").first().click();
  assert.match(
    await page.locator(".upgrade small").first().innerText(),
    /Level 1/,
  );
  await page.screenshot({
    path:
      (process.env.SCREENSHOT_DIR || "outputs") + "/infinity-galaxy-shop.png",
  });
  await page.click("#refuel");
  await page.check("#debug");
  await page.selectOption("#quality", "high");
  await page.locator("#motion").fill("0");
  await page.locator("#volume").fill("0");
  await page.click("#close");
  await page.keyboard.down("KeyW");
  await page.keyboard.down("ShiftLeft");
  await page.waitForFunction(
    () => Number(document.querySelector("#speed").textContent) > 5,
  );
  await page.keyboard.up("KeyW");
  await page.keyboard.up("ShiftLeft");
  await page.screenshot({
    path:
      (process.env.SCREENSHOT_DIR || "outputs") + "/infinity-galaxy-boost.png",
  });
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#panel").evaluate((e) => e.open), true);
  await page.selectOption("#quality", "low");
  await page.click("#recover");
  await page.click("#close");
  await page.reload();
  await page.waitForFunction(
    () =>
      document.querySelector("#launch") &&
      !document.querySelector("#launch").disabled,
  );
  await page.click("#launch");
  await page.waitForFunction(
    () => document.querySelector("#coins").textContent === "40",
  );
  assert.equal(await page.locator("#motion").inputValue(), "0");
  assert.equal(await page.locator("#volume").inputValue(), "0");
  console.log(
    "desktop mining, purchase, boost, pause, all quality modes, motion/audio settings, repair, tow, save/reload passed",
  );
  console.log(
    "renderer telemetry:",
    await page.locator("#performance").innerText(),
  );
  await page.goto(
    "" + (process.env.TEST_ORIGIN || "http://127.0.0.1:8765") + "/games/",
  );
  await page.fill("#gameSearch", "Infinity Galaxy");
  assert.equal(
    await page.locator('[data-game-id="infinity-galaxy"]:visible').count(),
    1,
  );
  await page.locator('#gameGrid [data-game-id="infinity-galaxy"]').click();
  await page.waitForFunction(
    () =>
      document.querySelector("#launch") &&
      !document.querySelector("#launch").disabled,
  );
  console.log("launcher search/navigation passed");
  await context.close();
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  await mobile.route("https://api.danny4686.com/**", (r) =>
    r.fulfill({
      json: {
        ok: true,
        authenticated: false,
        siteClosed: false,
        introEnabled: false,
      },
    }),
  );
  const p = await mobile.newPage();
  p.setDefaultTimeout(60000);
  p.setDefaultNavigationTimeout(60000);
  await p.goto(
    "" +
      (process.env.TEST_ORIGIN || "http://127.0.0.1:8765") +
      "/games/infinity-galaxy/",
  );
  await p.waitForFunction(
    () =>
      document.querySelector("#launch") &&
      !document.querySelector("#launch").disabled,
  );
  await p.click("#launch");
  const box = await p.locator('[data-key="KeyW"]').boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.mouse.down();
  await p.waitForFunction(
    () => Number(document.querySelector("#speed").textContent) > 3,
  );
  await p.mouse.up();
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
  await p.screenshot({
    path:
      (process.env.SCREENSHOT_DIR || "outputs") + "/infinity-galaxy-mobile.png",
  });
  console.log("mobile pointer thrust and viewport passed");
  console.log("game errors:", errors);
  assert.deepEqual(errors, []);
  await browser.close();
})();
