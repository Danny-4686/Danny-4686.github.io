import * as T from "./vendor/three.module.min.js";
import { ROCK_COUNT } from "./config.js";
import { environment, dustSprite } from "./textures.js";
import { createPlayerShip } from "./licensed-ship.js";
import { loadLibrary } from "./asset-library.js";
import { AsteroidBelt } from "./asteroid-belt.js";
import { DistantBelt } from "./distant-belt.js";
import { graphicsPreset } from "./graphics.js";
import { RemoteFleet } from "./remote-fleet.js";
import { FlightFeel } from "./flight-feel.js";
import { PostProcessing } from "./postprocessing.js";
export { T };
function readAntialias() {
  try {
    return localStorage.getItem("ig:antialias") !== "off";
  } catch {
    return true;
  }
}
export class GalaxyRenderer {
  static async create(canvas, rocks, progress) {
    const renderer = new T.WebGLRenderer({
      canvas,
      antialias: readAntialias(),
      powerPreference: "high-performance",
    });
    try {
      const library = await loadLibrary(renderer, progress);
      return new GalaxyRenderer(canvas, rocks, { renderer, library });
    } catch (error) {
      renderer.dispose();
      throw error;
    }
  }
  constructor(canvas, rocks, options = {}) {
    this.library = options.library;
    this.inspection = new URLSearchParams(location.search).get("inspect");
    this.renderer =
      options.renderer ||
      new T.WebGLRenderer({
        canvas,
        antialias: readAntialias(),
        powerPreference: "high-performance",
      });
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.info.autoReset = false;
    this.post = new PostProcessing(this.renderer);
    this.feel = new FlightFeel();
    this.offset = new T.Vector3();
    this.look = new T.Vector3();
    this.jitter = new T.Vector3();
    this.rockClock = 0;
    this.lastRockUpdate = -1;
    this.previousBoost = false;
    this.adaptive = true;
    this.measureTime = 0;
    this.measureFrames = 0;
    this.adaptedResolution = false;
    this.scene = new T.Scene();
    this.scene.background = new T.Color("#02050d");
    this.camera = new T.PerspectiveCamera(64, 1, 0.2, 15000);
    this.camera.position.set(0, 7, 65);
    this.environmentTarget = environment(this.renderer);
    this.scene.environment = this.environmentTarget.texture;
    this.scene.environmentIntensity = 0.55;
    this.scene.add(new T.HemisphereLight(0xa2b0bd, 0x080a0d, 0.5));
    const sun = (this.sun = new T.DirectionalLight(0xffe5c7, 3.2));
    sun.position.set(-600, 400, 600);
    this.scene.add(sun);
    this.scene.add(sun.target);
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -18;
    sun.shadow.camera.right = 18;
    sun.shadow.camera.top = 18;
    sun.shadow.camera.bottom = -18;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 1800;
    sun.shadow.bias = -0.0004;
    const rim = new T.DirectionalLight(0x8d9cac, 0.4);
    rim.position.set(500, -100, 100);
    this.scene.add(rim);
    this.ship = this.makeShip();
    this.fleet = new RemoteFleet(this.scene, this.library.shipLow);
    this.scene.add(this.ship);
    this.belt = new AsteroidBelt(this.scene, this.library, rocks);
    this.distantBelt = new DistantBelt(this.scene, this.library);
    this.dummy = new T.Object3D();
    this.color = new T.Color();
    this.makeSky();
    this.makePlanet();
    this.makeStation();
    if (this.inspection === "ship") this.station.visible = false;
    this.makeFlightEffects();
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
        color: 0xb9aa91,
        size: 2.4,
        map: dustSprite(),
        opacity: 0.42,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.sparks.frustumCulled = false;
    this.scene.add(this.sparks);
    this.shockwaves = Array.from({ length: 6 }, () => {
      const mesh = new T.Mesh(
        new T.RingGeometry(0.9, 1, 48),
        new T.MeshBasicMaterial({
          color: 0xffbd80,
          transparent: true,
          opacity: 0,
          side: T.DoubleSide,
          depthWrite: false,
          blending: T.AdditiveBlending,
        }),
      );
      mesh.visible = false;
      this.scene.add(mesh);
      return { mesh, life: 0 };
    });
    this.debris = new T.InstancedMesh(
      this.library.rocks[2].geometries.at(-1),
      this.library.rocks[2].material.clone(),
      48,
    );
    this.debris.frustumCulled = false;
    this.scene.add(this.debris);
    this.debrisPool = Array.from({ length: 48 }, () => ({
      p: new T.Vector3(),
      v: new T.Vector3(),
      life: 0,
    }));
    this.setQuality("medium");
    addEventListener("resize", () => this.resize());
    this.resize();
  }
  makeShip() {
    return createPlayerShip(this.library);
  }
  makeSky() {
    const texture = this.library.sky;
    texture.mapping = T.EquirectangularReflectionMapping;
    texture.colorSpace = T.SRGBColorSpace;
    this.scene.background = texture;
    this.scene.backgroundIntensity = 0.2;
    this.scene.backgroundRotation.y = 0.6;
    this.stars = new T.Group();
  }
  makePlanet() {
    this.planet = this.library.planet.group;
    this.planetSurface = this.library.planet.surface;
    this.scene.add(this.planet);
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
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const pod = new T.Mesh(
        new T.BoxGeometry(5, 2, 5),
        new T.MeshStandardMaterial({
          color: 0x516778,
          metalness: 0.7,
          roughness: 0.4,
        }),
      );
      pod.position.set(Math.cos(a) * 24, Math.sin(a) * 24, 0);
      pod.rotation.z = a;
      this.station.add(pod);
      const lamp = new T.Mesh(
        new T.SphereGeometry(0.35, 8, 6),
        new T.MeshBasicMaterial({ color: 0x93ffe8 }),
      );
      lamp.position.set(Math.cos(a) * 22, Math.sin(a) * 22, -1.5);
      this.station.add(lamp);
    }
    this.scene.add(this.station);
  }
  makeFlightEffects() {
    this.streakData = new Float32Array(128 * 6);
    this.streakSeeds = new Float32Array(128 * 3);
    let seed = 191;
    const rand = () =>
      (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < 128; i++)
      this.streakSeeds.set(
        [(rand() - 0.5) * 190, (rand() - 0.5) * 130, rand() * 350],
        i * 3,
      );
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.BufferAttribute(this.streakData, 3));
    this.streaks = new T.LineSegments(
      geo,
      new T.LineBasicMaterial({
        color: 0xa4dfed,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    this.streaks.frustumCulled = false;
    this.scene.add(this.streaks);
    this.shield = new T.Mesh(
      new T.SphereGeometry(7, 24, 16),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        uniforms: { strength: { value: 0 } },
        vertexShader:
          "varying vec3 n;varying vec3 v;void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}",
        fragmentShader:
          "varying vec3 n;varying vec3 v;uniform float strength;void main(){float f=pow(1.-abs(dot(n,v)),5.);gl_FragColor=vec4(.08,.22,.34,f*strength);}",
      }),
    );
    this.shield.scale.set(1, 0.45, 1.1);
    this.ship.add(this.shield);
    this.shieldFlash = 0;
    this.muzzle = new T.PointLight(0x8dfaff, 0, 35, 2);
    this.ship.add(this.muzzle);
    this.muzzle.position.set(0, 1, -5);
  }
  updateRocks(rocks, time) {
    this.belt.update(
      rocks,
      this.ship.position,
      time,
      this.quality,
      this.settings?.density || 1,
    );
  }
  shot(from, to, destroyed, anchored = true) {
    const source = this.ship.userData.mounts[this.nextMuzzle ? 0 : 1];
    this.nextMuzzle = !this.nextMuzzle;
    if (anchored) {
      source.getWorldPosition(this.offset);
      from = this.offset;
    }
    this.feel.kick(destroyed ? 0.24 : 0.075);
    this.muzzle.intensity = destroyed ? 30 : 12;
    if (destroyed && (this.settings?.particles ?? 1) > 0) {
      const wave =
        this.shockwaves.find((w) => w.life <= 0) || this.shockwaves[0];
      wave.life = 1;
      wave.mesh.position.copy(to);
      wave.mesh.visible = true;
      let n = 14;
      for (const p of this.debrisPool)
        if (p.life <= 0 && n-- > 0) {
          p.p.copy(to);
          p.v
            .set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
            .multiplyScalar(22);
          p.life = 1.8;
        }
    }
    const a = this.beam.geometry.attributes.position;
    a.setXYZ(0, from.x, from.y, from.z);
    a.setXYZ(1, to.x, to.y, to.z);
    a.needsUpdate = true;
    this.beam.visible = true;
    this.beamLife = 0.12;
    let remaining = Math.ceil(
      (destroyed ? 38 : 6) * (this.settings?.particles ?? 1),
    );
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
    this.settings =
      q === "custom"
        ? this.settings || graphicsPreset("high")
        : graphicsPreset(q);
    this.quality = q;
    this.distantBelt.setDensity(this.settings.density);
    this.renderer.setPixelRatio(
      Math.min(devicePixelRatio, this.settings.resolution),
    );
    this.post.enabled = this.settings.bloom;
    this.post.composite.uniforms.strength.value = 0.08;
    this.renderer.shadowMap.enabled = this.settings.shadows;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.sun.castShadow = this.settings.shadows;
    this.sun.shadow.camera.left = -150;
    this.sun.shadow.camera.right = 150;
    this.sun.shadow.camera.top = 150;
    this.sun.shadow.camera.bottom = -150;
    this.sun.shadow.camera.updateProjectionMatrix();
    for (const group of this.belt.groups) {
      group.mesh.castShadow = this.settings.shadows && group.lod === 0;
      group.mesh.receiveShadow = this.settings.shadows && group.lod === 0;
    }
    this.scene.environmentIntensity = this.settings.reflections;
    this.library.planet.atmosphere.visible = this.settings.atmosphere;
    this.ship.userData.lod.autoUpdate = q !== "low";
    this.ship.userData.lod.levels[0].object.visible = q !== "low";
    this.ship.userData.lod.levels[1].object.visible = q === "low";
    this.ship.traverse((o) => {
      if (o.material?.isMeshPhysicalMaterial) {
        const a = q === "low" ? 0 : 0.6;
        if (o.material.anisotropy !== a) {
          o.material.anisotropy = a;
          o.material.needsUpdate = true;
        }
      }
    });
    this.ship.userData.engines.forEach((e) => (e.visible = q !== "low"));
    this.resize();
  }
  measure(elapsed, active) {
    if (!this.adaptive || !active || elapsed <= 0 || elapsed > 2) return;
    this.measureTime += elapsed;
    this.measureFrames++;
    if (this.measureTime < 4) return;
    const fps = this.measureFrames / this.measureTime;
    this.measureTime = 0;
    this.measureFrames = 0;
    if (fps < 26 && this.quality !== "low")
      this.setQuality(this.quality === "high" ? "medium" : "low");
    else if (fps < 20 && this.quality === "low" && !this.adaptedResolution) {
      this.renderer.setPixelRatio(0.7);
      this.adaptedResolution = true;
      this.resize();
    }
  }
  resize() {
    const c = this.renderer.domElement;
    this.renderer.setSize(c.clientWidth, c.clientHeight, false);
    this.camera.aspect = c.clientWidth / c.clientHeight;
    this.camera.updateProjectionMatrix();
    this.post.resize(
      this.renderer.domElement.width,
      this.renderer.domElement.height,
    );
  }
  draw(state, orientation, input, dt, time, rocks) {
    this.ship.position.set(state[0], state[1], state[2]);
    this.ship.quaternion.copy(orientation);
    const speed = Math.hypot(state[3], state[4], state[5]);
    const vitality = state[7] + state[8];
    if (
      this.feel.previousVitality !== null &&
      vitality < this.feel.previousVitality - 0.1
    )
      this.shieldFlash = 0.35;
    this.feel.update({
      speed,
      boost: input.boost,
      yaw: input.yaw,
      strafe: input.strafe,
      vitality,
      dt,
      time,
    });
    this.ship.rotateZ(this.feel.bank * 1.4);
    const desired = this.offset
      .set(0, 5.5, 27 + Math.min(speed / 50, 2))
      .applyQuaternion(orientation)
      .add(this.ship.position);
    this.camera.position.lerp(desired, 1 - Math.exp(-dt * 5));
    this.jitter
      .set(this.feel.shakeX, this.feel.shakeY, 0)
      .applyQuaternion(orientation);
    this.camera.position.add(this.jitter);
    this.camera.up.set(0, 1, 0).applyQuaternion(orientation);
    this.camera.lookAt(
      this.look
        .set(0, 1, -45)
        .applyQuaternion(orientation)
        .add(this.ship.position),
    );
    this.camera.rotateZ(this.feel.bank * 0.25);
    this.camera.fov = this.feel.fov;
    this.camera.updateProjectionMatrix();
    const inspection = this.inspection;
    if (inspection === "ship") {
      this.camera.position
        .copy(this.ship.position)
        .add(this.offset.set(12, 7, -15));
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(this.ship.position);
      this.camera.fov = 42;
      this.camera.updateProjectionMatrix();
    }
    if (inspection === "rock") {
      this.camera.position.set(rocks[0] + 19, rocks[1] + 8, rocks[2] + 21);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(rocks[0], rocks[1], rocks[2]);
      this.camera.fov = 45;
      this.camera.updateProjectionMatrix();
    }
    if (inspection === "planet") {
      this.camera.position
        .copy(this.planet.position)
        .add(this.offset.set(-2000, 650, 3000));
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(this.planet.position);
      this.camera.fov = 60;
      this.camera.updateProjectionMatrix();
    }
    this.ship.userData.exhaust.forEach((e) => {
      const power = (input.throttle ? 0.9 : 0.22) * (input.boost ? 1.5 : 1);
      e.scale.y = power * (1 + 0.06 * Math.sin(time * 63));
      e.position.z = e.userData.socketZ + 1.25 * e.scale.y;
      e.material.uniforms.time.value = time;
      e.material.uniforms.power.value = power;
    });
    this.ship.userData.engines.forEach(
      (e) => (e.intensity = input.throttle ? (input.boost ? 16 : 8) : 2),
    );
    this.muzzle.intensity *= Math.exp(-dt * 20);
    this.shieldFlash *= Math.exp(-dt * 10);
    this.shield.material.uniforms.strength.value = this.shieldFlash;
    this.sun.position
      .copy(this.ship.position)
      .add(this.offset.set(-600, 400, 600));
    this.sun.target.position.copy(this.ship.position);
    this.planet.rotation.y = time * 0.004;
    this.planetSurface.material.uniforms.time.value = time;
    this.station.rotation.z = time * 0.025;
    if (
      time - this.lastRockUpdate > 1 / (this.quality === "low" ? 15 : 30) ||
      this.beamLife > 0
    ) {
      this.updateRocks(rocks, time);
      this.lastRockUpdate = time;
    }
    this.beamLife -= dt;
    if (this.beamLife <= 0) this.beam.visible = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life > 0) p.p.addScaledVector(p.v, dt);
      this.particleData[i * 3] = p.life > 0 ? p.p.x : 0;
      this.particleData[i * 3 + 1] = p.life > 0 ? p.p.y : -100000;
      this.particleData[i * 3 + 2] = p.life > 0 ? p.p.z : 0;
    }
    this.particleGeometry.attributes.position.needsUpdate = true;
    this.stars.position.copy(this.ship.position);
    for (let i = 0; i < 128; i++) {
      const n = i * 3,
        b = i * 6,
        x = this.streakSeeds[n],
        y = this.streakSeeds[n + 1],
        z =
          -(((this.streakSeeds[n + 2] - time * speed * 0.7) % 350) + 350) % 350;
      this.streakData[b] = this.streakData[b + 3] = x;
      this.streakData[b + 1] = this.streakData[b + 4] = y;
      this.streakData[b + 2] = z;
      this.streakData[b + 5] = z + Math.min(18, speed * 0.13);
    }
    this.streaks.position.copy(this.ship.position);
    this.streaks.quaternion.copy(orientation);
    this.streaks.material.opacity =
      Math.min(0.4, speed / 250) * this.feel.intensity;
    this.streaks.geometry.attributes.position.needsUpdate = true;
    for (const w of this.shockwaves) {
      w.life -= dt;
      w.mesh.visible = w.life > 0;
      if (w.life > 0) {
        w.mesh.lookAt(this.camera.position);
        w.mesh.scale.setScalar(2 + (1 - w.life) * 22);
        w.mesh.material.opacity = w.life * 0.5;
      }
    }
    for (let i = 0; i < this.debrisPool.length; i++) {
      const p = this.debrisPool[i];
      p.life -= dt;
      if (p.life > 0) p.p.addScaledVector(p.v, dt);
      this.dummy.position.copy(p.p);
      this.dummy.rotation.set(time + i, time * 0.8 + i, 0);
      this.dummy.scale.setScalar(p.life > 0 ? Math.min(1, p.life) : 0);
      this.dummy.updateMatrix();
      this.debris.setMatrixAt(i, this.dummy.matrix);
    }
    this.debris.instanceMatrix.needsUpdate = true;
    this.renderer.info.reset();
    this.fleet.draw(dt);
    this.post.render(this.scene, this.camera);
  }
}
