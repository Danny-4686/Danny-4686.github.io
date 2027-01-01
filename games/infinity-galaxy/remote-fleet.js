import * as T from "./vendor/three.module.min.js";
export class RemoteFleet {
  constructor(scene, model) {
    this.scene = scene;
    this.peers = new Map();
    this.parts = [];
    this.matrix = new T.Matrix4();
    this.partMatrix = new T.Matrix4();
    this.unit = new T.Vector3(1, 1, 1);
    const template = model.clone(true);
    template.visible = true;
    template.updateMatrixWorld(true);
    template.traverseVisible((o) => {
      if (o.isMesh) {
        const mesh = new T.InstancedMesh(o.geometry, o.material, 16);
        mesh.frustumCulled = false;
        mesh.count = 0;
        scene.add(mesh);
        this.parts.push({ mesh, local: o.matrixWorld.clone() });
      }
    });
  }
  update(players) {
    const ids = new Set(players.map((p) => p.id));
    for (const id of this.peers.keys()) if (!ids.has(id)) this.peers.delete(id);
    for (const p of players) {
      if (!Array.isArray(p.position) || !Array.isArray(p.q)) continue;
      if (!this.peers.has(p.id))
        this.peers.set(p.id, {
          position: new T.Vector3(...p.position),
          q: new T.Quaternion(...p.q),
        });
      const peer = this.peers.get(p.id);
      peer.target = new T.Vector3(...p.position);
      peer.targetQ = new T.Quaternion(...p.q);
    }
  }
  draw(dt) {
    let i = 0;
    for (const p of this.peers.values()) {
      if (i >= 16) break;
      if (p.target) p.position.lerp(p.target, 1 - Math.exp(-dt * 12));
      if (p.targetQ) p.q.slerp(p.targetQ, 1 - Math.exp(-dt * 12));
      this.matrix.compose(p.position, p.q, this.unit);
      for (const part of this.parts)
        part.mesh.setMatrixAt(
          i,
          this.partMatrix.multiplyMatrices(this.matrix, part.local),
        );
      i++;
    }
    for (const part of this.parts) {
      part.mesh.count = i;
      part.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
