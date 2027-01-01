const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const fs = require("node:fs"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  try {
    const page = await browser.newPage({
        viewport: { width: 1920, height: 1080 },
      }),
      errors = [];
    const directory = process.env.SCREENSHOT_DIR || "outputs",
      tag = process.env.BENCHMARK_TAG || "candidate";
    fs.mkdirSync(directory, { recursive: true });
    page.setDefaultTimeout(60000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.route("**/planet-fixture.html*", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<!doctype html><html><head><script type="importmap">{"imports":{"three":"./vendor/three.module.min.js"}}</script><style>html,body{margin:0;width:100%;height:100%}canvas{width:100%;height:100%;display:block}</style></head><body><canvas></canvas></body></html>',
      }),
    );
    await page.goto(
      (process.env.TEST_ORIGIN || "http://127.0.0.1:8765") +
        "/games/infinity-galaxy/planet-fixture.html",
    );
    await page.evaluate(async () => {
      localStorage.setItem("ig:textures", "2k");
      const [{ GalaxyRenderer, T }, { field }, { fresh }] = await Promise.all([
        import("./renderer.js"),
        import("./config.js"),
        import("./persistence.js"),
      ]);
      const rocks = field(),
        view = await GalaxyRenderer.create(
          document.querySelector("canvas"),
          rocks,
        );
      view.adaptive = false;
      view.feel.intensity = 0;
      window.planetTest = {
        view,
        T,
        rocks,
        state: fresh(),
        orientation: new T.Quaternion(),
      };
      window.drawPlanet = (t) =>
        view.draw(
          planetTest.state,
          planetTest.orientation,
          { throttle: 0, boost: false, yaw: 0, strafe: 0 },
          1 / 240,
          t,
          rocks,
        );
    });
    const results = [];
    const duration = process.env.CHECKS_ONLY === "1" ? 500 : 6000;
    for (const [name, quality, inspect] of [
      ["flight-high", "high", null],
      ["planet-high", "high", "planet"],
      ["flight-low", "low", null],
    ]) {
      await page.evaluate(
        async ({ quality, inspect }) => {
          const { view } = planetTest;
          view.inspection = inspect;
          view.setQuality(quality);
          drawPlanet(0);
          await view.warmup();
        },
        { quality, inspect },
      );
      await page.evaluate(
        () =>
          new Promise((resolve) => {
            let start;
            function frame(t) {
              start ??= t;
              drawPlanet(0);
              if (t - start < 1200) requestAnimationFrame(frame);
              else resolve();
            }
            requestAnimationFrame(frame);
          }),
      );
      const sample = await page.evaluate(
        (duration) =>
          new Promise((resolve) => {
            const { view } = planetTest,
              gl = view.renderer.getContext(),
              ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
            const pending = [],
              gpu = [],
              frames = [];
            let start,
              last,
              count = 0,
              disjoint = false;
            function frame(t) {
              start ??= t;
              if (last !== undefined) frames.push(t - last);
              last = t;
              if (ext) {
                disjoint ||= gl.getParameter(ext.GPU_DISJOINT_EXT);
                for (let i = pending.length - 1; i >= 0; i--) {
                  const q = pending[i];
                  if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) {
                    gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
                    gl.deleteQuery(q);
                    pending.splice(i, 1);
                  }
                }
              }
              const q =
                ext && count++ % 4 === 0 && pending.length < 16
                  ? gl.createQuery()
                  : null;
              if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
              drawPlanet(0);
              if (q) {
                gl.endQuery(ext.TIME_ELAPSED_EXT);
                pending.push(q);
              }
              if (t - start < duration) requestAnimationFrame(frame);
              else {
                for (const q of pending) gl.deleteQuery(q);
                const stats = (a) => {
                  a.sort((x, y) => x - y);
                  return a.length
                    ? {
                        count: a.length,
                        median: a[Math.floor(a.length * 0.5)],
                        p95: a[Math.floor(a.length * 0.95)],
                        p99: a[Math.floor(a.length * 0.99)],
                        max: a.at(-1),
                      }
                    : null;
                };
                resolve({
                  fps: frames.length / ((t - start) / 1000),
                  frameMs: stats(frames),
                  gpuMs: disjoint ? null : stats(gpu),
                  disjoint,
                  draws: view.renderer.info.render.calls,
                  triangles: view.renderer.info.render.triangles,
                  geometries: view.renderer.info.memory.geometries,
                  textures: view.renderer.info.memory.textures,
                  renderer: gl.getParameter(
                    gl.getExtension("WEBGL_debug_renderer_info")
                      ?.UNMASKED_RENDERER_WEBGL || gl.RENDERER,
                  ),
                });
              }
            }
            requestAnimationFrame(frame);
          }),
        duration,
      );
      assert.ok(
        Number.isFinite(sample.fps) && sample.frameMs?.count > 0,
        JSON.stringify(sample),
      );
      const finite = await page.evaluate(() => {
        const { view, T } = planetTest;
        const target = new T.WebGLRenderTarget(256, 144, { type: T.FloatType });
        const pixels = new Float32Array(256 * 144 * 4);
        view.renderer.setRenderTarget(target);
        view.renderer.render(view.scene, view.camera);
        view.renderer.readRenderTargetPixels(target, 0, 0, 256, 144, pixels);
        view.renderer.setRenderTarget(null);
        target.dispose();
        drawPlanet(0);
        return pixels.every(Number.isFinite) && pixels.some((x) => x > 0.01);
      });
      assert.equal(finite, true);
      await page.screenshot({ path: `${directory}/planet-${tag}-${name}.png` });
      results.push({ name, quality, ...sample, finite });
    }
    let color = null;
    if (tag !== "baseline") {
      color = await page.evaluate(async () => {
        const { view } = planetTest;
        view.inspection = "planet";
        view.setQuality("high");
        const visibility = view.scene.children.map((o) => o.visible);
        for (const o of view.scene.children)
          if (o !== view.planet) o.visible = false;
        view.library.planet.setQuality({ atmosphere: false });
        const read = () => {
          drawPlanet(0);
          const gl = view.renderer.getContext(),
            pixels = new Uint8Array(
              gl.drawingBufferWidth * gl.drawingBufferHeight * 4,
            );
          gl.readPixels(
            0,
            0,
            gl.drawingBufferWidth,
            gl.drawingBufferHeight,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            pixels,
          );
          return pixels;
        };
        view.post.enabled = false;
        const direct = read();
        view.post.enabled = true;
        view.post.composite.uniforms.strength.value = 0;
        const hdr = read();
        let sum = 0;
        const errors = [];
        for (let i = 0; i < direct.length; i += 64) {
          let e = 0;
          for (let c = 0; c < 3; c++) e += Math.abs(direct[i + c] - hdr[i + c]);
          e /= 3;
          sum += e;
          errors.push(e);
        }
        errors.sort((a, b) => a - b);
        const result = {
          meanRGBError: sum / errors.length,
          p95RGBError: errors[Math.floor(errors.length * 0.95)],
        };
        view.scene.children.forEach((o, i) => (o.visible = visibility[i]));
        view.setQuality("high");
        return result;
      });
      assert.ok(color.meanRGBError < 2, JSON.stringify(color));
      assert.ok(color.p95RGBError < 5, JSON.stringify(color));
      await page.evaluate(() => {
        const { view, T } = planetTest;
        view.inspection = "planet";
        drawPlanet(0);
        const moon = view.library.planet.moon,
          center = moon.getWorldPosition(new T.Vector3());
        view.camera.position
          .copy(center)
          .addScaledVector(view.library.planet.uniforms.sun.value, 1350);
        view.camera.lookAt(center);
        view.camera.fov = 42;
        view.camera.updateProjectionMatrix();
        view.post.render(view.scene, view.camera);
      });
      await page.screenshot({ path: `${directory}/planet-${tag}-moon.png` });
      const solar = await page.evaluate(() => {
        const { view, T } = planetTest;
        view.inspection = null;
        drawPlanet(0);
        const direction = view.sun.position
          .clone()
          .sub(view.sun.target.position)
          .normalize();
        view.camera.lookAt(
          view.camera.position.clone().addScaledVector(direction, 1000),
        );
        view.camera.fov = 35;
        view.camera.updateProjectionMatrix();
        view.post.render(view.scene, view.camera);
        const gl = view.renderer.getContext(),
          pixel = new Uint8Array(4);
        gl.readPixels(
          gl.drawingBufferWidth >> 1,
          gl.drawingBufferHeight >> 1,
          1,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixel,
        );
        const blocker = new T.Mesh(
          new T.PlaneGeometry(20, 20),
          new T.MeshBasicMaterial({ color: 0x000000, toneMapped: false }),
        );
        blocker.position
          .copy(view.camera.position)
          .addScaledVector(direction, 500);
        blocker.quaternion.copy(view.solarDisk.quaternion);
        view.scene.add(blocker);
        view.post.render(view.scene, view.camera);
        const blocked = new Uint8Array(4);
        gl.readPixels(
          gl.drawingBufferWidth >> 1,
          gl.drawingBufferHeight >> 1,
          1,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          blocked,
        );
        view.scene.remove(blocker);
        blocker.geometry.dispose();
        blocker.material.dispose();
        view.post.render(view.scene, view.camera);
        return {
          center: Array.from(pixel),
          occludedCenter: Array.from(blocked),
          alignment: view.solarDisk.position
            .clone()
            .sub(view.camera.position)
            .normalize()
            .dot(direction),
        };
      });
      assert.ok(solar.alignment > 0.99999);
      assert.ok(
        solar.center.slice(0, 3).every((x) => x > 220),
        JSON.stringify(solar),
      );
      assert.ok(
        solar.occludedCenter.slice(0, 3).every((x) => x < 30),
        JSON.stringify(solar),
      );
      await page.screenshot({ path: `${directory}/planet-${tag}-sun.png` });
    }
    const planet = await page.evaluate(() => {
      const { view } = planetTest;
      return {
        children: view.planet.children.length,
        radius: view.planetSurface.geometry.parameters.radius,
        planetWorld: view.planet.position.toArray(),
        sunDirection: view.sun.position
          .clone()
          .sub(view.sun.target.position)
          .normalize()
          .toArray(),
        cloudLayer: !!view.library.planet.cloudLayer,
        ring: !!view.library.planet.ring,
      };
    });
    assert.deepEqual(errors, []);
    const result = { tag, results, planet, color, errors };
    fs.writeFileSync(
      `${directory}/planet-${tag}-check.json`,
      JSON.stringify(result, null, 2),
    );
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
