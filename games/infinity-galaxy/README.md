# Infinity Galaxy v0.5.0

Browser space flight and cooperative mining at `/games/infinity-galaxy/`. Blood 0.0.29 remains the actual flight, collision, mining and purchase simulation. Three.js 0.180.0 renders the scene through WebGL2. All game models, textures, decoders and WASM are served from this repository.

## Play

W/S thrust/reverse, arrows steer, A/D strafe, Q/E roll, Shift boost and Space mine. Drag to steer while firing. Touch controls are available. H opens services, Esc pauses local flight. Haven services at (0,0,80) repair and refuel within 90 m. Free recovery preserves coins and upgrades. The playable sector is bounded to 2,800 m. Three targets in the launch corridor introduce mining. Destroyed rocks respawn after 35 simulation seconds.

The flight menu offers **Fly together with CloudLab**. Sign into the existing CloudLab account first. Online progress belongs to that account and restores on another device. One active connection per account and 16 players per Haven instance are supported. Solo progress remains separately stored on this device; untrusted browser balances are never imported into cloud currency. Leaving online mode restores the previous solo save. Online menus idle input; they do not pause the shared world. Connection loss pauses the local client. Flight status (fuel and hull, with a Haven spawn on reconnect) saves every five seconds; rewards and purchases trigger immediate durable storage writes. An interrupted storage write can lose the most recent unsaved flight status. Cloud outages close the room's connections and require reconnecting.

## Visual direction and assets

The primitive hull and distorted-sphere asteroid were replaced. The CC0 tevy.dev Sci-Fi Interceptor includes mechanical geometry, mapped panel details, metallic/roughness/occlusion/normal maps, and compressed KTX2 textures. The primary model has 21,730 triangles with 2K maps; the 2,832 triangle LOD uses 512px maps. Runtime changes orient/scale both LODs in one shared frame, retract landing gear, restrain emission, use stable isotropic cockpit glass, and add mining mounts and correctly located engine plumes. The previous transport was replaced after a reproducible black triangular canopy artifact: forcing material anisotropy onto glass without a valid directional tangent/UV field caused the defect. Graphics presets no longer force this material feature. The new asset has separate high/low models with LOD hysteresis; peer instancing respects hidden parts.

Three fuller CC0 Poly Haven rock scans (`boulder_01`, `rock_07`, `namaqualand_boulder_03`) replace the slab-like lunar scans. Source hero meshes preserve close surface relief; three derived distance levels target 22,000, 3,500 and 180 triangles. UV seams remain intact, repaired normals and baked tangents avoid unstable HDR normal-map shading, and 12% LOD hysteresis prevents threshold chatter. Stone, iron-rich and occasional frosted variants use restrained colors and predominantly matte surfaces. 700 rocks participate in gameplay; up to 1,800 static distant rocks use 110–162 triangle meshes in three instanced draws outside the playable boundary.

Geometry uses quantized attributes in gzip packages, with browser `DecompressionStream` support required. The 1K/2K JPEG PBR maps retain original source bytes. `tools/build-rock-assets.mjs <source-directory>` rebuilds all four levels and matching cut pieces from the three original Poly Haven glTF/bin folders; provenance and original source hashes are recorded in each geometry manifest.

Solar System Scope / INOVE CC BY 4.0 Earth day, night, cloud, Moon and Milky Way maps provide Haven, its distant airless moon and the starfield. A shared world-space sun drives the planet terminator, cloud lighting/shadow offset, lunar shading, spacecraft key light, shadows and a small visible solar disk. The decorative ring is removed. Ocean masking and a Fresnel/GGX highlight distinguish water from land; city lights appear on the night side and dim beneath cloud cover. The mapped moon uses a rough Lommel-Seeliger lighting approximation.

Clouds render on a separate shell with slow relative drift, followed by a thin blue atmospheric limb with restrained warm twilight coloration. Surface haze and shell scattering are inexpensive approximations, not a volumetric atmosphere solver. Planet geography rotates independently of the fixed world-space light; no rapid orbit animation is introduced. Both bodies stay outside the playable sector. Disabling atmosphere uses a lower-resolution sphere and a single-surface cloud fallback, removing both transparent shell draws without removing cloud cover.

Space uses darker astronomical imagery, a neutral sun and a dim environment with approximate planet bounce filtered through PMREM. The environment is generated locally, not a captured HDRI. The original arbitrary rim light is replaced by planet-directed fill; the existing muzzle-light slot becomes an unshadowed forward work lamp so mining targets stay readable. There is no additional light count or shadow pass. Bloom and direct rendering now use the same Three.js ACES and sRGB conversion; transparent blending can still differ between the two paths. See [credits](assets/credits.txt) and the [manifest](assets/asset-manifest.json) for licenses and asset hashes.

Low, Medium, High, Ultra and Custom presets control resolution, distant density, particles, shadows, reflection intensity, atmosphere and bloom. Texture tier and anti-aliasing choices reload the renderer. The 1K tier uses 1K rocks and a 2K sky; 2K uses 2K rocks and an 8K sky. The ship retains its own compressed LOD textures. Hardware MSAA applies to the canvas, with four samples on the HDR scene target when enabled. Adaptive graphics can reduce settings after sustained slow frames. Motion strength honors reduced-motion preference and has a persisted control. Original non-musical engine, laser and impact sounds start on launch; no soundtrack is included.

Implemented effects include layered shader exhaust, throttle/boost response, speed-sensitive FOV, chase inertia, banking, adjustable vibration/recoil and mount-to-surface laser pulses. Mining contact resolves against actual rock triangles through a cached spatial grid; short-lived heat/scorch marks stay attached to the rotating rock. Destruction splits the matching near mesh into eight large pieces with fresh cut faces, smaller chips, expanding soft dust and layered original crack/rumble audio. Interior caps are an approximation, not Voronoi fracture or a physical volume simulation. Fixed pools bound chunks (192), dust (256), scars (48), cosmetic ore (64) and pulses (16). Scars expire after 12 seconds and clear on destruction/respawn.

A compact integrity meter and reward animation confirm successful mining. Online laser feedback is immediate; damage, destruction and rewards still come from the server. Duplicate hit events are ignored. Curving ore pieces are visual feedback only and never award coins; authoritative collection remains immediate. Effects reset when changing solo/online modes. Camera and reward motion honor the motion-strength setting.

Not implemented: per-object motion blur, volumetric shafts, full atmospheric integration, subsurface ice scattering, geometry displacement, screen-space AO, temporal AA or GPU simulation of particles. AO comes from asset maps. There are no inactive controls advertising those features. New sectors and gas giants remain outside this bounded environment. The canonical game-dev/Blender toolchain is unavailable in this workspace; no Blender validation or original hand-modelled asset claim is made.

## Reference review

The supplied 34.5 second portrait reference was inspected at 00:09–00:26. At 09–11 s, mechanical hull definition and rock relief are the main quality cues. At 13–17 s, the large planet, many depth layers and mixed ice/dark rock make the scene read as a dense belt. At 19–25 s, restrained bright engines, destruction chunks and camera movement provide energy. Captures were reviewed at 1920×1080 and used to refine belt depth, ring shading, exhaust attachment and bloom. The reference's exact assets were not copied. Equivalent fidelity and stable 60 FPS are not certified.

## Architecture and trust boundary

- `simulation/lib.blood`: flight integration, fuel, shield/hull, ray hit selection, mining reward, purchases, shared rock lifecycle through `ig_tick_rocks`.
- `simulation.js`: browser ABI. State remains 14 f64; rocks remain 8 f64. Typed views refresh after WASM growth. Solo save ABI is unchanged.
- `asset-library.js`, `rock-library.js`, `rock-surface.js`, `licensed-ship.js`, `asteroid-belt.js`, `distant-belt.js`, `planet.js`, `lighting.js`: asynchronous asset loading and rendering systems.
- `renderer.js`, `mining-effects.js`, `flight-feel.js`, `postprocessing.js`, `audio.js`: rendering, camera, bounded pools, optional HDR bloom and original SFX.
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

The earlier v0.4 ten-second mining render sample in headless Chrome on NVIDIA RTX 3060 (ANGLE/D3D11), 1920×1080, High with 2K maps, averaged about 237 FPS, with 4.3 ms p95/p99 and one 75 ms maximum interval. The average exceeds 60 FPS on this machine; isolated frame stalls remain and the sample does not certify other hardware, long sessions or a full 16-player room. The earlier forced SwiftShader pass ran around 2–3 FPS and is not a hardware benchmark. Set SOFTWARE_WEBGL=1 for fallback smoke testing.

Run `node games/infinity-galaxy/tests/mining-render.cjs` with the same browser/screenshot variables for actual Blood mining, real GPU framebuffer finiteness, quality switching, bounded performance measurement, four 1080p captures and an offline rendering of the original SFX. Unit coverage compares surface-grid queries with exhaustive triangle queries, checks attached scars and eight-piece breakup, and verifies that cosmetic effects never change rewards.

The ship-specific regression can be repeated with `node games/infinity-galaxy/tests/ship-render.cjs` using the same Playwright and screenshot variables. It loads the actual compressed GLBs and renders 15 quality/attitude combinations, checks isotropic cockpit materials, a shared LOD frame, exactly one active LOD and visibility-aware peer parts, and retains high/low 1080p captures. The comparison that isolated the original artifact used the same pose with material anisotropy enabled versus disabled; disabling shadows alone did not remove it.

The planet/lighting regression is `node games/infinity-galaxy/tests/planet-render.cjs`. With `BENCHMARK_TAG=baseline` it records comparable High flight, High planet and Low flight scenes; use a distinct tag for candidates. GPU timer queries are sampled where supported and discarded after a disjoint signal. The test also retains finite HDR readbacks, opaque bloom/direct color comparison and moon/sun captures. It is a project-owned Playwright regression, not a sealed game-dev capture bundle.

In the matched six-second v0.4/v0.5 samples on this RTX 3060, 1920×1080 and 2K maps, all three scenarios remained near the 240 FPS display cap. GPU p95 changed from 4.22 to 4.10 ms (High flight), 4.18 to 4.11 ms (planet close view) and 4.54 to 4.28 ms (Low flight). Driver timing variation prevents attributing these small differences to the changes. High flight adds two draws, about 6,700 triangles (under 0.5%) and one texture; Low flight removes about 6,400 triangles. The unchanged FPS and bounded GPU times show no regression in these samples, not a guarantee for other hardware, browsers or long sessions. The new original 2K moon JPEG adds about 1 MB of download data. The opaque color regression differs by 0.17/255 mean RGB with bloom strength zero.

## Deployment

The existing main-branch Worker deployment publishes the new `INFINITY` binding and additive SQLite Durable Object migration `infinity-v1`; `COMMUNITY` remains intact. The server imports the tracked simulation WASM, so changes to its simulation/config/persistence dependencies must also trigger Worker deployment. Pages serves the frontend separately. Wait for both deployments, verify anonymous requests cannot read profiles, and perform a signed-in two-account test before certifying production co-op. The earlier dependency-security release was already deployed; this overhaul's publication status belongs in its PR/deployment report, not inferred from this document.

The v0.5 mining rerun averaged 236.9 FPS with 4.3 ms p95/p99 and one 79.2 ms interval. A concurrent-check sample averaged 232.9 FPS with 4.3 ms p95, 8.3 ms p99 and an 83.4 ms maximum. Isolated stalls persist; the matched planet/flight comparison above is the performance acceptance evidence.
