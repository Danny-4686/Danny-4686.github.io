import * as T from "./vendor/three.module.min.js";
export function createPlayerShip(library) {
  const group = new T.Group(),
    lod = new T.LOD();
  lod.addLevel(library.shipHigh, 0);
  lod.addLevel(library.shipLow, 160, 0.15);
  group.add(lod);
  const exhaust = [],
    engines = [],
    mounts = [];
  for (const side of [-1, 1]) {
    const mount = new T.Group();
    mount.position.copy(library.shipHigh.userData.mounts[side === -1 ? 0 : 1]);
    group.add(mount);
    const barrel = new T.Mesh(
      new T.CylinderGeometry(0.07, 0.12, 1.35, 12),
      new T.MeshStandardMaterial({
        color: 0x343b40,
        metalness: 0.7,
        roughness: 0.38,
      }),
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = 0.675;
    barrel.castShadow = true;
    mount.add(barrel);
    mounts.push(mount);
    const plume = new T.Mesh(
      new T.ConeGeometry(0.38, 2.5, 24, 1, true),
      new T.ShaderMaterial({
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        side: T.DoubleSide,
        uniforms: { time: { value: 0 }, power: { value: 0.2 } },
        vertexShader:
          "varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader:
          "varying vec2 v;uniform float time;uniform float power;void main(){float edge=pow(sin(v.x*3.14159),2.);float a=edge*pow(1.-v.y,1.4)*(.9+.1*sin(v.y*60.-time*30.))*min(power,1.);vec3 color=mix(vec3(.12,.35,.8),vec3(.65,.85,1.),edge*(1.-v.y));gl_FragColor=vec4(color*2.,a);}",
      }),
    );
    plume.position.copy(
      library.shipHigh.userData.thrusters[side === -1 ? 0 : 1],
    );
    plume.userData.socketZ = plume.position.z;
    plume.position.z += 1.25;
    plume.rotation.x = Math.PI / 2;
    group.add(plume);
    exhaust.push(plume);
    const light = new T.PointLight(0x9ec6e2, 1.2, 7, 2);
    light.position.copy(plume.position);
    group.add(light);
    engines.push(light);
  }
  group.userData = { exhaust, engines, mounts, lod };
  return group;
}
