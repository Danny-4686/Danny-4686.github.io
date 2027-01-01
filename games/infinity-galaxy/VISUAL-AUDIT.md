# Visual overhaul audit

The previous ship is a shallow extruded outline with exposed cylinders/boxes and a tiled checker-panel recipe. Its silhouette and uniform material scale do not hold up in close views. Replace the complete visible hull with a licensed GLB, retain only gameplay attachment points and carefully sized exhaust effects.

All 700 asteroids currently share one sine-distorted sphere. Color swapping does not create geological variety. Replace with three scanned lunar-rock families, physically scaled scanned PBR maps, instanced distance buckets and simplified geometry for distant bodies. Shared server collision spheres remain deliberately conservative.

The current purple procedural sky is too bright and visually competes with the foreground. The planet is a repetitive noise threshold with clouds baked into the same shader, and its lighting differs from the ship's sun. Rebuild the palette around charcoal regolith, cool grey painted metal and warm sunlight. Lower bloom; retain HDR headroom only for actual emitters. Use a separate atmospheric rim/cloud contribution with the same sun direction.

The opening heading, mission badge and persistent labels compete with the ship. Replace them with compact instrumentation, retain accessible controls and services. Correct weapon visuals to originate at actual mounts and strike a computed surface point; do not draw every beam from the ship center.

The reference video was subsequently provided and inspected at 09–26 s. Mechanical detailing (09–11 s), dense mixed stone/ice depth layers and a large planetary limb (13–17 s), bright controlled exhaust (19–21 s), chunky destruction (23 s), and lateral motion (25 s) informed the pass. Final captures still do not establish equivalent fidelity or hardware performance. game-dev/Blender are unavailable, so no canonical package, Blender validation or hand-authored production-model claim is made. Directly sourced assets require recorded CC0 provenance, byte/mesh/material inspection, and real browser verification before acceptance.

Preserve Blood simulation, local saves and website navigation. The newest brief explicitly prioritizes this visual benchmark before expanding gameplay. Multiplayer and account cloud progression remain in the ongoing scope; do not present simulated ships as real peers or upload local balances as trusted online currency.


## v0.4 asteroid and mining follow-up

The first scan replacement still read as thin slabs, the first target was excessively shiny, and generic repeated fragments did not match the parent rock. Three fuller licensed scans now retain original close geometry, matte mapped materials and restrained composition variants. Four distance levels and hysteresis maintain detail near the camera without using hero geometry across the belt.

Mining now resolves visible surface contact, anchors temporary scorches to the rotating rock, and breaks the matching near mesh into eight capped pieces. Chips, soft dust, brief light, original layered stone impacts, restrained recoil and a compact integrity meter provide feedback. Cosmetic ore does not change payouts. Actual GPU captures exposed unstable tangent shading and cut-face artifacts during development; these must be reviewed alongside the finite-framebuffer regression before release. The ten-second RTX 3060 sample averages about 237 FPS but includes an isolated 75 ms interval; stable frame pacing across all devices is not established.


## v0.5 planet and lighting follow-up

The previous bright Earth-like globe, broad repetitive ring and arbitrary fill made the scene feel like a lit display model. Cloud cover was mixed directly into surface color; bloom also used a different color curve from direct rendering.

Haven now has a clear day/night shape, ocean glints, cloud-masked city lights, separate drifting cloud/atmosphere shells and a mapped airless moon. One world-space sun aligns all body shading, the visible disk and spacecraft shadows. The decorative ring is removed; the starfield and environment are restrained. Dark target visibility is maintained by converting the existing muzzle light into a forward work lamp, without adding a light or shadow pass. A shared ACES/sRGB output path removes the old quality-dependent color curve.

The actual GPU regression retains matching launch/close/Low shots, moon detail and solar alignment, finite framebuffer samples and an opaque HDR/direct RGB comparison. The matched RTX 3060 runs hold near 240 FPS, with GPU p95 bounded by the baseline in all three scenarios. These short samples do not establish universal performance or physically exact scattering. No ray-marched atmosphere, volumetric fog, additional full-screen lighting pass or higher-resolution Earth map was introduced.
