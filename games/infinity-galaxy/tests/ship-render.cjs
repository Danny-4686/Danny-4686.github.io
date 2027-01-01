const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict"),
  fs = require("node:fs");
(async () => {
  const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  try {
    const page = await browser.newPage({
        viewport: { width: 1920, height: 1080 },
      }),
      errors = [],
      directory = process.env.SCREENSHOT_DIR || "outputs";
    fs.mkdirSync(directory, { recursive: true });
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.route("**/ship-render-fixture.html*", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<!doctype html><html><head><script type="importmap">{"imports":{"three":"./vendor/three.module.min.js"}}</script><style>html,body{margin:0;width:100%;height:100%}canvas{width:100%;height:100%;display:block}</style></head><body><canvas></canvas></body></html>',
      }),
    );
    await page.goto(
      (process.env.TEST_ORIGIN || "http://127.0.0.1:8765") +
        "/games/infinity-galaxy/ship-render-fixture.html?inspect=ship",
    );
    await page.evaluate(async () => {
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
      view.feel.intensity = 0;
      window.review = { view, T, rocks, state: fresh() };
    });
    const samples = [];
    for (const quality of ["high", "low", "medium", "ultra", "high"]) {
      for (const roll of [0, 0.5, -0.5]) {
        const sample = await page.evaluate(
          ({ quality, roll }) => {
            const { view, T, rocks, state } = review;
            view.setQuality(quality);
            const q = new T.Quaternion().setFromEuler(
              new T.Euler(0.12, 0.2, roll),
            );
            for (let i = 0; i < 20; i++)
              view.draw(
                state,
                q,
                { throttle: 1, boost: true, yaw: 0, strafe: 0 },
                1 / 60,
                1,
                rocks,
              );
            const glass = [];
            view.ship.traverse((o) => {
              if (o.material?.name === "canopy_glass")
                glass.push({
                  anisotropy: o.material.anisotropy,
                  transmission: o.material.transmission,
                });
            });
            let visibleParts = 0;
            view.library.shipLow.children[0].traverseVisible((o) => {
              if (o.isMesh) visibleParts++;
            });
            return {
              quality,
              roll,
              glass,
              visibleLevels: view.ship.userData.lod.levels.filter(
                (l) => l.object.visible,
              ).length,
              sharedFrame:
                view.library.shipHigh.children[0].matrix.elements.every(
                  (v, i) =>
                    Math.abs(
                      v - view.library.shipLow.children[0].matrix.elements[i],
                    ) < 1e-9,
                ),
              visibleParts,
              remoteParts: view.fleet.parts.length,
              thrusters: view.library.shipHigh.userData.thrusters.map((p) =>
                p.toArray(),
              ),
            };
          },
          { quality, roll },
        );
        assert.equal(sample.visibleLevels, 1);
        assert.equal(sample.sharedFrame, true);
        assert.equal(sample.remoteParts, sample.visibleParts);
        assert.ok(sample.glass.length >= 2);
        assert.ok(
          sample.glass.every((m) => m.anisotropy === 0 && m.transmission === 0),
        );
        samples.push(sample);
      }
      if (["high", "low"].includes(quality))
        await page.screenshot({
          path: directory + "/interceptor-" + quality + "-1080.png",
        });
    }
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        passed: true,
        poses: samples.length,
        errors,
        nearbyPeerParts: samples[0].remoteParts,
      }),
    );
    fs.writeFileSync(
      directory + "/interceptor-render-check.json",
      JSON.stringify({ samples, errors }, null, 2),
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
