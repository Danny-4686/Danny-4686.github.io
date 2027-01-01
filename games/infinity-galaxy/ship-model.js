import * as T from "./vendor/three.module.min.js";
import { surfaceMaps } from "./textures.js";
export function createScout() {
  const ship = new T.Group(),
    maps = surfaceMaps("hull");
  const metal = new T.MeshPhysicalMaterial({
    ...maps,
    color: 0x9ba8ae,
    metalness: 0.88,
    roughness: 0.48,
    anisotropy: 0.6,
    anisotropyRotation: Math.PI / 2,
    clearcoat: 0.25,
  });
  const dark = new T.MeshStandardMaterial({
    ...maps,
    color: 0x253744,
    metalness: 0.75,
    roughness: 0.58,
  });
  const trim = new T.MeshStandardMaterial({
    ...maps,
    color: 0xc6a473,
    metalness: 0.82,
    roughness: 0.42,
  });
  const light = new T.MeshStandardMaterial({
    color: 0x60d6db,
    emissive: 0x41e6ff,
    emissiveIntensity: 4,
    roughness: 0.3,
  });
  const add = (geometry, material, x = 0, y = 0, z = 0, rx = 0) => {
    const m = new T.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    m.castShadow = m.receiveShadow = true;
    ship.add(m);
    return m;
  };
  const extrude = (points, depth) => {
    const s = new T.Shape();
    points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    s.closePath();
    const g = new T.ExtrudeGeometry(s, {
      depth,
      bevelEnabled: true,
      bevelSize: 0.12,
      bevelThickness: 0.12,
      bevelSegments: 3,
    });
    g.rotateX(Math.PI / 2);
    return g;
  };
  add(
    extrude(
      [
        [0, -6.4],
        [0.75, -3.6],
        [1.5, -0.6],
        [2.4, 2.8],
        [1.3, 4.1],
        [-1.3, 4.1],
        [-2.4, 2.8],
        [-1.5, -0.6],
        [-0.75, -3.6],
      ],
      0.8,
    ),
    metal,
    0,
    0.65,
  );
  const canopy = add(
    new T.SphereGeometry(1, 32, 20),
    new T.MeshPhysicalMaterial({
      color: 0x0b2430,
      metalness: 0.9,
      roughness: 0.1,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
    }),
    0,
    1,
    -1.5,
  );
  canopy.scale.set(0.75, 0.65, 1.75);
  add(new T.BoxGeometry(0.12, 0.1, 2.9), trim, 0, 1.61, -1.4);
  const exhaust = [],
    engines = [];
  for (const side of [-1, 1]) {
    add(
      extrude(
        [
          [side * 1.3, -0.8],
          [side * 2.2, -0.1],
          [side * 6.1, 3.3],
          [side * 5.8, 4.5],
          [side * 2.2, 3.5],
        ],
        0.18,
      ),
      dark,
      0,
      0.1,
    );
    add(
      extrude(
        [
          [side * 2.3, 0.4],
          [side * 5.1, 2.9],
          [side * 4.7, 3.3],
          [side * 2.5, 2.1],
        ],
        0.08,
      ),
      metal,
      0,
      0.3,
    );
    add(
      new T.CylinderGeometry(0.7, 0.9, 3.7, 24),
      metal,
      side * 2.05,
      -0.1,
      2.2,
      Math.PI / 2,
    );
    add(new T.TorusGeometry(0.68, 0.13, 10, 28), trim, side * 2.05, -0.1, 4.12);
    add(
      new T.CylinderGeometry(0.57, 0.57, 0.1, 24),
      dark,
      side * 2.05,
      -0.1,
      4.1,
      Math.PI / 2,
    );
    add(
      new T.TorusGeometry(0.48, 0.09, 10, 28),
      light,
      side * 2.05,
      -0.1,
      4.24,
    );
    add(
      new T.CylinderGeometry(0.12, 0.22, 3.7, 12),
      dark,
      side * 4.2,
      0.23,
      1.1,
      Math.PI / 2,
    );
    add(new T.TorusGeometry(0.14, 0.05, 8, 16), light, side * 4.2, 0.23, -0.78);
    // Raised heat sinks, exposed pipes, wing strips and intake vanes.
    for (let j = 0; j < 6; j++)
      add(
        new T.BoxGeometry(0.72, 0.16, 0.11),
        dark,
        side * 2,
        0.7,
        1 + j * 0.36,
      );
    for (let j = 0; j < 4; j++)
      add(
        new T.BoxGeometry(0.06, 0.12, 0.7),
        trim,
        side * (1.2 + j * 0.22),
        0.74,
        2.1,
      );
    add(
      new T.CylinderGeometry(0.055, 0.055, 2.7, 8),
      trim,
      side * 1.12,
      0.88,
      2,
      Math.PI / 2,
    );
    add(new T.BoxGeometry(0.07, 0.06, 1.3), light, side * 4.4, 0.4, 2.8);
    const fin = add(
      extrude(
        [
          [0, -0.8],
          [0.7, 0.7],
          [0.3, 1.7],
          [0, 1.7],
        ],
        0.1,
      ),
      dark,
      side * 2.05,
      0.4,
      2.7,
    );
    fin.rotation.z = side * 0.2;
    const plume = new T.Mesh(
      new T.ConeGeometry(0.56, 4.5, 24, 1, true),
      new T.ShaderMaterial({
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        side: T.DoubleSide,
        uniforms: { time: { value: 0 }, power: { value: 0.3 } },
        vertexShader:
          "varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader:
          "varying vec2 vUv;uniform float time;uniform float power;void main(){float edge=pow(sin(vUv.x*3.14159),2.);float fade=pow(vUv.y,1.5);float bands=.8+.2*sin(vUv.y*48.-time*35.);gl_FragColor=vec4(mix(vec3(.02,.3,1.),vec3(.6,.95,1.),vUv.y)*2.5,edge*fade*bands*power);}",
      }),
    );
    plume.rotation.x = -Math.PI / 2;
    plume.position.set(side * 2.05, -0.1, 6.4);
    ship.add(plume);
    exhaust.push(plume);
    const e = new T.PointLight(0x63ddff, 8, 16, 2);
    e.position.set(side * 2.05, -0.1, 4.9);
    ship.add(e);
    engines.push(e);
  }
  const bolts = new T.InstancedMesh(
      new T.SphereGeometry(0.045, 6, 4),
      trim,
      24,
    ),
    d = new T.Object3D();
  for (let i = 0; i < 24; i++) {
    d.position.set(
      (i % 2 ? 1 : -1) * (1.25 + Math.floor(i / 12) * 0.28),
      0.8,
      -0.6 + Math.floor((i % 12) / 2) * 0.62,
    );
    d.updateMatrix();
    bolts.setMatrixAt(i, d.matrix);
  }
  ship.add(bolts);
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#b8c9c8";
  ctx.font = "bold 32px sans-serif";
  ctx.fillText("SC—01", 12, 48);
  ctx.font = "15px sans-serif";
  ctx.fillText("CLOUDLAB / HAVEN", 12, 78);
  ctx.fillRect(12, 95, 210, 4);
  const decal = new T.CanvasTexture(canvas);
  decal.colorSpace = T.SRGBColorSpace;
  add(
    new T.PlaneGeometry(1.45, 0.72),
    new T.MeshBasicMaterial({
      map: decal,
      transparent: true,
      depthWrite: false,
    }),
    0,
    0.82,
    1.5,
    -Math.PI / 2,
  );
  ship.userData = { exhaust, engines };
  return ship;
}
