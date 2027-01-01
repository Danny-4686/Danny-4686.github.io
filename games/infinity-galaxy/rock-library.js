import * as T from "./vendor/three.module.min.js";
import { surfaceIndex } from "./rock-surface.js";
export const ROCK_IDS = ["boulder_01", "rock_07", "namaqualand_boulder_03"];
export const rockComposition = (index) =>
  index % 19 === 11 ? 2 : index % 7 === 5 ? 1 : 0;
export const rockFamily = (index) => index % 3;
export function decodeRockGeometry(buffer, entry) {
  const geometry = new T.BufferGeometry();
  const types = {
    i16: Int16Array,
    u16: Uint16Array,
    u32: Uint32Array,
    f32: Float32Array,
  };
  for (const [name, size] of [
    ["position", 3],
    ["normal", 3],
    ["tangent", 4],
    ["uv", 2],
    ["index", 1],
  ]) {
    const a = entry[name],
      Type = types[a.type];
    if (
      !Type ||
      a.offset < 0 ||
      a.offset + a.length * Type.BYTES_PER_ELEMENT > buffer.byteLength
    )
      throw Error("Rock buffer outside bounds");
    const attribute = new T.BufferAttribute(
      new Type(buffer, a.offset, a.length),
      size,
      a.normalized,
    );
    if (name === "index") geometry.setIndex(attribute);
    else geometry.setAttribute(name, attribute);
  }
  for (const group of entry.groups || [])
    geometry.addGroup(group.start, group.count, group.materialIndex);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
export function rockMaterial(base, composition = 0) {
  const material = base.clone();
  material.color.setHex(composition === 2 ? 0xcbd3d4 : 0xffffff);
  material.roughness =
    composition === 2 ? 0.76 : composition === 1 ? 0.86 : 0.98;
  material.metalness = composition === 1 ? 0.14 : 0;
  material.metalnessMap = null;
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      "#include <map_fragment>\n diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.2126,.7152,.0722))),diffuseColor.rgb,.42);",
    );
  };
  material.customProgramCacheKey = () => "regolith-palette-1";
  return material;
}
export async function loadRocks(tier, anisotropy) {
  const textureLoader = new T.TextureLoader();
  return Promise.all(
    ROCK_IDS.map(async (id) => {
      const root = "./assets/rocks/" + id + "/",
        [metadata, buffer, ...textures] = await Promise.all([
          fetch(root + "geometry.json").then((r) => {
            if (!r.ok) throw Error("Missing rock metadata");
            return r.json();
          }),
          fetch(root + "geometry.bin.gz").then((r) => {
            if (!r.ok) throw Error("Missing rock geometry");
            return r.arrayBuffer().then(async (b) => {
              const bytes = new Uint8Array(b);
              if (bytes[0] !== 31 || bytes[1] !== 139) return b;
              if (!globalThis.DecompressionStream)
                throw Error("This browser needs gzip stream support");
              return new Response(
                new Blob([b])
                  .stream()
                  .pipeThrough(new DecompressionStream("gzip")),
              ).arrayBuffer();
            });
          }),
          ...["diff", "nor_gl", "arm"].map((kind) =>
            textureLoader.loadAsync(
              `${root}textures/${id}_${kind}_${tier}.jpg`,
            ),
          ),
        ]);
      if (
        metadata.schema !== 2 ||
        metadata.levels.length !== 4 ||
        metadata.fragments.length !== 8
      )
        throw Error("Unsupported rock package");
      for (const texture of textures) {
        texture.flipY = false;
        texture.anisotropy = Math.min(8, anisotropy);
      }
      textures[0].colorSpace = T.SRGBColorSpace;
      const base = new T.MeshStandardMaterial({
        map: textures[0],
        normalMap: textures[1],
        aoMap: textures[2],
        roughnessMap: textures[2],
        roughness: 0.98,
        metalness: 0,
        side: T.DoubleSide,
      });
      const geometries = metadata.levels.map((g) =>
        decodeRockGeometry(buffer, g),
      );
      for (const geometry of geometries) surfaceIndex(geometry);
      return {
        id,
        geometries,
        far: geometries[3],
        fragments: metadata.fragments.map((g) => ({
          geometry: decodeRockGeometry(buffer, g),
          origin: new T.Vector3(...g.origin),
        })),
        material: rockMaterial(base),
        metadata,
      };
    }),
  );
}
