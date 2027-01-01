# Visual overhaul audit

The previous ship is a shallow extruded outline with exposed cylinders/boxes and a tiled checker-panel recipe. Its silhouette and uniform material scale do not hold up in close views. Replace the complete visible hull with a licensed GLB, retain only gameplay attachment points and carefully sized exhaust effects.

All 700 asteroids currently share one sine-distorted sphere. Color swapping does not create geological variety. Replace with three scanned lunar-rock families, physically scaled scanned PBR maps, instanced distance buckets and simplified geometry for distant bodies. Shared server collision spheres remain deliberately conservative.

The current purple procedural sky is too bright and visually competes with the foreground. The planet is a repetitive noise threshold with clouds baked into the same shader, and its lighting differs from the ship's sun. Rebuild the palette around charcoal regolith, cool grey painted metal and warm sunlight. Lower bloom; retain HDR headroom only for actual emitters. Use a separate atmospheric rim/cloud contribution with the same sun direction.

The opening heading, mission badge and persistent labels compete with the ship. Replace them with compact instrumentation, retain accessible controls and services. Correct weapon visuals to originate at actual mounts and strike a computed surface point; do not draw every beam from the ship center.

The reference video was subsequently provided and inspected at 09–26 s. Mechanical detailing (09–11 s), dense mixed stone/ice depth layers and a large planetary limb (13–17 s), bright controlled exhaust (19–21 s), chunky destruction (23 s), and lateral motion (25 s) informed the pass. Final captures still do not establish equivalent fidelity or hardware performance. game-dev/Blender are unavailable, so no canonical package, Blender validation or hand-authored production-model claim is made. Directly sourced assets require recorded CC0 provenance, byte/mesh/material inspection, and real browser verification before acceptance.

Preserve Blood simulation, local saves and website navigation. The newest brief explicitly prioritizes this visual benchmark before expanding gameplay. Multiplayer and account cloud progression remain in the ongoing scope; do not present simulated ships as real peers or upload local balances as trusted online currency.
