// Actual GPU/physics and sound regression, with a local test page only.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
(async () => {
  const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  try {
    const directory = process.env.SCREENSHOT_DIR || "outputs";
    fs.mkdirSync(directory, { recursive: true });
    const page = await browser.newPage({
        viewport: { width: 1920, height: 1080 },
      }),
      errors = [];
    page.setDefaultTimeout(60000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.route("**/mining-fixture.html*", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<!doctype html><html><head><script type="importmap">{"imports":{"three":"./vendor/three.module.min.js"}}</script><style>html,body{margin:0;width:100%;height:100%;background:#03060b}canvas{width:100%;height:100%;display:block}</style></head><body><canvas></canvas></body></html>',
      }),
    );
    await page.goto(
      (process.env.TEST_ORIGIN || "http://127.0.0.1:8765") +
        "/games/infinity-galaxy/mining-fixture.html?inspect=rock",
    );
    await page.evaluate(async () => {
      const [{ GalaxyRenderer, T }, { Simulation }, { fresh }] =
        await Promise.all([
          import("./renderer.js"),
          import("./simulation.js"),
          import("./persistence.js"),
        ]);
      const sim = await Simulation.create(fresh()),
        view = await GalaxyRenderer.create(
          document.querySelector("canvas"),
          sim.rocks,
        );
      view.setQuality("high");
      view.feel.intensity = 0.7;
      await view.warmup();
      window.miningTest = {
        view,
        sim,
        T,
        time: 0,
        q: new T.Quaternion(),
        direction: new T.Vector3(0, 0, -1),
        ship: new T.Vector3(0, 0, 45),
      };
      window.drawMining = (frames) => {
        for (let i = 0; i < frames; i++) {
          miningTest.time += 1 / 60;
          view.draw(
            sim.state,
            miningTest.q,
            { throttle: 0, boost: false, yaw: 0, strafe: 0 },
            1 / 60,
            miningTest.time,
            sim.rocks,
          );
        }
      };
      drawMining(2);
    });
    await page.screenshot({ path: directory + "/mining-rock-close-1080.png" });
    const impact = await page.evaluate(() => {
      const { sim, view, direction, ship } = miningTest,
        index = sim.mine(direction);
      view.mineHit(index, ship, direction, false, sim.rocks, {
        collect: false,
      });
      drawMining(2);
      return {
        health: sim.rocks[4],
        coins: sim.state[9],
        stats: view.mining.stats,
      };
    });
    assert.equal(impact.coins, 0);
    assert.ok(impact.health > 0 && impact.health < 65);
    assert.equal(impact.stats.scars, 1);
    assert.ok(impact.stats.chunks > 0);
    await page.screenshot({ path: directory + "/mining-impact-1080.png" });
    const broken = await page.evaluate(() => {
      const { sim, view, direction, ship } = miningTest;
      for (let i = 0; i < 3; i++) {
        drawMining(10);
        const index = sim.mine(direction);
        view.mineHit(
          index,
          ship,
          direction,
          sim.rocks[index * 8 + 4] <= 0,
          sim.rocks,
          { collect: true },
        );
      }
      drawMining(2);
      return {
        coins: sim.state[9],
        health: sim.rocks[4],
        stats: view.mining.stats,
        big: view.mining.chunks.filter((p) => p.life > 0 && p.big).length,
      };
    });
    assert.equal(broken.coins, 60);
    assert.ok(broken.health <= 0);
    assert.equal(broken.big, 8);
    assert.equal(broken.stats.scars, 0);
    assert.ok(broken.stats.ore > 0);
    await page.screenshot({ path: directory + "/mining-fracture-1080.png" });
    await page.evaluate(() => drawMining(10));
    await page.screenshot({ path: directory + "/mining-fragments-1080.png" });
    const gpu = await page.evaluate(() => {
      const { view, T } = miningTest;
      if (!view.renderer.extensions.has("EXT_color_buffer_float"))
        return { checked: false };
      const target = new T.WebGLRenderTarget(192, 108, { type: T.FloatType }),
        pixels = new Float32Array(192 * 108 * 4);
      view.renderer.setRenderTarget(target);
      view.renderer.render(view.scene, view.camera);
      view.renderer.readRenderTargetPixels(target, 0, 0, 192, 108, pixels);
      view.renderer.setRenderTarget(null);
      target.dispose();
      return {
        checked: true,
        finite: pixels.every(Number.isFinite),
        nonzero: pixels.some((n) => n > 0.001),
      };
    });
    if (gpu.checked) {
      assert.equal(gpu.finite, true);
      assert.equal(gpu.nonzero, true);
    }
    for (const quality of ["low", "medium", "high", "ultra", "high"]) {
      const result = await page.evaluate((q) => {
        const { view, sim } = miningTest;
        view.setQuality(q);
        drawMining(2);
        return { light: view.mining.light.intensity, coins: sim.state[9] };
      }, quality);
      assert.ok(Number.isFinite(result.light));
      assert.equal(result.coins, 60);
    }
    const performance = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const { view, sim, T, q, direction, ship } = miningTest;
          view.inspection = null;
          let start,
            last,
            lastShot = -1;
          const samples = [];
          function frame(t) {
            if (start === undefined) {
              start = last = t;
            } else {
              samples.push(t - last);
              last = t;
            }
            const elapsed = (t - start) / 1000;
            miningTest.time += 1 / 240;
            if (elapsed - lastShot > 0.18) {
              lastShot = elapsed;
              const i = sim.mine(direction);
              if (i >= 0)
                view.mineHit(
                  i,
                  ship,
                  direction,
                  sim.rocks[i * 8 + 4] <= 0,
                  sim.rocks,
                  { collect: true },
                );
            }
            view.draw(
              sim.state,
              q,
              { throttle: 0, boost: false, yaw: 0, strafe: 0 },
              1 / 240,
              miningTest.time,
              sim.rocks,
            );
            if (elapsed < 10) requestAnimationFrame(frame);
            else {
              samples.sort((a, b) => a - b);
              resolve({
                frames: samples.length,
                seconds: elapsed,
                averageFPS: samples.length / elapsed,
                p95: samples[Math.floor(samples.length * 0.95)],
                p99: samples[Math.floor(samples.length * 0.99)],
                max: samples.at(-1),
                draws: view.renderer.info.render.calls,
                triangles: view.renderer.info.render.triangles,
              });
            }
          }
          requestAnimationFrame(frame);
        }),
    );
    const sound = await page.evaluate(async () => {
      const { FlightAudio } = await import("./audio.js"),
        context = new OfflineAudioContext(2, 96000, 48000);
      Object.defineProperty(context, "state", { value: "running" });
      const audio = new FlightAudio();
      audio.context = context;
      audio.master = context.createGain();
      audio.master.gain.value = 0.25;
      audio.master.connect(context.destination);
      audio.noise = context.createBuffer(1, 48000, 48000);
      const noise = audio.noise.getChannelData(0);
      let seed = 486;
      for (let i = 0; i < noise.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        noise[i] = seed / 2147483648 - 1;
      }
      audio.pulse();
      audio.impact(true, 10, 100);
      const buffer = await context.startRendering();
      await new Promise((r) => setTimeout(r, 0));
      const data = buffer.getChannelData(0);
      let peak = 0,
        energy = 0;
      for (const n of data) {
        peak = Math.max(peak, Math.abs(n));
        energy += n * n;
      }
      return {
        peak,
        rms: Math.sqrt(energy / data.length),
        voices: audio.voices,
        pcm: Array.from(data),
      };
    });
    assert.ok(sound.peak < 0.95 && sound.rms > 0.001);
    assert.equal(sound.voices, 0);
    const wav = Buffer.alloc(44 + sound.pcm.length * 2);
    wav.write("RIFF");
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.write("WAVEfmt ", 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(48000, 24);
    wav.writeUInt32LE(96000, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write("data", 36);
    wav.writeUInt32LE(sound.pcm.length * 2, 40);
    sound.pcm.forEach((v, i) =>
      wav.writeInt16LE(
        Math.max(-32768, Math.min(32767, Math.round(v * 32767))),
        44 + i * 2,
      ),
    );
    fs.writeFileSync(directory + "/mining-fracture-sfx.wav", wav);
    delete sound.pcm;
    assert.deepEqual(errors, []);
    const result = { impact, broken, gpu, performance, sound, errors };
    fs.writeFileSync(
      directory + "/mining-render-check.json",
      JSON.stringify(result, null, 2),
    );
    console.log(result);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
