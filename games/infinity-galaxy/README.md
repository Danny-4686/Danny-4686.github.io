# Infinity Galaxy v0.3.1

Browser space flight and cooperative mining at `/games/infinity-galaxy/`. Blood 0.0.29 remains the actual flight, collision, mining and purchase simulation. Three.js 0.180.0 renders the scene through WebGL2. All game models, textures, decoders and WASM are served from this repository.

## Play

W/S thrust/reverse, arrows steer, A/D strafe, Q/E roll, Shift boost and Space mine. Drag to steer while firing. Touch controls are available. H opens services, Esc pauses local flight. Haven services at (0,0,80) repair and refuel within 90 m. Free recovery preserves coins and upgrades. The playable sector is bounded to 2,800 m. Three targets in the launch corridor introduce mining. Destroyed rocks respawn after 35 simulation seconds.

The flight menu offers **Fly together with CloudLab**. Sign into the existing CloudLab account first. Online progress belongs to that account and restores on another device. One active connection per account and 16 players per Haven instance are supported. Solo progress remains separately stored on this device; untrusted browser balances are never imported into cloud currency. Leaving online mode restores the previous solo save. Online menus idle input; they do not pause the shared world. Connection loss pauses the local client. Movement saves every five seconds; rewards and purchases trigger immediate durable storage writes. An interrupted storage write can lose the most recent unsaved movement. Cloud outages close the room's connections and require reconnecting.

## Visual direction and assets

The primitive hull and distorted-sphere asteroid were replaced. The CC0 tevy.dev Sci-Fi Interceptor includes mechanical geometry, mapped panel details, metallic/roughness/occlusion/normal maps, and compressed KTX2 textures. The primary model has 21,730 triangles with 2K maps; the 2,832 triangle LOD uses 512px maps. Runtime changes orient/scale both LODs in one shared frame, retract landing gear, restrain emission, use stable isotropic cockpit glass, and add mining mounts and correctly located engine plumes. The previous transport was replaced after a reproducible black triangular canopy artifact: forcing material anisotropy onto glass without a valid directional tangent/UV field caused the defect. Graphics presets no longer force this material feature. The new asset has separate high/low models with LOD hysteresis; peer instancing respects hidden parts.

Three CC0 Poly Haven scanned lunar-rock families use mapped regolith and different geometry. Their source LODs or derived simplified meshes feed distance buckets and spatial cells. Stone, iron-rich and frosted material variants have restrained color differences. 700 rocks participate in gameplay; up to 1,800 static distant rocks provide depth beyond the playable boundary. Those distant rocks are scenery, outside the mining area. They use 151–181 triangle derived meshes in three instanced draws.

Solar System Scope / INOVE CC BY 4.0 Earth day, night, clouds and Milky Way images provide a large Haven planet and starfield. Animated clouds, a day/night terminator, a Rayleigh-phase limb approximation, and banded rings share the ship's sunlight direction. The sky is an LDR astronomical map, not a captured HDRI. Lighting uses an original floating-point environment filtered through PMREM. See [credits](assets/credits.txt) for attribution and [manifest](assets/asset-manifest.json) for sources, dimensions and SHA-256 hashes.

Low, Medium, High, Ultra and Custom presets control resolution, distant density, particles, shadows, reflection intensity, atmosphere and bloom. Texture tier and anti-aliasing choices reload the renderer. The 1K tier uses 1K rocks and a 2K sky; 2K uses 2K rocks and an 8K sky. The ship retains its own compressed LOD textures. Hardware MSAA applies to the canvas, with four samples on the HDR scene target when enabled. Adaptive graphics can reduce settings after sustained slow frames. Motion strength honors reduced-motion preference and has a persisted control. Original non-musical engine, laser and impact sounds start on launch; no soundtrack is included.

Implemented effects include layered shader exhaust, throttle/boost response, speed-sensitive FOV, chase inertia, banking, adjustable vibration/recoil, actual mount-to-surface beams, soft pooled dust and 48 instanced scanned-rock debris fragments. Debris is an efficient breakup approximation, not pre-fractured matching interiors or Voronoi fracture. Rewards are magnetically collected; floating inventory drops and persistent surface damage decals are not implemented.

Not implemented: per-object motion blur, volumetric shafts, full atmospheric integration, subsurface ice scattering, geometry displacement, screen-space AO, temporal AA or GPU simulation of particles. AO comes from asset maps. There are no inactive controls advertising those features. New sectors and gas giants remain outside this bounded environment. The canonical game-dev/Blender toolchain is unavailable in this workspace; no Blender validation or original hand-modelled asset claim is made.

## Reference review

The supplied 34.5 second portrait reference was inspected at 00:09–00:26. At 09–11 s, mechanical hull definition and rock relief are the main quality cues. At 13–17 s, the large planet, many depth layers and mixed ice/dark rock make the scene read as a dense belt. At 19–25 s, restrained bright engines, destruction chunks and camera movement provide energy. Captures were reviewed at 1920×1080 and used to refine belt depth, ring shading, exhaust attachment and bloom. The reference's exact assets were not copied. Equivalent fidelity and stable 60 FPS are not certified.

## Architecture and trust boundary

- `simulation/lib.blood`: flight integration, fuel, shield/hull, ray hit selection, mining reward, purchases, shared rock lifecycle through `ig_tick_rocks`.
- `simulation.js`: browser ABI. State remains 14 f64; rocks remain 8 f64. Typed views refresh after WASM growth. Solo save ABI is unchanged.
- `asset-library.js`, `licensed-ship.js`, `asteroid-belt.js`, `distant-belt.js`, `planet.js`: asynchronous asset loading and rendering systems.
- `renderer.js`, `flight-feel.js`, `postprocessing.js`, `audio.js`: rendering, camera, bounded pools, optional HDR bloom and original SFX.
- `online.js`, `remote-fleet.js`: authenticated WebSocket client, local Blood prediction, server reconciliation and interpolated batched real peers.
- `cloudflare-admin/src/infinity-api.js`: existing CloudLab session and exact Origin checks, trusted internal identity headers.
- `infinity-sector.js`: account-keyed Durable Object storage, occupied-only 20 Hz timer, transport and limits.
- `infinity-core.js`: authoritative server instance of the **same Blood WASM**. Shared health and contribution-weighted rewards conserve payout. Browser positions, damage and coin claims are rejected.

The server accepts sequenced normalized orientation/control input, checks rotation rate and stops stale controls after 500 ms. Frames are limited to 1,024 characters and 40/s; service commands have a 250 ms limit. Nearby peer snapshots are limited to 1,000 m. Snapshot acknowledgement must stay within 100 ticks; connections renew account authentication every five minutes. Only the owner's state includes currency/upgrades. The single Haven instance is an initial deployment, not global sharding or a native Blood networking implementation. Busy loops and WebSocket traffic incur Cloudflare usage while occupied. No room-wide load or paid hosting budget certification has been performed.

## Build and verify

Serve the repository root over HTTP; `file://` is unsupported. Rebuild with pinned Blood **0.0.29** and LLVM/Clang/wasm-ld **20.1.8** or the checked CI toolchain. `BLOOD_BIN`, `BLOOD_CC` and `BLOOD_WASM_LD` can select local executables. The Blood cache must be writable.

```sh
node games/infinity-galaxy/build.mjs
node --test games/infinity-galaxy/tests/*.test.mjs
node scripts/validate-site.mjs
node scripts/validate-projects.mjs
node scripts/validate-journal.mjs
node scripts/validate-fresh-abyss.mjs
node scripts/validate-centered-labels.mjs
node scripts/security-audit.mjs --history
cd cloudflare-admin
npm ci
npm audit --audit-level=high
npm test
npm exec wrangler -- deploy --dry-run --outdir .wrangler/infinity-test-build
node scripts/infinity-integration.mjs
```

Commit rebuilt `simulation.wasm`: Pages serves tracked static files. The PR's Site Quality workflow runs site/backend checks and actual local Worker WebSocket/persistence integration; Infinity Galaxy WASM compiles the Blood source on Linux. Existing backend dependencies are pinned to Wrangler 4.177.0 with ws 8.23.4 override.

For browser smoke testing, install Playwright 1.56.1 separately, serve port 8765, set `PLAYWRIGHT_MODULE` to the installed module path and run `node games/infinity-galaxy/tests/browser-smoke.cjs`. The script uses installed Windows Chrome and mocks public account requests. Custom graphics settings persist with bounded validation. Run `node games/infinity-galaxy/tests/co-op-browser.mjs` from the repository root after building the Worker bundle, with the same PLAYWRIGHT_MODULE and SCREENSHOT_DIR variables. Separate two-browser testing connects to the actual local Durable Object runtime and verifies cooperative mining and account restoration; only authentication uses test fixtures. Those tests do not certify production login, Safari, Firefox, physical mobile controls or gamepads.

Hardware measurement in headless Chrome on an NVIDIA RTX 3060 (ANGLE/D3D11), **1920×1080, High, 2K rock maps / 8K sky**, after warmup: idle 239.7 FPS average; continuous boost/mining through the cleared launch corridor 239.9 FPS average, 4.3 ms p95, 4.3 ms p99 and 8.2 ms maximum frame interval across ten seconds. The boost capture reached 93 m/s. A separate collision-heavy boost sample averaged 229.6 FPS, with one 29.2 ms maximum interval. These samples exceed the 60 FPS average target on this machine; they do not certify other hardware, browsers, thermal conditions, long sessions or a full 16-player room. The earlier forced SwiftShader pass ran around 2–3 FPS and is not a hardware benchmark. Set SOFTWARE_WEBGL=1 to repeat that fallback smoke path. The overlay reports elapsed frame time, draw calls, triangles and WASM memory.

The ship-specific regression can be repeated with `node games/infinity-galaxy/tests/ship-render.cjs` using the same Playwright and screenshot variables. It loads the actual compressed GLBs and renders 15 quality/attitude combinations, checks isotropic cockpit materials, a shared LOD frame, exactly one active LOD and visibility-aware peer parts, and retains high/low 1080p captures. The comparison that isolated the original artifact used the same pose with material anisotropy enabled versus disabled; disabling shadows alone did not remove it.

## Deployment

The existing main-branch Worker deployment publishes the new `INFINITY` binding and additive SQLite Durable Object migration `infinity-v1`; `COMMUNITY` remains intact. The server imports the tracked simulation WASM, so changes to its simulation/config/persistence dependencies must also trigger Worker deployment. Pages serves the frontend separately. Wait for both deployments, verify anonymous requests cannot read profiles, and perform a signed-in two-account test before certifying production co-op. The earlier dependency-security release was already deployed; this overhaul's publication status belongs in its PR/deployment report, not inferred from this document.
