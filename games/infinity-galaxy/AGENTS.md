# Infinity Galaxy

Flagship CloudLab Arcade space game; currently a local solo Phase 1 prototype. Preserve other games and existing auth, site gate, loader, admin and deployment. Never describe local saves as trusted online progression. Never merge or deploy without explicit authorization.

Blood 0.0.29 owns simulation through `simulation/lib.blood`: fixed-step flight, fuel, shield/hull collisions, mining ray hits, asteroid lifecycle, rewards and purchase mutations. JS owns browser IO, rendering, presentation and configurable content. Keep this boundary explicit; do not add a duplicate JS simulation fallback. Refresh WASM typed-array views after any memory growth. ABI state is 14 f64; asteroid records are 8 f64. Changes require tests and an ABI/save version decision.

Run `node games/infinity-galaxy/build.mjs` with pinned Blood and LLVM available, then `node --test games/infinity-galaxy/tests/*.test.mjs`. Run all site validators, backend tests, HTML validation, and a real browser pass before requesting publication. Commit the rebuilt `simulation.wasm`: Pages serves tracked files without a game build step. The dedicated PR workflow checks compilation but does not deploy.

See README.md for completed systems, limitations, measured evidence and next milestones. Prioritize playability, visual quality, mobile interaction, bounded entity counts and measured frame times. No fake multiplayer. Future server owns rewards/inventory; current local state must never be imported as competitive credit. Do not add music without checking music-generation instructions and provenance.
