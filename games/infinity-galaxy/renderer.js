import * as T from "./vendor/three.module.min.js";
import { ROCK_COUNT } from "./config.js";
export { T };
export class GalaxyRenderer {
  constructor(canvas, rocks) {
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    this.scene = new T.Scene();
    this.scene.background = new T.Color("#02050d");
    this.camera = new T.PerspectiveCamera(64, 1, 0.2, 15000);
    this.camera.position.set(0, 7, 65);
    this.scene.add(new T.HemisphereLight(0x9fc9ff, 0x121327, 3));
    const sun = new T.DirectionalLight(0xffdec4, 5);
    sun.position.set(-600, 400, -400);
    this.scene.add(sun);
    const rim = new T.DirectionalLight(0x318fff, 4);
    rim.position.set(500, -100, 100);
    this.scene.add(rim);
    this.ship = this.makeShip();
    this.scene.add(this.ship);
    const geom = new T.SphereGeometry(1, 20, 14),
      p = geom.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i),
        f =
          1 +
          0.16 * Math.sin(x * 14 + y * 7) * Math.cos(z * 13) +
          0.09 * Math.sin(y * 24);
      p.setXYZ(i, x * f, y * f, z * f);
    }
    geom.computeVertexNormals();
    this.asteroids = new T.InstancedMesh(
      geom,
      new T.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.92,
        metalness: 0.22,
      }),
      ROCK_COUNT,
    );
    this.asteroids.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.asteroids.frustumCulled = false;
    this.scene.add(this.asteroids);
    this.dummy = new T.Object3D();
    this.color = new T.Color();
    for (let i = 0; i < ROCK_COUNT; i++)
      this.asteroids.setColorAt(
        i,
        this.color.setHex(
          i % 9 === 0 ? 0x577d82 : i % 5 === 0 ? 0x8b7758 : 0x514c49,
        ),
      );
    this.updateRocks(rocks, 0);
    this.makeSky();
    this.makePlanet();
    this.makeStation();
    this.beam = new T.Line(
      new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]),
      new T.LineBasicMaterial({
        color: 0x92fff5,
        transparent: true,
        opacity: 0.9,
      }),
    );
    this.beam.visible = false;
    this.beam.frustumCulled = false;
    this.scene.add(this.beam);
    this.beamLife = 0;
    // Fixed particle pool: explosion fragments never grow the scene graph.
    this.particles = Array.from({ length: 180 }, () => ({
      p: new T.Vector3(),
      v: new T.Vector3(),
      life: 0,
    }));
    this.particleData = new Float32Array(540);
    this.particleGeometry = new T.BufferGeometry();
    this.particleGeometry.setAttribute(
      "position",
      new T.BufferAttribute(this.particleData, 3),
    );
    this.sparks = new T.Points(
      this.particleGeometry,
      new T.PointsMaterial({
        color: 0xffbd70,
        size: 1.2,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.sparks.frustumCulled = false;
    this.scene.add(this.sparks);
    this.setQuality("medium");
    addEventListener("resize", () => this.resize());
    this.resize();
  }
  makeShip() {
    const g = new T.Group(),
      metal = new T.MeshStandardMaterial({
        color: 0x8c9fae,
        metalness: 0.7,
        roughness: 0.29,
      }),
      dark = new T.MeshStandardMaterial({
        color: 0x152333,
        metalness: 0.6,
        roughness: 0.4,
      }),
      trim = new T.MeshStandardMaterial({
        color: 0xc7ad77,
        metalness: 0.65,
        roughness: 0.3,
      });
    const add = (geo, mat, x, y, z, rx = 0) => {
      const m = new T.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.x = rx;
      g.add(m);
      return m;
    };
    // Swept original hull, with a narrow nose and broad engine deck.
    const shape = new T.Shape();
    shape.moveTo(0, -5.8);
    shape.lineTo(1.4, -1);
    shape.lineTo(3, 3.5);
    shape.lineTo(1.3, 4.3);
    shape.lineTo(-1.3, 4.3);
    shape.lineTo(-3, 3.5);
    shape.lineTo(-1.4, -1);
    shape.closePath();
    const hull = new T.ExtrudeGeometry(shape, {
      depth: 1,
      bevelEnabled: true,
      bevelSize: 0.25,
      bevelThickness: 0.25,
      bevelSegments: 3,
      steps: 1,
    });
    hull.rotateX(Math.PI / 2);
    add(hull, metal, 0, 0.5, 0);
    for (const side of [-1, 1]) {
      const wing = new T.Shape();
      wing.moveTo(side * 1.7, -1);
      wing.lineTo(side * 6.5, 4);
      wing.lineTo(side * 5.5, 5);
      wing.lineTo(side * 2, 3);
      wing.closePath();
      const wg = new T.ExtrudeGeometry(wing, {
        depth: 0.22,
        bevelEnabled: true,
        bevelSize: 0.12,
        bevelThickness: 0.12,
        bevelSegments: 2,
      });
      wg.rotateX(Math.PI / 2);
      add(wg, dark, 0, 0, 0);
      add(
        new T.CylinderGeometry(0.65, 0.9, 3.5, 16),
        metal,
        side * 2.1,
        -0.1,
        2.5,
        Math.PI / 2,
      );
      add(new T.TorusGeometry(0.65, 0.13, 8, 20), trim, side * 2.1, -0.1, 4.3);
      add(
        new T.CylinderGeometry(0.16, 0.22, 3.8, 10),
        dark,
        side * 4.2,
        0.3,
        1,
        Math.PI / 2,
      );
      for (let j = 0; j < 5; j++)
        add(
          new T.BoxGeometry(0.6, 0.13, 0.22),
          trim,
          side * 2.2,
          0.85,
          1 + j * 0.48,
        );
      for (let j = 0; j < 3; j++)
        add(
          new T.BoxGeometry(1, 0.12, 0.08),
          metal,
          side * 4,
          0.2,
          2 + j * 0.5,
        );
    }
    const canopy = add(
      new T.SphereGeometry(1, 24, 16),
      new T.MeshPhysicalMaterial({
        color: 0x173b53,
        metalness: 0.8,
        roughness: 0.14,
        clearcoat: 1,
      }),
      0,
      0.85,
      -1.5,
    );
    canopy.scale.set(0.8, 0.7, 1.9);
    add(new T.BoxGeometry(0.25, 0.35, 4), trim, 0, 0.9, 2);
    this.exhaust = [];
    for (const side of [-1, 1]) {
      const e = add(
        new T.ConeGeometry(0.54, 3.5, 24),
        new T.MeshBasicMaterial({
          color: 0x6ef9ff,
          transparent: true,
          opacity: 0.85,
          blending: T.AdditiveBlending,
          depthWrite: false,
        }),
        side * 2.1,
        -0.1,
        5.6,
        -Math.PI / 2,
      );
      this.exhaust.push(e);
    }
    return g;
  }
  makeSky() {
    const data = new Float32Array(15000);
    let n = 99;
    const r = () =>
      (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < 5000; i++) {
      const a = r() * Math.PI * 2,
        z = r() * 2 - 1,
        s = Math.sqrt(1 - z * z),
        d = 6000 + r() * 3000;
      data.set([Math.cos(a) * s * d, z * d, Math.sin(a) * s * d], i * 3);
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(data, 3));
    this.stars = new T.Points(
      g,
      new T.PointsMaterial({ color: 0xc8e1ff, size: 3, sizeAttenuation: true }),
    );
    this.scene.add(this.stars);
    const sky = new T.Mesh(
      new T.SphereGeometry(10000, 32, 16),
      new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        uniforms: {},
        vertexShader:
          "varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader: `varying vec3 v;void main(){vec3 p=normalize(v);float f=sin(p.x*9.+sin(p.z*8.))*sin(p.y*8.+p.x*3.);float band=pow(max(0.,1.-abs(p.y*.8+p.x*.35+.12)),9.);vec3 c=mix(vec3(.012,.018,.04),vec3(.13,.035,.22),f*.5+.5)*band;gl_FragColor=vec4(c,1.);}`,
      }),
    );
    this.scene.add(sky);
  }
  makePlanet() {
    this.planet = new T.Group();
    this.planet.position.set(1800, 400, -3000);
    const planet = new T.Mesh(
      new T.SphereGeometry(740, 96, 64),
      new T.ShaderMaterial({
        vertexShader:
          "varying vec3 n;varying vec3 p;void main(){n=normal;p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader: `varying vec3 n;varying vec3 p;float hash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}float fbm(vec3 p){return .53*noise(p)+.27*noise(p*2.03)+.13*noise(p*4.09)+.07*noise(p*8.17);}void main(){vec3 q=normalize(p);float f=fbm(q*3.6);float land=smoothstep(.48,.53,f);vec3 c=mix(vec3(.008,.055,.12),mix(vec3(.06,.16,.1),vec3(.28,.25,.16),smoothstep(.55,.7,f)),land);float cloud=smoothstep(.50,.66,fbm(q*12.+vec3(8.,2.,4.)));c=mix(c,vec3(.64,.72,.78),cloud*.8);float light=max(.035,dot(normalize(n),normalize(vec3(-1.,.7,.6))));gl_FragColor=vec4(c*light*1.8,1.);}`,
      }),
    );
    this.planet.add(planet);
    const atmosphere = new T.Mesh(
      new T.SphereGeometry(766, 64, 48),
      new T.ShaderMaterial({
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        side: T.BackSide,
        vertexShader:
          "varying vec3 n;varying vec3 v;void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}",
        fragmentShader:
          "varying vec3 n;varying vec3 v;void main(){float f=pow(1.-abs(dot(n,v)),3.);gl_FragColor=vec4(.08,.45,1.,f*.7);}",
      }),
    );
    this.planet.add(atmosphere);
    this.scene.add(this.planet);
    const moon = new T.Mesh(
      new T.SphereGeometry(190, 40, 28),
      new T.MeshStandardMaterial({ color: 0x94898b, roughness: 1 }),
    );
    moon.position.set(-1300, 700, -3600);
    this.scene.add(moon);
  }
  makeStation() {
    this.station = new T.Group();
    this.station.position.set(0, 0, 80);
    const ring = new T.Mesh(
      new T.TorusGeometry(24, 1.6, 12, 64),
      new T.MeshStandardMaterial({
        color: 0x8297ac,
        metalness: 0.7,
        roughness: 0.35,
      }),
    );
    this.station.add(ring);
    const light = new T.Mesh(
      new T.TorusGeometry(21.5, 0.15, 8, 64),
      new T.MeshBasicMaterial({ color: 0x7fffe6 }),
    );
    this.station.add(light);
    this.scene.add(this.station);
  }
  updateRocks(rocks, time) {
    for (let i = 0; i < ROCK_COUNT; i++) {
      const b = i * 8,
        d = this.dummy;
      d.position.set(rocks[b], rocks[b + 1], rocks[b + 2]);
      d.rotation.set(i * 0.37 + time * 0.025, i * 0.81 + time * 0.018, 0);
      d.scale.setScalar(rocks[b + 4] > 0 ? rocks[b + 3] : 0);
      d.updateMatrix();
      this.asteroids.setMatrixAt(i, d.matrix);
    }
    this.asteroids.instanceMatrix.needsUpdate = true;
  }
  shot(from, to, destroyed) {
    const a = this.beam.geometry.attributes.position;
    a.setXYZ(0, from.x, from.y, from.z);
    a.setXYZ(1, to.x, to.y, to.z);
    a.needsUpdate = true;
    this.beam.visible = true;
    this.beamLife = 0.12;
    let remaining = destroyed ? 38 : 6;
    for (const p of this.particles)
      if (p.life <= 0 && remaining-- > 0) {
        p.p.copy(to);
        p.v
          .set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
          .multiplyScalar(destroyed ? 35 : 10);
        p.life = destroyed ? 1.3 : 0.3;
      }
  }
  setQuality(q) {
    this.quality = q;
    this.renderer.setPixelRatio(
      Math.min(devicePixelRatio, q === "low" ? 1 : q === "high" ? 2 : 1.5),
    );
    this.resize();
  }
  resize() {
    const c = this.renderer.domElement;
    this.renderer.setSize(c.clientWidth, c.clientHeight, false);
    this.camera.aspect = c.clientWidth / c.clientHeight;
    this.camera.updateProjectionMatrix();
  }
  draw(state, orientation, input, dt, time, rocks) {
    this.ship.position.set(state[0], state[1], state[2]);
    this.ship.quaternion.copy(orientation);
    const desired = new T.Vector3(0, 6, 23)
      .applyQuaternion(orientation)
      .add(this.ship.position);
    this.camera.position.lerp(desired, 1 - Math.exp(-dt * 5));
    this.camera.up.set(0, 1, 0).applyQuaternion(orientation);
    this.camera.lookAt(
      new T.Vector3(0, 1, -35)
        .applyQuaternion(orientation)
        .add(this.ship.position),
    );
    this.camera.fov = T.MathUtils.lerp(
      this.camera.fov,
      input.boost ? 77 : 64,
      dt * 3,
    );
    this.camera.updateProjectionMatrix();
    this.exhaust.forEach((e) => {
      e.scale.y = (input.throttle ? 1.2 : 0.4) * (input.boost ? 2 : 1);
    });
    this.planet.rotation.y = time * 0.004;
    this.station.rotation.z = time * 0.025;
    this.updateRocks(rocks, time);
    this.beamLife -= dt;
    if (this.beamLife <= 0) this.beam.visible = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life > 0) p.p.addScaledVector(p.v, dt);
      this.particleData.set(
        p.life > 0 ? p.p.toArray() : [0, -100000, 0],
        i * 3,
      );
    }
    this.particleGeometry.attributes.position.needsUpdate = true;
    this.stars.position.copy(this.ship.position);
    this.renderer.render(this.scene, this.camera);
  }
}
