import * as T from "../vendor/three.module.min.js";

export function normalizeRock(geometry) {
  geometry.computeBoundingBox();
  const center = geometry.boundingBox.getCenter(new T.Vector3());
  geometry.translate(-center.x, -center.y, -center.z);
  const p = geometry.attributes.position;
  let radius = 0;
  for (let i = 0; i < p.count; i++)
    radius = Math.max(radius, Math.hypot(p.getX(i), p.getY(i), p.getZ(i)));
  geometry.scale(1 / radius, 1 / radius, 1 / radius);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return { center: center.toArray(), scale: 1 / radius };
}

// Vertex clustering moves welded positions together while retaining each
// original corner's UV and normal, including atlas seams. No texture repaint.
export function clusterRock(source, grid) {
  const box =
      source.boundingBox ||
      new T.Box3().setFromBufferAttribute(source.attributes.position),
    size = box.getSize(new T.Vector3()),
    step = Math.max(...size.toArray()) / grid;
  const p = source.attributes.position,
    n = source.attributes.normal,
    uv = source.attributes.uv,
    clusters = new Map(),
    ids = [];
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)]
      .map((v, a) => Math.floor((v - box.min.getComponent(a)) / step))
      .join(",");
    let cell = clusters.get(key);
    if (!cell) {
      cell = { id: clusters.size, sum: new T.Vector3(), count: 0 };
      clusters.set(key, cell);
    }
    cell.sum.add(new T.Vector3().fromBufferAttribute(p, i));
    cell.count++;
    ids[i] = cell;
  }
  for (const cell of clusters.values()) cell.sum.multiplyScalar(1 / cell.count);
  const positions = [],
    normals = [],
    uvs = [],
    indices = [],
    vertices = new Map(),
    idx = source.index?.array || Array.from({ length: p.count }, (_, i) => i);
  const vertex = (old) => {
    if (vertices.has(old)) return vertices.get(old);
    const next = positions.length / 3;
    positions.push(...ids[old].sum.toArray());
    normals.push(n.getX(old), n.getY(old), n.getZ(old));
    uvs.push(uv.getX(old), uv.getY(old));
    vertices.set(old, next);
    return next;
  };
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  for (let i = 0; i < idx.length; i += 3) {
    const [x, y, z] = [idx[i], idx[i + 1], idx[i + 2]];
    if (ids[x] === ids[y] || ids[y] === ids[z] || ids[x] === ids[z]) continue;
    a.copy(ids[y].sum).sub(ids[x].sum);
    b.copy(ids[z].sum).sub(ids[x].sum);
    c.crossVectors(a, b);
    if (c.lengthSq() < 1e-14) continue;
    indices.push(vertex(x), vertex(y), vertex(z));
  }
  const oldForNew = [];
  for (const [old, next] of vertices) oldForNew[next] = old;
  const smooth = new Map();
  for (const cell of clusters.values()) smooth.set(cell.id, new T.Vector3());
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3,
      b = indices[i + 1] * 3,
      c = indices[i + 2] * 3;
    const edge1 = new T.Vector3(
        positions[b] - positions[a],
        positions[b + 1] - positions[a + 1],
        positions[b + 2] - positions[a + 2],
      ),
      edge2 = new T.Vector3(
        positions[c] - positions[a],
        positions[c + 1] - positions[a + 1],
        positions[c + 2] - positions[a + 2],
      );
    const face = edge1.cross(edge2);
    for (const index of [indices[i], indices[i + 1], indices[i + 2]]) {
      const old = oldForNew[index];
      if (old !== undefined) smooth.get(ids[old].id).add(face);
    }
  }
  for (const [old, next] of vertices) {
    const normal = smooth.get(ids[old].id).normalize();
    normals[next * 3] = normal.x;
    normals[next * 3 + 1] = normal.y;
    normals[next * 3 + 2] = normal.z;
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
export function rockLod(source, budget) {
  if (source.index.count / 3 <= budget) return source.clone();
  let best = null,
    lo = 2,
    hi = 128;
  while (lo <= hi) {
    const grid = (lo + hi) >> 1,
      g = clusterRock(source, grid);
    if (g.index.count / 3 <= budget) {
      best?.dispose();
      best = g;
      lo = grid + 1;
    } else {
      g.dispose();
      hi = grid - 1;
    }
  }
  if (!best) throw Error("Rock budget cannot be met");
  return best;
}

const interpolate = (a, b, t) => ({
  p: a.p.clone().lerp(b.p, t),
  n: a.n.clone().lerp(b.n, t).normalize(),
  uv: a.uv.clone().lerp(b.uv, t),
});
function clipPolygon(vertices, plane, positive) {
  const out = [];
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i],
      b = vertices[(i + 1) % vertices.length],
      da = plane.distanceToPoint(a.p) * (positive ? 1 : -1),
      db = plane.distanceToPoint(b.p) * (positive ? 1 : -1);
    if (da >= -1e-8) out.push(a);
    if ((da > 1e-8 && db < -1e-8) || (da < -1e-8 && db > 1e-8))
      out.push(interpolate(a, b, da / (da - db)));
  }
  return out;
}
function triangulate(poly, material) {
  const result = [];
  for (let i = 1; i + 1 < poly.length; i++)
    result.push({ v: [poly[0], poly[i], poly[i + 1]], material });
  return result;
}
function convexCap(points, plane, positive) {
  const n = plane.normal.clone(),
    u = new T.Vector3(
      Math.abs(n.y) < 0.9 ? 0 : 1,
      Math.abs(n.y) < 0.9 ? 1 : 0,
      0,
    )
      .cross(n)
      .normalize(),
    v = n.clone().cross(u),
    unique = new Map();
  for (const p of points) {
    const x = p.dot(u),
      y = p.dot(v),
      key = Math.round(x * 1e6) + "," + Math.round(y * 1e6);
    unique.set(key, { x, y, p });
  }
  const sorted = [...unique.values()].sort((a, b) => a.x - b.x || a.y - b.y);
  if (sorted.length < 3) return [];
  const cross = (a, b, c) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const half = (arr) => {
    const result = [];
    for (const p of arr) {
      while (
        result.length > 1 &&
        cross(result.at(-2), result.at(-1), p) <= 1e-10
      )
        result.pop();
      result.push(p);
    }
    return result;
  };
  const hull = half(sorted)
    .slice(0, -1)
    .concat(half([...sorted].reverse()).slice(0, -1));
  if (positive) hull.reverse();
  const outward = n.multiplyScalar(positive ? -1 : 1);
  const polygon = hull.map((p) => ({
    p: p.p,
    n: outward,
    uv: new T.Vector2(p.x, p.y),
  }));
  const center = { p: new T.Vector3(), n: outward, uv: new T.Vector2() };
  for (const v of polygon) {
    center.p.add(v.p);
    center.uv.add(v.uv);
  }
  center.p.multiplyScalar(1 / polygon.length);
  center.uv.multiplyScalar(1 / polygon.length);
  let triangles = [];
  for (let i = 0; i < polygon.length; i++)
    triangles.push({
      v: [center, polygon[i], polygon[(i + 1) % polygon.length]],
      material: 1,
    });
  return triangles;
}
export function fractureRock(source) {
  const p = source.attributes.position,
    n = source.attributes.normal,
    uv = source.attributes.uv,
    idx = source.index.array;
  let pieces = [[]];
  for (let i = 0; i < idx.length; i += 3)
    pieces[0].push({
      material: 0,
      v: [0, 1, 2].map((k) => {
        const j = idx[i + k];
        return {
          p: new T.Vector3().fromBufferAttribute(p, j),
          n: new T.Vector3().fromBufferAttribute(n, j),
          uv: new T.Vector2().fromBufferAttribute(uv, j),
        };
      }),
    });
  const planes = [
    new T.Plane(new T.Vector3(1, 0.17, 0.11).normalize(), 0.02),
    new T.Plane(new T.Vector3(-0.13, 1, 0.19).normalize(), -0.03),
    new T.Plane(new T.Vector3(0.1, -0.16, 1).normalize(), 0.01),
  ];
  for (const plane of planes) {
    const next = [];
    for (const piece of pieces) {
      const a = [],
        b = [],
        cuts = [];
      for (const triangle of piece) {
        const positive = clipPolygon(triangle.v, plane, true),
          negative = clipPolygon(triangle.v, plane, false);
        a.push(...triangulate(positive, triangle.material));
        b.push(...triangulate(negative, triangle.material));
        for (let i = 0; i < 3; i++) {
          const x = triangle.v[i],
            y = triangle.v[(i + 1) % 3],
            dx = plane.distanceToPoint(x.p),
            dy = plane.distanceToPoint(y.p);
          if (dx * dy < 0) cuts.push(x.p.clone().lerp(y.p, dx / (dx - dy)));
        }
      }
      if (a.length && b.length) {
        a.push(...convexCap(cuts, plane, true));
        b.push(...convexCap(cuts, plane, false));
      }
      if (a.length) next.push(a);
      if (b.length) next.push(b);
    }
    pieces = next;
  }
  return pieces.map((triangles) => {
    triangles.sort((a, b) => a.material - b.material);
    const positions = [],
      normals = [],
      uvs = [],
      indices = [],
      vertices = new Map(),
      smooth = new Map();
    const capKey = (v) => {
      const normal = v.n.toArray(),
        axis = normal.map(Math.abs).indexOf(Math.max(...normal.map(Math.abs)));
      return (
        v.p
          .toArray()
          .map((n) => Math.round(n * 1e6))
          .join(",") +
        ":" +
        axis +
        ":" +
        Math.sign(normal[axis])
      );
    };
    for (const triangle of triangles)
      if (triangle.material === 1) {
        const area = new T.Triangle(...triangle.v.map((v) => v.p)).getArea();
        for (const v of triangle.v) {
          const key = capKey(v);
          if (!smooth.has(key)) smooth.set(key, new T.Vector3());
          smooth.get(key).addScaledVector(v.n, area);
        }
      }
    let surfaceCount = 0;
    for (const t of triangles) {
      if (t.material === 0) surfaceCount += 3;
      for (const v of t.v) {
        const normal =
          t.material === 1 ? smooth.get(capKey(v)).clone().normalize() : v.n;
        const key =
          t.material +
          ":" +
          [...v.p.toArray(), ...normal.toArray(), ...v.uv.toArray()]
            .map((n) => Math.round(n * 1e6))
            .join(",");
        let index = vertices.get(key);
        if (index === undefined) {
          index = positions.length / 3;
          vertices.set(key, index);
          positions.push(...v.p.toArray());
          normals.push(...normal.toArray());
          uvs.push(...v.uv.toArray());
        }
        indices.push(index);
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(positions, 3),
    );
    geometry.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
    geometry.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.addGroup(0, surfaceCount, 0);
    geometry.addGroup(surfaceCount, indices.length - surfaceCount, 1);
    geometry.computeBoundingBox();
    const origin = geometry.boundingBox.getCenter(new T.Vector3());
    geometry.translate(-origin.x, -origin.y, -origin.z);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return {
      geometry,
      origin: origin.toArray(),
      surfaceTriangles: surfaceCount / 3,
    };
  });
}
