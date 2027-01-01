import * as T from "./vendor/three.module.min.js";

function materialList(object) {
  return Array.isArray(object.material) ? object.material : [object.material];
}

export function prepareShips(high, low, maxAnisotropy = 1) {
  // Flight configuration: the source's parked landing gear is not a flight asset.
  for (const scene of [high, low]) {
    scene.traverse((object) => {
      if (object.name.startsWith("gear_")) object.visible = false;
      if (!object.isMesh) return;
      object.castShadow = object.receiveShadow = true;
      for (const material of materialList(object)) {
        if (material.emissiveIntensity)
          material.emissiveIntensity = Math.min(
            material.emissiveIntensity,
            1.5,
          );
        if (material.name === "canopy_glass") {
          // The glass has no directional tangent/UV field. Forced material
          // anisotropy produces black triangular artifacts on these assets.
          material.anisotropy = 0;
          material.transmission = 0;
          material.color.setHex(0x243944);
          material.metalness = 0.1;
          material.roughness = 0.14;
          material.clearcoat = 0.75;
          material.transparent = false;
          material.opacity = 1;
          material.side = T.FrontSide;
          material.needsUpdate = true;
        }
        for (const key of [
          "map",
          "normalMap",
          "roughnessMap",
          "metalnessMap",
          "aoMap",
        ])
          if (material[key])
            material[key].anisotropy = Math.min(8, maxAnisotropy);
      }
    });
    scene.updateMatrixWorld(true);
  }
  const bounds = new T.Box3();
  high.traverseVisible((mesh) => {
    if (!mesh.isMesh) return;
    mesh.geometry.computeBoundingBox();
    bounds.union(
      mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld),
    );
  });
  const center = bounds.getCenter(new T.Vector3());
  const size = bounds.getSize(new T.Vector3());
  const scale = 12 / Math.max(size.x, size.z);
  const wrap = (scene) => {
    const root = new T.Group();
    scene.position.sub(center);
    root.add(scene);
    root.scale.setScalar(scale);
    root.rotation.y = Math.PI;
    root.updateMatrixWorld(true);
    return root;
  };
  // Both LODs retain the same source frame. Independent normalization makes
  // the canopy, wings and attachments jump when changing graphics quality.
  const shipHigh = wrap(high),
    shipLow = wrap(low);
  const engines = [new T.Box3(), new T.Box3()];
  const point = new T.Vector3();
  shipHigh.traverseVisible((mesh) => {
    if (!mesh.isMesh || mesh.material?.name !== "engine_glow") return;
    const positions = mesh.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
      engines[point.x < 0 ? 0 : 1].expandByPoint(point);
    }
  });
  const thrusters = engines.map((box) => {
    if (box.isEmpty()) throw Error("Interceptor engine socket is missing");
    const socket = box.getCenter(new T.Vector3());
    socket.z = box.max.z;
    return socket;
  });
  // Original under-nose mining cannons, defined in the asset's source frame.
  const mounts = [-1, 1].map((side) =>
    high.localToWorld(new T.Vector3(side * 1.05, 1.45, 4.25)),
  );
  shipHigh.userData = { thrusters, mounts };
  return { shipHigh, shipLow };
}
