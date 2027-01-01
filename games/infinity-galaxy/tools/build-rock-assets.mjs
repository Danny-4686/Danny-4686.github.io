// Rebuild from the original licensed Poly Haven glTF/bin files kept in a separate source directory.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { gzipSync } from "node:zlib";
import * as T from "../vendor/three.module.min.js";
import { normalizeRock, rockLod, fractureRock } from "./rock-mesh-tools.mjs";
const input = process.argv[2];
if (!input) throw Error("Usage: node build-rock-assets.mjs <source-directory>");
const output = new URL("../assets/rocks/", import.meta.url);
for (const id of ["boulder_01", "rock_07", "namaqualand_boulder_03"]) {
  const source = path.resolve(input, id),
    json = JSON.parse(fs.readFileSync(path.join(source, id + "_1k.gltf"))),
    bytes = fs.readFileSync(path.join(source, id + ".bin")),
    primitive = json.meshes[0].primitives[0];
  const types = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array };
  const attribute = (i) => {
    const a = json.accessors[i],
      v = json.bufferViews[a.bufferView],
      size = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type],
      Type = types[a.componentType],
      offset = (v.byteOffset || 0) + (a.byteOffset || 0);
    if (v.byteStride) throw Error("Interleaved source");
    return new T.BufferAttribute(
      new Type(
        bytes.buffer.slice(
          bytes.byteOffset + offset,
          bytes.byteOffset + offset + a.count * size * Type.BYTES_PER_ELEMENT,
        ),
      ),
      size,
    );
  };
  const geometry = new T.BufferGeometry();
  for (const [from, to] of [
    ["POSITION", "position"],
    ["NORMAL", "normal"],
    ["TEXCOORD_0", "uv"],
  ])
    geometry.setAttribute(to, attribute(primitive.attributes[from]));
  geometry.setIndex(attribute(primitive.indices));
  const normalization = normalizeRock(geometry),
    levels = [
      geometry.clone(),
      ...[22000, 3500, 180].map((budget) => rockLod(geometry, budget)),
    ],
    pieces = fractureRock(levels[1]);
  if (pieces.length !== 8) throw Error("Expected eight rock fragments");
  const buffers = [];
  let offset = 0;
  const encode = (g) => {
    const normal = g.attributes.normal,
      position = g.attributes.position;
    for (let i = 0; i < normal.count; i++) {
      const n = new T.Vector3().fromBufferAttribute(normal, i);
      if (!Number.isFinite(n.lengthSq()) || n.lengthSq() < 0.1)
        n.fromBufferAttribute(position, i).normalize();
      if (n.lengthSq() < 0.1) n.set(0, 1, 0);
      n.normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
    }
    g.computeTangents();
    const tangent = g.attributes.tangent;
    for (let i = 0; i < tangent.count; i++) {
      const n = new T.Vector3().fromBufferAttribute(normal, i),
        t = new T.Vector3(tangent.getX(i), tangent.getY(i), tangent.getZ(i));
      if (!Number.isFinite(t.lengthSq()) || t.lengthSq() < 0.1)
        t.set(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0)
          .cross(n)
          .normalize();
      tangent.setXYZW(i, t.x, t.y, t.z, tangent.getW(i) < 0 ? -1 : 1);
    }

    const entry = {
      vertices: g.attributes.position.count,
      indices: g.index.count,
      groups: g.groups,
    };
    for (const name of ["position", "normal", "tangent", "uv", "index"]) {
      let array,
        type,
        normalized = false;
      if (name === "index") {
        type = g.attributes.position.count < 65536 ? "u16" : "u32";
        array =
          type === "u16"
            ? Uint16Array.from(g.index.array)
            : Uint32Array.from(g.index.array);
      } else if (name === "uv") {
        type = "f32";
        array = Float32Array.from(g.attributes[name].array);
      } else {
        normalized = true;
        type = "i16";
        array = Int16Array.from(g.attributes[name].array, (v) =>
          Math.round(Math.max(-1, Math.min(1, v)) * 32767),
        );
      }
      const alignment = array.BYTES_PER_ELEMENT,
        padding = (alignment - (offset % alignment)) % alignment;
      if (padding) {
        buffers.push(Buffer.alloc(padding));
        offset += padding;
      }
      const buffer = Buffer.from(array.buffer);
      entry[name] = { offset, length: array.length, type, normalized };
      buffers.push(buffer);
      offset += buffer.length;
    }
    return entry;
  };
  const manifest = {
    schema: 2,
    id,
    license: "CC0-1.0",
    source: "https://polyhaven.com/a/" + id,
    sourceSha256: crypto.createHash("sha256").update(bytes).digest("hex"),
    normalization,
    derivation:
      "UV-preserving spatial clustering; three-plane cuts with convex interior caps. Cut-face approximation, not Voronoi fracture.",
    levels: levels.map(encode),
    fragments: pieces.map((p) => ({
      ...encode(p.geometry),
      origin: p.origin,
      surfaceTriangles: p.surfaceTriangles,
    })),
  };
  const dir = new URL(id + "/", output);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    new URL("geometry.bin.gz", dir),
    gzipSync(Buffer.concat(buffers), { level: 9 }),
  );
  fs.writeFileSync(
    new URL("geometry.json", dir),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  console.log(
    id,
    levels.map((g) => g.index.count / 3),
    pieces.map((p) => p.geometry.index.count / 3),
    "bytes",
    offset,
  );
}
