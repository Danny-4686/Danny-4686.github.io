import * as T from "./vendor/three.module.min.js";
const CELL = 180;
export class AsteroidBelt {
  constructor(scene, library, rocks) {
    this.scene = scene;
    this.instances = new Map();
    this.ray = new T.Raycaster();
    this.probe = new T.Mesh();
    this.matrix = new T.Matrix4();
    this.cells = new Map();
    this.dummy = new T.Object3D();
    this.color = new T.Color();
    this.groups = [];
    this.visible = 0;
    this.near = 0;
    this.geometryLod = library.rocks.map((f) => [
      f.geometries[0],
      f.geometries[Math.min(2, f.geometries.length - 1)],
      f.geometries.at(-1),
    ]);
    for (let family = 0; family < 3; family++)
      for (let composition = 0; composition < 3; composition++)
        for (let lod = 0; lod < 3; lod++) {
          const base = library.rocks[family].material;
          const material =
            composition === 2
              ? new T.MeshPhysicalMaterial({
                  map: base.map,
                  normalMap: base.normalMap,
                  aoMap: base.aoMap,
                  roughnessMap: base.roughnessMap,
                  color: 0xa9b4ba,
                  roughness: 0.3,
                  metalness: 0,
                  clearcoat: 0.7,
                  ior: 1.31,
                })
              : base.clone();
          if (composition === 1) {
            material.metalness = 0.28;
            material.roughness = 0.65;
          }
          const mesh = new T.InstancedMesh(
            this.geometryLod[family][lod],
            material,
            700,
          );
          mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
          mesh.count = 0;
          mesh.frustumCulled = false;
          scene.add(mesh);
          this.groups.push({ family, lod, mesh, count: 0 });
        }
    for (let i = 0; i < rocks.length / 8; i++) {
      const b = i * 8,
        key = this.key(rocks[b], rocks[b + 1], rocks[b + 2]);
      if (!this.cells.has(key)) this.cells.set(key, []);
      this.cells.get(key).push(i);
    }
    this.last = -1;
  }
  key(x, y, z) {
    return `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`;
  }
  update(rocks, position, time, quality = "medium", density = 1) {
    if (time - this.last < 1 / 20 && time !== 0) return;
    this.last = time;
    for (const g of this.groups) g.count = 0;
    this.instances.clear();
    const range = quality === "low" ? 650 : quality === "ultra" ? 1900 : 1200,
      maxRange2 = range * range;
    const x = Math.floor(position.x / CELL),
      y = Math.floor(position.y / CELL),
      z = Math.floor(position.z / CELL),
      n = Math.ceil(range / CELL);
    let near = 0;
    for (let cx = x - n; cx <= x + n; cx++)
      for (let cy = y - n; cy <= y + n; cy++)
        for (let cz = z - n; cz <= z + n; cz++) {
          const ids = this.cells.get(`${cx},${cy},${cz}`);
          if (!ids) continue;
          for (const i of ids) {
            const b = i * 8;
            if (rocks[b + 4] <= 0) continue;
            const dist2 =
              (rocks[b] - position.x) ** 2 +
              (rocks[b + 1] - position.y) ** 2 +
              (rocks[b + 2] - position.z) ** 2;
            if (dist2 > maxRange2 || (dist2 > 90000 && i % 10 > density * 10))
              continue;
            const lod = dist2 < 180 ** 2 ? 0 : dist2 < 440 ** 2 ? 1 : 2;
            if (lod === 0) near++;
            const composition = i % 9 === 0 ? 2 : i % 5 === 0 ? 1 : 0;
            const g = this.groups[(i % 3) * 9 + composition * 3 + lod],
              d = this.dummy;
            d.position.set(rocks[b], rocks[b + 1], rocks[b + 2]);
            d.rotation.set(i * 0.37 + time * 0.006, i * 0.81, i * 0.29);
            d.scale.setScalar(rocks[b + 3]);
            d.updateMatrix();
            g.mesh.setMatrixAt(g.count, d.matrix);
            this.instances.set(i, { group: g, slot: g.count });
            // Natural regolith/mineral tints, never glowing cyan rocks.
            this.color.setHex(
              i % 9 === 0 ? 0x858b91 : i % 5 === 0 ? 0x918779 : 0x989795,
            );
            g.mesh.setColorAt(g.count, this.color);
            g.count++;
          }
        }
    this.visible = 0;
    this.near = near;
    for (const g of this.groups) {
      g.mesh.count = g.count;
      this.visible += g.count;
      g.mesh.instanceMatrix.needsUpdate = true;
      if (g.mesh.instanceColor) g.mesh.instanceColor.needsUpdate = true;
    }
  }
  contact(index, origin, direction) {
    const item = this.instances.get(index);
    if (!item) return null;
    item.group.mesh.getMatrixAt(item.slot, this.matrix);
    this.probe.geometry = item.group.mesh.geometry;
    this.probe.material = item.group.mesh.material;
    this.probe.matrixAutoUpdate = false;
    this.probe.matrixWorld.copy(this.matrix);
    this.ray.set(origin, direction);
    const hits = this.ray.intersectObject(this.probe, false);
    return hits[0]?.point || null;
  }
}
