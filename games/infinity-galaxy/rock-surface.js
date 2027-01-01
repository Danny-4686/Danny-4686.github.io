import * as T from "./vendor/three.module.min.js";
const indices = new WeakMap(),
  N = 12;
export function surfaceIndex(geometry) {
  if (!indices.has(geometry))
    indices.set(geometry, new RockSurfaceIndex(geometry));
  return indices.get(geometry);
}
// A bounded local-space triangle grid. Built at load time, not on a mining hit.
export class RockSurfaceIndex {
  constructor(geometry) {
    this.geometry = geometry;
    geometry.computeBoundingBox();
    this.box = geometry.boundingBox.clone();
    this.min = this.box.min.clone();
    this.step = this.box.getSize(new T.Vector3()).multiplyScalar(1 / N);
    this.cells = new Map();
    this.visited = new Set();
    this.triangle = new T.Triangle();
    this.hit = new T.Vector3();
    this.closestPoint = new T.Vector3();
    this.bary = new T.Vector3();
    this.outPoint = new T.Vector3();
    this.outNormal = new T.Vector3();
    this.ray = new T.Ray();
    const idx = geometry.index.array,
      t = this.triangle,
      coordinate = (value, min, step) =>
        Math.max(0, Math.min(N - 1, Math.floor((value - min) / step)));
    for (let i = 0; i < idx.length; i += 3) {
      this.read(i);
      const x0 = coordinate(
          Math.min(t.a.x, t.b.x, t.c.x),
          this.min.x,
          this.step.x,
        ),
        x1 = coordinate(Math.max(t.a.x, t.b.x, t.c.x), this.min.x, this.step.x),
        y0 = coordinate(Math.min(t.a.y, t.b.y, t.c.y), this.min.y, this.step.y),
        y1 = coordinate(Math.max(t.a.y, t.b.y, t.c.y), this.min.y, this.step.y),
        z0 = coordinate(Math.min(t.a.z, t.b.z, t.c.z), this.min.z, this.step.z),
        z1 = coordinate(Math.max(t.a.z, t.b.z, t.c.z), this.min.z, this.step.z);
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++)
          for (let z = z0; z <= z1; z++) {
            const key = x + N * (y + N * z);
            if (!this.cells.has(key)) this.cells.set(key, []);
            this.cells.get(key).push(i);
          }
    }
  }

  cell(point) {
    return [0, 1, 2].map((a) =>
      Math.max(
        0,
        Math.min(
          N - 1,
          Math.floor(
            (point.getComponent(a) - this.min.getComponent(a)) /
              this.step.getComponent(a),
          ),
        ),
      ),
    );
  }
  read(index) {
    const p = this.geometry.attributes.position,
      idx = this.geometry.index.array,
      t = this.triangle;
    t.a.fromBufferAttribute(p, idx[index]);
    t.b.fromBufferAttribute(p, idx[index + 1]);
    t.c.fromBufferAttribute(p, idx[index + 2]);
    return t;
  }
  normal(index, point, target) {
    const g = this.geometry,
      t = this.read(index),
      b = t.getBarycoord(point, this.bary),
      n = g.attributes.normal,
      idx = g.index.array;
    target.set(0, 0, 0);
    for (let i = 0; i < 3; i++) {
      const j = idx[index + i],
        weight = b?.getComponent(i) || 0;
      target.x += n.getX(j) * weight;
      target.y += n.getY(j) * weight;
      target.z += n.getZ(j) * weight;
    }
    if (target.lengthSq() < 0.1) t.getNormal(target);
    if (target.lengthSq() < 0.1) target.fromBufferAttribute(n, idx[index]);
    return target.normalize();
  }
  intersect(origin, direction) {
    let entry = 0,
      exit = Infinity;
    for (let a = 0; a < 3; a++) {
      const o = origin.getComponent(a),
        d = direction.getComponent(a),
        lo = this.box.min.getComponent(a),
        hi = this.box.max.getComponent(a);
      if (Math.abs(d) < 1e-12) {
        if (o < lo || o > hi) return null;
        continue;
      }
      let t0 = (lo - o) / d,
        t1 = (hi - o) / d;
      if (t0 > t1) [t0, t1] = [t1, t0];
      entry = Math.max(entry, t0);
      exit = Math.min(exit, t1);
    }
    if (exit < entry) return null;
    this.ray.set(origin, direction);
    this.visited.clear();
    const point = origin.clone().addScaledVector(direction, entry + 1e-7),
      cell = this.cell(point),
      next = [],
      delta = [],
      step = [];
    for (let a = 0; a < 3; a++) {
      const d = direction.getComponent(a);
      step[a] = d >= 0 ? 1 : -1;
      next[a] =
        Math.abs(d) < 1e-12
          ? Infinity
          : (this.min.getComponent(a) +
              (cell[a] + (d > 0 ? 1 : 0)) * this.step.getComponent(a) -
              origin.getComponent(a)) /
            d;
      delta[a] =
        Math.abs(d) < 1e-12
          ? Infinity
          : this.step.getComponent(a) / Math.abs(d);
    }
    let nearest = Infinity,
      best = -1,
      travel = entry;
    for (let count = 0; count < N * 3 + 3 && travel <= exit + 1e-7; count++) {
      for (const i of this.cells.get(cell[0] + N * (cell[1] + N * cell[2])) ||
        []) {
        if (this.visited.has(i)) continue;
        this.visited.add(i);
        const t = this.read(i),
          hit = this.ray.intersectTriangle(t.a, t.b, t.c, false, this.hit);
        if (hit) {
          const distance = hit.distanceToSquared(origin);
          if (distance < nearest) {
            nearest = distance;
            best = i;
            this.outPoint.copy(hit);
          }
        }
      }
      const boundary = Math.min(...next);
      if (best >= 0 && Math.sqrt(nearest) <= boundary + 1e-7) break;
      const axis = next.indexOf(boundary);
      travel = boundary;
      cell[axis] += step[axis];
      if (cell[axis] < 0 || cell[axis] >= N) break;
      next[axis] += delta[axis];
    }
    if (best < 0) return null;
    return {
      point: this.outPoint.clone(),
      normal: this.normal(best, this.outPoint, this.outNormal).clone(),
      triangles: this.visited.size,
    };
  }
  closest(point) {
    const center = this.cell(point);
    this.visited.clear();
    let nearest = Infinity,
      best = -1;
    for (let ring = 0; ring < N; ring++) {
      const lo = center.map((c) => Math.max(0, c - ring)),
        hi = center.map((c) => Math.min(N - 1, c + ring));
      for (let x = lo[0]; x <= hi[0]; x++)
        for (let y = lo[1]; y <= hi[1]; y++)
          for (let z = lo[2]; z <= hi[2]; z++) {
            if (
              ring > 0 &&
              Math.max(
                Math.abs(x - center[0]),
                Math.abs(y - center[1]),
                Math.abs(z - center[2]),
              ) !== ring
            )
              continue;
            for (const i of this.cells.get(x + N * (y + N * z)) || []) {
              if (this.visited.has(i)) continue;
              this.visited.add(i);
              this.read(i).closestPointToPoint(point, this.closestPoint);
              const distance = point.distanceToSquared(this.closestPoint);
              if (distance < nearest) {
                nearest = distance;
                best = i;
                this.outPoint.copy(this.closestPoint);
              }
            }
          }
      let unvisited = Infinity;
      for (let a = 0; a < 3; a++) {
        if (lo[a] > 0)
          unvisited = Math.min(
            unvisited,
            Math.max(
              0,
              point.getComponent(a) -
                (this.min.getComponent(a) + lo[a] * this.step.getComponent(a)),
            ) ** 2,
          );
        if (hi[a] < N - 1)
          unvisited = Math.min(
            unvisited,
            Math.max(
              0,
              this.min.getComponent(a) +
                (hi[a] + 1) * this.step.getComponent(a) -
                point.getComponent(a),
            ) ** 2,
          );
      }
      if (best >= 0 && nearest <= unvisited) break;
    }
    return {
      point: this.outPoint.clone(),
      normal: this.normal(best, this.outPoint, this.outNormal).clone(),
      triangles: this.visited.size,
    };
  }
}
