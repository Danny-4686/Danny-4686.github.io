# Infinity Galaxy — first flight

Playable local solo prototype for `/games/infinity-galaxy/`. **Not deployed.** This is a first vertical slice, not completion of the master roadmap.

## Run and build

Serve the repository root with any static HTTP server, then open `/games/infinity-galaxy/`. Do not open index.html with `file://`; browser module and WASM requests require HTTP. The committed WASM and vendored renderer make the game independent of runtime CDNs and npm. Existing site scripts still contact CloudLab services.

Rebuild with **Blood 0.0.29**, LLVM **20.1.8** (locally tested), Clang and wasm-ld on PATH:

```
node games/infinity-galaxy/build.mjs
node --test games/infinity-galaxy/tests/*.test.mjs
node scripts/validate-site.mjs
node scripts/validate-journal.mjs
```

`BLOOD_BIN`, `BLOOD_CC`, `BLOOD_WASM_LD` can select workspace-local executables. Blood's own cache must be writable. Blood check/lint, VM tests and a freestanding cdylib build run in build.mjs. The PR workflow downloads and verifies the pinned compiler, builds and tests; it never publishes. Linux compilation and all simulation tests also passed in GitHub Actions (run 53065914129). GitHub Pages continues serving the existing main branch and tracked static WASM. Merge only after approval, with a rebuilt WASM artifact.

## Play

W/S thrust/reverse; arrows pitch/yaw; A/D strafe; Q/E roll; Shift boost; Space mine. Drag the scene to steer while firing. Touch buttons provide thrust, reverse, boost and mining. Gamepad bindings are implemented but require physical-device validation. H opens services; Esc pauses. Haven service ring is behind the spawn at (0,0,80). Approach within 90 m to buy upgrades or refuel/repair for free. Emergency towing is always free. Flying outside the bounded Haven sector or losing hull triggers recovery without losing progression.

Three initial targets sit along the launch corridor. Destroy asteroids, collect coins through automatic magnetic collection, return for drive/tank/laser upgrades. Remaining asteroid health is shown after a hit. Destroyed asteroids respawn after 35 simulation seconds. Saves are versioned and local to this browser, with a safe station spawn on reload. A full or unavailable localStorage is reported. There is no shared economy, leaderboard or cloud-save integration for this game.

## Architecture

| File | Responsibility |
| --- | --- |
| simulation/lib.blood | Authoritative within this local process: integration, fuel, collision, shield/hull, hit selection, destruction, reward, respawn, purchases |
| simulation.js | Zero-import WASM ABI, three persistent memory buffers, refreshed typed views |
| renderer.js | Three.js WebGL2 scene, original code-defined ship, asteroid instances, planet/atmosphere shaders, station, bounded particles |
| input.js | Keyboard, drag, touch pointer lifecycle and gamepad sampling |
| config.js | Seeded field layout, upgrade balance and number formatting |
| persistence.js | Versioned local save validation and migration boundary |
| game.js | Fixed 60 Hz simulation accumulator, smooth chase camera, HUD, services, pause/recovery |

One loaded Haven sector contains 700 asteroids; simulation is bounded to this sector. Rendering uses one asteroid InstancedMesh with a shared displaced surface and per-instance color/rotation. The explosion pool contains 180 particles. There are no independent asteroid physics bodies. Pulse weapons use one reused line and ray/sphere hit selection inside Blood. The broad-phase scan is linear over 700 rocks; introduce a spatial grid before increasing entity counts or adding sectors.

State ABI v1: xyz, velocity xyz, fuel, hull, shield, coins, engine/tank/laser levels, mined count. Each asteroid record: xyz, radius, health, reward, respawn timer, max health. Three persistent arrays cross the ABI; no entity serialization per frame. JS creates seeded sector content and forwards configurable upgrade prices; these are local values and unsuitable for trusted server transactions.

## Blood research and decision

Official sources: [Blood](https://github.com/anomalyco/blood), [WASM/FFI guide](https://github.com/anomalyco/blood/blob/v0.0.29/docs/guide/ffi.md), [targets](https://github.com/anomalyco/blood/blob/v0.0.29/docs/targets.md), [blood-web](https://github.com/anomalyco/blood-web). Read the official Blood skill before writing the module, inspected package search and std signatures, and validated actual compilation and browser instantiation.

Blood is early pre-alpha, with no pre-1.0 compatibility promise. blood-web currently advertises v4 / Blood 0.0.28, experimental view/island and WebGL2 command adapters. It is not used as the scene renderer: the existing site is static HTML, and a standalone hot-path WASM ABI avoids adopting an experimental view framework for the 3D scene. Blood remains the simulation implementation, not a symbolic dependency. WebGPU is deferred; WebGL2 provides the current baseline. Native Blood server networking has not been validated.

## Graphics status

Implemented: swept extruded ship hull, canopy, panel fins, engine rings, weapon barrels, metallic materials and multiple light directions; irregular vertex-displaced asteroid surfaces; GPU instancing; procedural planet terrain/cloud colors; an inexpensive atmospheric rim approximation; procedural star/nebula background; additive exhaust/laser/sparks; filmic tone mapping; antialiasing; smooth third-person camera with speed-sensitive field of view. Low/medium/high currently control render pixel ratio, not a full effects preset. No runtime art downloads.

Roadmap, **not implemented**: anisotropic environment reflections, true atmospheric/subsurface scattering, HDRI skybox, volumetric shafts, HDR postprocess bloom, Voronoi fracture, per-object motion blur, geometry LOD, adaptive quality, GPU particle simulation, shadows, moving cloud layer, audio/music, additional ships/sectors and inventory pickups. Particle bursts approximate destruction; geometry is hidden until respawn rather than physically fractured. The original procedural art is an early prototype requiring further production art review.

## Validation evidence

Windows local build: Blood 0.0.29 (#1d5852f2), LLVM 20.1.8. The Windows release ZIP SHA-256 was matched against the release checksum. `blood check`, `blood lint` (0 findings), and 2 Blood VM tests pass. Actual compiled WASM exports ig_step/ig_mine/ig_buy, allocator and memory with **zero host imports**. Seven Node tests run the actual WASM for mining/deduplication/respawn, flight/fuel/braking, collision damage, purchases, save corruption and deterministic content.

Chrome desktop browser test at 1440×900 mined 120 coins, bought engine level 1 for 80, observed thrust speed above zero, repaired/towed, and reloaded with 40 coins retained. Mobile viewport 390×844 had no horizontal overflow and its on-screen thrust button produced movement in the pointer test. Screenshots reviewed. Browser test mocks the existing CloudLab public API because network access is restricted; no game errors were recorded under that condition. Live account/backend interaction is not certified. Physical touch and gamepad hardware, Firefox and Safari still need validation. Software WebGL was used; no hardware/mobile FPS target is claimed. Debug overlay provides FPS, frame time, draw calls, triangle count, entity/pool counts and WASM memory. Full JS/GPU memory and network latency are not available.

All 65 existing backend tests pass, plus site, journal, project, Fresh Abyss, centered-label and security-history validators. Site gate comparison normalizes Windows line endings; the generated gate is unchanged. The existing backend dependency audit reports 2 moderate and 3 high findings; dependency upgrades are outside this prototype. Worker dry-run build and HTML validation pass.

## Next milestones

1. Production art pass, real-device performance capture, adaptive quality and frustum/LOD budgets; audio and accessibility/reduced-motion pass.
2. Spatial grid, explicit sector state/coordinates, floating origin and background streaming before extending travel. Current movement is bounded, not a continuous galaxy.
3. Server feasibility spike: authoritative 20–30 Hz instances, sequence-numbered input commands, snapshots, prediction/reconciliation and interpolation. Benchmark Blood networking first. Existing Cloudflare Worker auth can authenticate handoff tokens; it is not a continuously running game simulation server.
4. Keep coins/inventory on the server with validated mining and transactions; migrate only identity/settings from local data. Add reconnect, interest management, persistence and sector handoff only after an actual backend is available. Avoid trusting current browser balances. PostgreSQL/Supabase are possible persistence providers, not currently configured services.

## Provenance

Spaceship, field, planet/nebula shaders, station and cover.svg are original programmatic work in this change. No protected music, third-party models or textures are included. Renderer dependency: Three.js **0.180.0**, installed from npm and vendored from its distribution (`three.module.min.js`, `three.core.min.js`), MIT license in vendor/THREE-LICENSE.txt. Browser automation used Playwright 1.56.1 and the installed Chrome. Blood is MIT; compiler executables are development tools and are not shipped with the website.

