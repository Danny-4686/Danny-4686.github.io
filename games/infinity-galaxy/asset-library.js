import * as T from "./vendor/three.module.min.js";
import { GLTFLoader } from "./vendor/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "./vendor/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "./vendor/addons/libs/meshopt_decoder.module.js";
import { createHaven } from "./planet.js";

export async function loadLibrary(renderer, progress = () => {}) {
  let tier = "1k";
  try {
    if (localStorage.getItem("ig:textures") === "2k") tier = "2k";
  } catch {}
  const ktx = new KTX2Loader()
    .setTranscoderPath("./vendor/addons/libs/basis/")
    .setWorkerLimit(2)
    .detectSupport(renderer);
  const loader = new GLTFLoader()
    .setKTX2Loader(ktx)
    .setMeshoptDecoder(MeshoptDecoder);
  progress("Loading spacecraft and scanned regolith…");
  const planetPromise = createHaven();
  const skyPromise = new T.TextureLoader().loadAsync(
    tier === "2k"
      ? "./assets/sky-milky-way-8k.jpg"
      : "./assets/sky-milky-way.jpg",
  );
  const [high, low, ...rocks] = await Promise.all([
    loader.loadAsync("./assets/scout-high.glb"),
    loader.loadAsync("./assets/scout-low.glb"),
    ...["moon_rock_01", "moon_rock_04", "moon_rock_06"].map((id) =>
      loader.loadAsync(`./assets/${id}/${id}_${tier}.gltf`),
    ),
  ]);
  const prepareShip = (scene) => {
    const bounds = new T.Box3().setFromObject(scene),
      size = bounds.getSize(new T.Vector3()),
      center = bounds.getCenter(new T.Vector3());
    const outer = new T.Group();
    scene.position.sub(center);
    outer.add(scene);
    outer.scale.setScalar(12 / Math.max(size.x, size.z));
    // Source faces +Z. Flight and weapon simulation use -Z.
    outer.rotation.y = Math.PI;
    scene.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = o.receiveShadow = true;
        const materials = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of materials) {
          if (m.emissiveIntensity)
            m.emissiveIntensity = Math.min(m.emissiveIntensity, 1.5);
          if (m.transmission) {
            m.transmission = 0;
            m.metalness = 0.28;
            m.roughness = 0.12;
          }
          for (const key of [
            "map",
            "normalMap",
            "roughnessMap",
            "metalnessMap",
            "aoMap",
          ])
            if (m[key])
              m[key].anisotropy = Math.min(
                8,
                renderer.capabilities.getMaxAnisotropy(),
              );
        }
      }
    });
    outer.updateMatrixWorld(true);
    outer.userData.thrusters = ["engine_RL", "engine_RR"].map((name) => {
      const box = new T.Box3().setFromObject(scene.getObjectByName(name));
      const point = box.getCenter(new T.Vector3());
      point.z = box.max.z;
      return point;
    });
    return outer;
  };
  const families = await Promise.all(
    rocks.map(async (g, index) => {
      const meshes = [];
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        if (o.isMesh) meshes.push(o);
      });
      meshes.sort(
        (a, b) =>
          (b.geometry.index?.count || b.geometry.attributes.position.count) -
          (a.geometry.index?.count || a.geometry.attributes.position.count),
      );
      const hero = meshes[0],
        bounds = new T.Box3().setFromObject(hero),
        center = bounds.getCenter(new T.Vector3()),
        radius = bounds.getSize(new T.Vector3()).length() / 2;
      const geometries = meshes.map((m) => {
        const geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
        geo.translate(-center.x, -center.y, -center.z);
        geo.scale(1 / radius, 1 / radius, 1 / radius);
        geo.computeBoundingSphere();
        return geo;
      });
      if (index > 0) {
        const id = ["moon_rock_01", "moon_rock_04", "moon_rock_06"][index],
          r = await fetch(`./assets/${id}/lod-low.json`);
        if (!r.ok) throw Error("Missing asteroid LOD");
        const geo = new T.BufferGeometryLoader().parse(await r.json());
        geo.applyMatrix4(hero.matrixWorld);
        geo.translate(-center.x, -center.y, -center.z);
        geo.scale(1 / radius, 1 / radius, 1 / radius);
        geo.computeBoundingSphere();
        geometries.push(geo);
      }
      const material = hero.material.clone();
      material.color.setHex(0xb8b8b4);
      material.metalness = 0.015;
      material.roughness = 0.94;
      for (const key of [
        "map",
        "normalMap",
        "roughnessMap",
        "metalnessMap",
        "aoMap",
      ])
        if (material[key])
          material[key].anisotropy = Math.min(
            8,
            renderer.capabilities.getMaxAnisotropy(),
          );
      const id = ["moon_rock_01", "moon_rock_04", "moon_rock_06"][index];
      const response = await fetch(`./assets/${id}/lod-far.json`);
      if (!response.ok) throw Error("Missing distant asteroid LOD");
      const far = new T.BufferGeometryLoader().parse(await response.json());
      far.applyMatrix4(hero.matrixWorld);
      far.translate(-center.x, -center.y, -center.z);
      far.scale(1 / radius, 1 / radius, 1 / radius);
      far.computeBoundingSphere();
      return { geometries, material, far };
    }),
  );
  ktx.dispose();
  progress("Flight systems ready");
  return {
    shipHigh: prepareShip(high.scene),
    shipLow: prepareShip(low.scene),
    rocks: families,
    planet: await planetPromise,
    sky: await skyPromise,
  };
}
