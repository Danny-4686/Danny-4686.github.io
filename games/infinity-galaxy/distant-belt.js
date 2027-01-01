import * as T from "./vendor/three.module.min.js";
import { rockMaterial } from "./rock-library.js";

// Scenic outer belt stays beyond the bounded 2,800 m playable sector.
// Static matrices, three draw calls, and scan-derived 110–162 triangle meshes.
export class DistantBelt {
  constructor(scene, library) {
    this.meshes = [];
    let seed = 97421;
    const random = () =>
      (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const dummy = new T.Object3D(),
      color = new T.Color();
    for (let family = 0; family < 3; family++) {
      const rock = library.rocks[family],
        material = rockMaterial(rock.material);
      material.roughness = 1;
      const mesh = new T.InstancedMesh(rock.far, material, 600);
      for (let i = 0; i < 600; i++) {
        const angle = random() * Math.PI * 2,
          radius = 3400 + random() * 1700;
        dummy.position.set(
          Math.cos(angle) * radius,
          (random() - 0.5) * 750,
          Math.sin(angle) * radius,
        );
        dummy.rotation.set(
          random() * Math.PI * 2,
          random() * Math.PI * 2,
          random() * Math.PI * 2,
        );
        dummy.scale.setScalar(14 + random() ** 2 * 82);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        color.setHex(i % 7 === 0 ? 0x9caaaf : 0x797974);
        mesh.setColorAt(i, color);
      }
      mesh.computeBoundingSphere();
      scene.add(mesh);
      this.meshes.push(mesh);
    }
  }
  setDensity(value) {
    for (const mesh of this.meshes) mesh.count = Math.round(600 * value);
  }
}
