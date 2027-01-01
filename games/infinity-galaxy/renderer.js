import * as T from "./vendor/three.module.min.js";
import { ROCK_COUNT } from "./config.js";
import { environment } from "./textures.js?v=0.5.0";
import { SUN_DIRECTION, LIGHTING, createSun } from "./lighting.js";
import { createPlayerShip } from "./licensed-ship.js?v=0.3.1";
import { loadLibrary } from "./asset-library.js?v=0.5.0";
import { AsteroidBelt } from "./asteroid-belt.js?v=0.4.0";
import { DistantBelt } from "./distant-belt.js?v=0.4.0";
import { graphicsPreset } from "./graphics.js";
import { RemoteFleet } from "./remote-fleet.js?v=0.3.1";
import { MiningEffects } from "./mining-effects.js";
import { FlightFeel } from "./flight-feel.js";
import { PostProcessing } from "./postprocessing.js?v=0.5.0";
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
      const view = new GalaxyRenderer(canvas, rocks, { renderer, library });
      progress?.("Preparing rock and mining shaders…");
      await renderer.compileAsync(view.scene, view.camera);
      return view;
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
    this.renderer.toneMappingExposure = LIGHTING.exposure;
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
    this.scene.add(new T.HemisphereLight(0x9ba9b5, 0x050608, LIGHTING.ambient));
    const sun = (this.sun = new T.DirectionalLight(
      0xfff4e5,
      LIGHTING.sunlight,
    ));
    sun.position.copy(SUN_DIRECTION).multiplyScalar(1000);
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
    this.earthshine = new T.DirectionalLight(0x668cb4, LIGHTING.earthshine);
    this.earthshine.position.copy(this.library.planet.group.position);
    this.scene.add(this.earthshine, this.earthshine.target);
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
    this.mining = new MiningEffects(this.scene, this.library, this.belt);
    this.setQuality("medium");
    addEventListener("resize", () => this.resize());
    this.resize();
  }
  async warmup() {
    const previous = this.renderer.getRenderTarget();
    try {
      this.renderer.setRenderTarget(this.post.main || null);
      await this.renderer.compileAsync(this.scene, this.camera);
    } finally {
      this.renderer.setRenderTarget(previous);
    }
  }
  makeShip() {
    return createPlayerShip(this.library);
  }
  makeSky() {
    const texture = this.library.sky;
    texture.mapping = T.EquirectangularReflectionMapping;
    texture.colorSpace = T.SRGBColorSpace;
    this.scene.background = texture;
    this.scene.backgroundIntensity = LIGHTING.sky;
    this.scene.backgroundRotation.y = 0.6;
    this.solarDisk = createSun();
    this.scene.add(this.solarDisk);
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
    // Reuse the muzzle light slot as a forward work lamp. No extra light or
    // shadow pass; its cone keeps the ship itself out of the bright beam.
    this.muzzle = new T.SpotLight(0xe7edf5, 1300, 240, 0.26, 0.6, 2);
    this.ship.add(this.muzzle);
    this.muzzle.position.set(0, 1, -5);
    this.muzzle.target.position.set(0, 0, -260);
    this.ship.add(this.muzzle.target);
  }
  updateRocks(rocks, time) {
    this.belt.update(
      rocks,
      this.camera.position,
      time,
      this.quality,
      this.settings?.density || 1,
    );
  }
  pulse(from, to, anchored = true) {
    if (anchored) {
      const mount = this.ship.userData.mounts[this.nextMuzzle ? 0 : 1];
      this.nextMuzzle = !this.nextMuzzle;
      mount.getWorldPosition(this.offset);
      from = this.offset;
      this.feel.kick(0.045);
      this.muzzle.intensity = 2100;
    }
    this.mining.pulse(from, to);
  }
  mineHit(
    index,
    from,
    direction,
    destroyed,
    rocks,
    { owner = true, pulse = true, collect = false } = {},
  ) {
    const surface = this.belt.surface(index, from, direction);
    if (pulse) this.pulse(from, surface.point, owner);
    this.mining.hit(surface, {
      destroyed,
      density: this.settings.particles,
      collect,
    });
    const distance = surface.point.distanceTo(this.ship.position),
      attenuation = Math.min(1, 100 / Math.max(1, distance));
    if (owner) this.feel.kick((destroyed ? 0.46 : 0.09) * attenuation);
    this.belt.last = -1;
    return surface;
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
      group.mesh.castShadow = this.settings.shadows && group.lod <= 1;
      group.mesh.receiveShadow = this.settings.shadows && group.lod <= 1;
    }
    this.scene.environmentIntensity = this.settings.reflections;
    this.library.planet.setQuality(this.settings);
    this.ship.userData.lod.autoUpdate = q !== "low";
    this.ship.userData.lod.levels[0].object.visible = q !== "low";
    this.ship.userData.lod.levels[1].object.visible = q === "low";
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
    this.muzzle.intensity =
      1300 + (this.muzzle.intensity - 1300) * Math.exp(-dt * 20);
    this.shieldFlash *= Math.exp(-dt * 10);
    this.shield.material.uniforms.strength.value = this.shieldFlash;
    this.sun.position
      .copy(this.ship.position)
      .addScaledVector(SUN_DIRECTION, 1000);
    this.sun.target.position.copy(this.ship.position);
    this.earthshine.target.position.copy(this.ship.position);
    this.solarDisk.position
      .copy(this.camera.position)
      .addScaledVector(SUN_DIRECTION, 14900);
    this.library.planet.update(time);
    this.station.rotation.z = time * 0.025;
    if (time - this.lastRockUpdate > 1 / (this.quality === "low" ? 15 : 30)) {
      this.updateRocks(rocks, time);
      this.lastRockUpdate = time;
    }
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
    this.mining.update(
      dt,
      this.ship.position,
      this.settings,
      this.renderer.domElement.height,
    );
    this.renderer.info.reset();
    this.fleet.draw(dt);
    this.post.render(this.scene, this.camera);
  }
}
