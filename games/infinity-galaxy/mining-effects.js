import * as T from "./vendor/three.module.min.js";
import { rockMaterial } from "./rock-library.js";
const Z = new T.Vector3(0, 0, 1),
  Y = new T.Vector3(0, 1, 0);
const vertex =
  "attribute float aAlpha;varying float vAlpha;void main(){vAlpha=aAlpha;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}";
export class MiningEffects {
  constructor(scene, library, belt) {
    this.scene = scene;
    this.library = library;
    this.belt = belt;
    this.seed = 48731;
    this.clock = 0;
    this.nextBeam = 0;
    this.seen = new Set();
    this.dummy = new T.Object3D();
    this.temp = new T.Vector3();
    this.normal = new T.Vector3();
    this.matrix = new T.Matrix4();
    this.normalMatrix = new T.Matrix3();
    this.spin = new T.Quaternion();
    this.rootQuaternion = new T.Quaternion();
    this.scale = new T.Vector3();
    this.chunks = Array.from({ length: 192 }, () => ({
      life: 0,
      position: new T.Vector3(),
      velocity: new T.Vector3(),
      quaternion: new T.Quaternion(),
      axis: new T.Vector3(),
      big: false,
      age: 0,
      total: 1,
      size: 0,
      angular: 0,
      family: 0,
      composition: 0,
      part: 0,
    }));
    this.dust = Array.from({ length: 256 }, () => ({
      life: 0,
      age: 0,
      total: 1,
      size: 0,
      expansion: 0,
      alpha: 0,
      position: new T.Vector3(),
      velocity: new T.Vector3(),
    }));
    this.scars = Array.from({ length: 48 }, () => ({
      life: 0,
      age: 0,
      total: 12,
      index: -1,
      size: 0,
      point: new T.Vector3(),
      normal: new T.Vector3(),
    }));
    this.ore = Array.from({ length: 64 }, () => ({
      life: 0,
      age: 0,
      total: 1,
      size: 0,
      start: new T.Vector3(),
      position: new T.Vector3(),
      bend: new T.Vector3(),
    }));
    this.beamPool = Array.from({ length: 16 }, () => ({
      life: 0,
      matrix: new T.Matrix4(),
    }));
    const interiors = library.rocks.map((rock) => {
      const tiled = (texture) => {
        if (!texture) return null;
        const copy = texture.clone();
        copy.wrapS = copy.wrapT = T.RepeatWrapping;
        copy.repeat.set(2.5, 2.5);
        copy.needsUpdate = true;
        return copy;
      };
      const material = new T.MeshStandardMaterial({
        map: tiled(rock.material.map),
        normalMap: tiled(rock.material.normalMap),
        normalScale: new T.Vector2(0.8, 0.8),
        color: 0x8b8982,
        roughness: 1,
        metalness: 0,
        side: T.DoubleSide,
      });
      return material;
    });
    this.fragmentGroups = [];
    for (let family = 0; family < 3; family++)
      for (let composition = 0; composition < 3; composition++)
        for (let part = 0; part < 8; part++) {
          const mesh = new T.InstancedMesh(
            library.rocks[family].fragments[part].geometry,
            [
              rockMaterial(library.rocks[family].material, composition),
              interiors[family],
            ],
            192,
          );
          mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
          mesh.count = 0;
          mesh.frustumCulled = false;
          scene.add(mesh);
          this.fragmentGroups.push({ mesh, count: 0 });
        }
    const beamGeometry = new T.CylinderGeometry(0.045, 0.045, 1, 8);
    this.beamAlpha = new Float32Array(16);
    beamGeometry.setAttribute(
      "aAlpha",
      new T.InstancedBufferAttribute(this.beamAlpha, 1),
    );
    this.beams = new T.InstancedMesh(
      beamGeometry,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        vertexShader: vertex,
        fragmentShader:
          "varying float vAlpha;void main(){gl_FragColor=vec4(vec3(1.5,2.7,2.5),vAlpha);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
      }),
      16,
    );
    this.beams.frustumCulled = false;
    scene.add(this.beams);
    this.dustPositions = new Float32Array(256 * 3);
    this.dustSizes = new Float32Array(256);
    this.dustAlpha = new Float32Array(256);
    const dustGeometry = new T.BufferGeometry();
    dustGeometry.setAttribute(
      "position",
      new T.BufferAttribute(this.dustPositions, 3),
    );
    dustGeometry.setAttribute(
      "aSize",
      new T.BufferAttribute(this.dustSizes, 1),
    );
    dustGeometry.setAttribute(
      "aAlpha",
      new T.BufferAttribute(this.dustAlpha, 1),
    );
    this.dustMesh = new T.Points(
      dustGeometry,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { height: { value: 1080 } },
        vertexShader:
          "attribute float aSize;attribute float aAlpha;varying float vAlpha;uniform float height;void main(){vAlpha=aAlpha;vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(aSize*height*projectionMatrix[1][1]/max(1.,-p.z),1.,160.);gl_Position=projectionMatrix*p;}",
        fragmentShader:
          "varying float vAlpha;float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float noise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),u.x),u.y);}void main(){vec2 p=gl_PointCoord*2.-1.;float r=dot(p,p);if(r>1.)discard;float cloud=.5+.35*noise(p*3.)+.15*noise(p*8.);gl_FragColor=vec4(vec3(.26,.245,.22),pow(1.-r,2.5)*vAlpha*cloud);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
      }),
    );
    this.dustMesh.frustumCulled = false;
    scene.add(this.dustMesh);
    const scarGeometry = new T.PlaneGeometry(1, 1);
    this.scarHeat = new Float32Array(48);
    this.scarAlpha = new Float32Array(48);
    scarGeometry.setAttribute(
      "aHeat",
      new T.InstancedBufferAttribute(this.scarHeat, 1),
    );
    scarGeometry.setAttribute(
      "aAlpha",
      new T.InstancedBufferAttribute(this.scarAlpha, 1),
    );
    this.scarMesh = new T.InstancedMesh(
      scarGeometry,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
        vertexShader:
          "attribute float aHeat;attribute float aAlpha;varying vec2 v;varying float heat;varying float alpha;void main(){v=uv;heat=aHeat;alpha=aAlpha;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}",
        fragmentShader:
          "varying vec2 v;varying float heat;varying float alpha;void main(){vec2 p=v*2.-1.;float r=length(p);float angle=atan(p.y,p.x);float edge=.7+.10*sin(angle*7.)+.07*cos(angle*13.);float mask=1.-smoothstep(edge-.2,edge,r);float cracks=pow(abs(sin(angle*4.+r*6.)),35.)*(1.-smoothstep(.3,.96,r));float opacity=max(mask*.7,cracks*.42)*alpha;vec3 c=vec3(.022,.018,.014)+vec3(3.,.6,.08)*heat*exp(-r*r*35.);gl_FragColor=vec4(c,opacity);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
      }),
      48,
    );
    this.scarMesh.frustumCulled = false;
    scene.add(this.scarMesh);
    this.oreMesh = new T.InstancedMesh(
      library.rocks[1].fragments[6].geometry,
      new T.MeshStandardMaterial({
        color: 0xc7a56b,
        metalness: 0.65,
        roughness: 0.42,
      }),
      64,
    );
    this.oreMesh.frustumCulled = false;
    scene.add(this.oreMesh);
    this.light = new T.PointLight(0xffbd83, 0, 55, 2);
    scene.add(this.light);
    this.lightLife = 0;
    this.lightPower = 0;
    this.stats = { chunks: 0, dust: 0, scars: 0, ore: 0, beams: 0 };
  }
  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  direction(target) {
    return target
      .set(this.random() - 0.5, this.random() - 0.5, this.random() - 0.5)
      .normalize();
  }
  acquire(pool, replace = true) {
    const free = pool.find((p) => p.life <= 0);
    if (free) return free;
    if (!replace) return null;
    return pool.reduce((a, b) => (a.life < b.life ? a : b));
  }
  acceptEvent(key) {
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    if (this.seen.size > 128) this.seen.delete(this.seen.values().next().value);
    return true;
  }
  reset() {
    for (const pool of [
      this.chunks,
      this.dust,
      this.scars,
      this.ore,
      this.beamPool,
    ])
      for (const p of pool) p.life = 0;
    this.seen.clear();
    this.lightLife = 0;
    this.light.intensity = 0;
  }
  pulse(from, to) {
    const p = this.beamPool[this.nextBeam++ % 16],
      direction = this.temp.copy(to).sub(from),
      length = direction.length();
    this.dummy.position.copy(from).addScaledVector(direction, 0.5);
    this.dummy.quaternion.setFromUnitVectors(Y, direction.normalize());
    this.dummy.scale.set(1, length, 1);
    this.dummy.updateMatrix();
    p.matrix.copy(this.dummy.matrix);
    p.life = 0.085;
  }
  chunk(info, part, big) {
    const p = this.acquire(this.chunks, big);
    if (!p) return;
    p.family = info.family;
    p.composition = info.composition;
    p.part = part;
    p.big = big;
    p.age = 0;
    p.total = p.life = big
      ? 3.2 + this.random() * 0.7
      : 0.65 + this.random() * 0.45;
    p.size = big ? info.radius : info.radius * (0.045 + this.random() * 0.055);
    if (big) {
      p.position
        .copy(this.library.rocks[info.family].fragments[part].origin)
        .applyMatrix4(info.matrix);
      p.quaternion.copy(this.rootQuaternion);
      this.temp.copy(p.position).sub(info.center).normalize();
      p.velocity
        .copy(this.temp)
        .multiplyScalar(info.radius * (1.6 + this.random()))
        .addScaledVector(info.normal, info.radius * 0.35);
    } else {
      p.position.copy(info.point).addScaledVector(info.normal, 0.05);
      this.direction(p.velocity)
        .addScaledVector(info.normal, 1.5)
        .normalize()
        .multiplyScalar(5 + this.random() * 11);
      p.quaternion.setFromEuler(
        new T.Euler(this.random() * 6, this.random() * 6, this.random() * 6),
      );
    }
    this.direction(p.axis);
    p.angular = (big ? 0.5 : 3) + this.random() * (big ? 1.2 : 5);
  }
  hit(info, { destroyed = false, density = 1, collect = false } = {}) {
    info.matrix.decompose(this.temp, this.rootQuaternion, this.scale);
    if (destroyed) {
      for (let part = 0; part < 8; part++) this.chunk(info, part, true);
      for (const scar of this.scars)
        if (scar.index === info.index) scar.life = 0;
    } else {
      const scar = this.acquire(this.scars);
      scar.index = info.index;
      scar.point.copy(info.localPoint);
      scar.normal.copy(info.localNormal);
      scar.size = info.radius * (0.18 + this.random() * 0.06);
      scar.total = scar.life = 12;
      scar.age = 0;
    }
    for (let i = 0; i < Math.round((destroyed ? 12 : 4) * density); i++)
      this.chunk(info, Math.floor(this.random() * 8), false);
    for (let i = 0; i < Math.round((destroyed ? 28 : 6) * density); i++) {
      const p = this.acquire(this.dust);
      p.position.copy(destroyed ? info.center : info.point);
      if (destroyed)
        p.position.addScaledVector(
          this.direction(this.temp),
          info.radius * 0.24 * this.random(),
        );
      this.direction(p.velocity)
        .addScaledVector(info.normal, destroyed ? 0.25 : 1.5)
        .normalize()
        .multiplyScalar(
          destroyed
            ? info.radius * (0.5 + this.random() * 0.8)
            : 2 + this.random() * 4,
        );
      p.total = p.life = destroyed
        ? 1.9 + this.random() * 0.7
        : 0.5 + this.random() * 0.25;
      p.age = 0;
      p.size = info.radius * (destroyed ? 0.2 : 0.035);
      p.expansion = info.radius * (destroyed ? 1.1 : 0.14);
      p.alpha = destroyed ? 0.2 : 0.16;
    }
    if (collect && destroyed)
      for (let i = 0; i < Math.round(7 * density); i++) {
        const p = this.acquire(this.ore);
        p.start
          .copy(info.center)
          .addScaledVector(this.direction(this.temp), info.radius * 0.35);
        p.position.copy(p.start);
        p.bend
          .copy(p.start)
          .addScaledVector(this.direction(this.temp), 8 + info.radius);
        p.size = info.radius * (0.06 + this.random() * 0.04);
        p.total = p.life = 0.8 + this.random() * 0.45;
        p.age = 0;
      }
    this.light.position.copy(info.point).addScaledVector(info.normal, 0.3);
    this.lightLife = destroyed ? 0.16 : 0.075;
    this.lightPower = destroyed ? 85 : 25;
  }
  update(dt, ship, settings, height) {
    this.clock += dt;
    for (const g of this.fragmentGroups) g.count = 0;
    let activeChunks = 0;
    for (const p of this.chunks) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.age += dt;
      if (p.life <= 0) continue;
      p.position.addScaledVector(p.velocity, dt);
      p.velocity.multiplyScalar(Math.exp(-dt * 0.07));
      this.spin.setFromAxisAngle(p.axis, p.angular * dt);
      p.quaternion.multiply(this.spin);
      this.dummy.position.copy(p.position);
      this.dummy.quaternion.copy(p.quaternion);
      this.dummy.scale.setScalar(
        p.size * Math.min(1, p.life / (p.big ? 0.6 : 0.22)),
      );
      this.dummy.updateMatrix();
      const group =
        this.fragmentGroups[(p.family * 3 + p.composition) * 8 + p.part];
      group.mesh.setMatrixAt(group.count++, this.dummy.matrix);
      activeChunks++;
    }
    for (const g of this.fragmentGroups) {
      g.mesh.count = g.count;
      g.mesh.instanceMatrix.needsUpdate = true;
    }
    let dustCount = 0;
    for (let i = 0; i < this.dust.length; i++) {
      const p = this.dust[i];
      p.life = Math.max(0, p.life - dt);
      p.age += dt;
      const t = Math.min(1, p.age / (p.total || 1));
      if (p.life > 0) {
        p.position.addScaledVector(p.velocity, dt);
        dustCount++;
      }
      p.position.toArray(this.dustPositions, i * 3);
      this.dustSizes[i] = p.life > 0 ? p.size + p.expansion * t : 0;
      this.dustAlpha[i] =
        p.life > 0
          ? p.alpha *
            Math.sin((Math.min(1, t * 8) * Math.PI) / 2) *
            (1 - t) ** 1.7
          : 0;
    }
    for (const name of ["position", "aSize", "aAlpha"])
      this.dustMesh.geometry.attributes[name].needsUpdate = true;
    this.dustMesh.material.uniforms.height.value = height;
    let scarCount = 0;
    for (let i = 0; i < this.scars.length; i++) {
      const p = this.scars[i];
      p.life = Math.max(0, p.life - dt);
      p.age += dt;
      if (this.belt.rocks[p.index * 8 + 4] <= 0) p.life = 0;
      if (p.life > 0) {
        const matrix = this.belt.matrixFor(p.index, this.matrix);
        this.normal
          .copy(p.normal)
          .applyNormalMatrix(this.normalMatrix.getNormalMatrix(matrix));
        this.dummy.position
          .copy(p.point)
          .applyMatrix4(matrix)
          .addScaledVector(
            this.normal,
            this.belt.rocks[p.index * 8 + 3] * 0.003,
          );
        this.dummy.quaternion.setFromUnitVectors(Z, this.normal);
        this.dummy.scale.setScalar(p.size);
        scarCount++;
      } else this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.scarMesh.setMatrixAt(i, this.dummy.matrix);
      this.scarHeat[i] = p.life > 0 ? Math.exp(-p.age * 12) : 0;
      this.scarAlpha[i] = p.life > 0 ? Math.min(1, p.life / 1.5) : 0;
    }
    this.scarMesh.instanceMatrix.needsUpdate = true;
    this.scarMesh.geometry.attributes.aHeat.needsUpdate = true;
    this.scarMesh.geometry.attributes.aAlpha.needsUpdate = true;
    let oreCount = 0;
    for (let i = 0; i < this.ore.length; i++) {
      const p = this.ore[i];
      p.life = Math.max(0, p.life - dt);
      p.age += dt;
      if (p.life > 0) {
        const t = 1 - (1 - Math.min(1, p.age / p.total)) ** 2;
        this.dummy.position
          .copy(p.start)
          .multiplyScalar((1 - t) ** 2)
          .addScaledVector(p.bend, 2 * (1 - t) * t)
          .addScaledVector(ship, t * t);
        this.dummy.rotation.set(this.clock * 3 + i, this.clock * 2 + i, 0);
        this.dummy.scale.setScalar(p.size * Math.min(1, p.life / 0.12));
        oreCount++;
      } else this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.oreMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.oreMesh.instanceMatrix.needsUpdate = true;
    let beamCount = 0;
    for (let i = 0; i < this.beamPool.length; i++) {
      const p = this.beamPool[i];
      p.life = Math.max(0, p.life - dt);
      this.beams.setMatrixAt(i, p.matrix);
      this.beamAlpha[i] = (p.life / 0.085) * 0.85;
      if (p.life > 0) beamCount++;
    }
    this.beams.instanceMatrix.needsUpdate = true;
    this.beams.geometry.attributes.aAlpha.needsUpdate = true;
    this.lightLife = Math.max(0, this.lightLife - dt);
    this.light.intensity = settings.shadows
      ? this.lightPower * Math.min(1, this.lightLife / 0.075)
      : 0;
    this.stats = {
      chunks: activeChunks,
      dust: dustCount,
      scars: scarCount,
      ore: oreCount,
      beams: beamCount,
    };
  }
}
