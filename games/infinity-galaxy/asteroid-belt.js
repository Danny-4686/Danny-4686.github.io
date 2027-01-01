import * as T from "./vendor/three.module.min.js";
import { rockMaterial, rockComposition, rockFamily } from "./rock-library.js";
import { surfaceIndex } from "./rock-surface.js";
const CELL = 180;
export class AsteroidBelt {
  constructor(scene, library, rocks) {
    this.scene = scene;
    this.library = library;
    this.rocks = rocks;
    this.time = 0;
    this.inverse = new T.Matrix4();
    this.normalMatrix = new T.Matrix3();
    this.instances = new Map();
    this.lods = new Int8Array(rocks.length / 8).fill(-1);
    this.matrix = new T.Matrix4();
    this.cells = new Map();
    this.dummy = new T.Object3D();
    this.color = new T.Color();
    this.groups = [];
    this.visible = 0;
    this.near = 0;
    this.geometryLod = library.rocks.map((f) => f.geometries);
    for (let family = 0; family < 3; family++)
      for (let composition = 0; composition < 3; composition++)
        for (let lod = 0; lod < 4; lod++) {
          const mesh = new T.InstancedMesh(
            this.geometryLod[family][lod],
            rockMaterial(library.rocks[family].material, composition),
            700,
          );
          mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
          mesh.count = 0;
          mesh.frustumCulled = false;
          scene.add(mesh);
          this.groups.push({ family, composition, lod, mesh, count: 0 });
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
    this.time = time;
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
            let lod =
              dist2 < 65 ** 2
                ? 0
                : dist2 < 180 ** 2
                  ? 1
                  : dist2 < 440 ** 2
                    ? 2
                    : 3;
            const previous = this.lods[i],
              distance = Math.sqrt(dist2),
              limits = [65, 180, 440];
            if (
              previous >= 0 &&
              lod > previous &&
              distance < limits[previous] * 1.12
            )
              lod = previous;
            if (
              previous >= 0 &&
              lod < previous &&
              distance > limits[lod] * 0.88
            )
              lod = previous;
            this.lods[i] = lod;
            if (lod < 2) near++;
            const composition = rockComposition(i);
            const g = this.groups[rockFamily(i) * 12 + composition * 4 + lod],
              d = this.dummy;
            d.position.set(rocks[b], rocks[b + 1], rocks[b + 2]);
            d.rotation.set(i * 0.37 + time * 0.006, i * 0.81, i * 0.29);
            d.scale.setScalar(rocks[b + 3]);
            d.updateMatrix();
            g.mesh.setMatrixAt(g.count, d.matrix);
            this.instances.set(i, { group: g, slot: g.count });
            // Natural regolith/mineral tints, never glowing cyan rocks.
            this.color.setHex(
              composition === 2
                ? 0xc3cbcf
                : composition === 1
                  ? 0xd2c7b5
                  : 0xd8d5cb,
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
  matrixFor(index, target = new T.Matrix4()) {
    const b = index * 8,
      d = this.dummy;
    d.position.set(this.rocks[b], this.rocks[b + 1], this.rocks[b + 2]);
    d.rotation.set(
      index * 0.37 + this.time * 0.006,
      index * 0.81,
      index * 0.29,
    );
    d.scale.setScalar(this.rocks[b + 3]);
    d.updateMatrix();
    return target.copy(d.matrix);
  }
  target(origin, direction, range = 260) {
    let best = -1,
      depth = range;
    for (let i = 0; i < this.rocks.length / 8; i++) {
      const b = i * 8;
      if (this.rocks[b + 4] <= 0) continue;
      const x = this.rocks[b] - origin.x,
        y = this.rocks[b + 1] - origin.y,
        z = this.rocks[b + 2] - origin.z,
        t = x * direction.x + y * direction.y + z * direction.z;
      if (t < 0 || t > depth) continue;
      if (x * x + y * y + z * z - t * t <= this.rocks[b + 3] ** 2) {
        best = i;
        depth = t;
      }
    }
    return best;
  }
  surface(index, origin, direction) {
    const matrix = this.matrixFor(index, this.matrix),
      item = this.instances.get(index),
      geometry =
        item?.group.mesh.geometry ||
        this.library.rocks[rockFamily(index)].geometries[1];
    const inv = this.inverse.copy(matrix).invert(),
      o = origin.clone().applyMatrix4(inv),
      d = direction.clone().transformDirection(inv),
      indexer = surfaceIndex(geometry);
    let hit = indexer.intersect(o, d);
    if (!hit) {
      const projection = -o.dot(d),
        miss = o.lengthSq() - projection * projection;
      const sample = o
        .clone()
        .addScaledVector(
          d,
          Math.max(0, projection - Math.sqrt(Math.max(0, 1 - miss))),
        );
      hit = indexer.closest(sample);
    }
    const point = hit.point.applyMatrix4(matrix),
      normal = hit.normal.applyNormalMatrix(
        this.normalMatrix.getNormalMatrix(matrix),
      );
    const inverse = this.inverse.copy(matrix).invert(),
      localPoint = point.clone().applyMatrix4(inverse),
      localNormal = normal.clone().transformDirection(inverse);
    return {
      index,
      family: rockFamily(index),
      composition: rockComposition(index),
      point,
      normal,
      localPoint,
      localNormal,
      matrix: matrix.clone(),
      radius: this.rocks[index * 8 + 3],
      center: new T.Vector3(
        this.rocks[index * 8],
        this.rocks[index * 8 + 1],
        this.rocks[index * 8 + 2],
      ),
    };
  }
  contact(index, origin, direction) {
    return this.surface(index, origin, direction).point;
  }
}
