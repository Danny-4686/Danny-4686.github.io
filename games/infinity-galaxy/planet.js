import * as T from "./vendor/three.module.min.js";
import {
  SUN_DIRECTION,
  HAVEN_POSITION,
  MOON_POSITION,
  PLANET_RADIUS,
} from "./lighting.js";
const vertexShader = `varying vec2 v;varying vec3 n;varying vec3 p;void main(){v=uv;vec4 world=modelMatrix*vec4(position,1.);p=world.xyz;n=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*world;}`;
const output = `#include <tonemapping_fragment>
#include <colorspace_fragment>`;
export async function createHaven() {
  const loader = new T.TextureLoader();
  const [day, clouds, night, moonMap] = await Promise.all(
    [
      "haven-day.jpg",
      "haven-clouds.jpg",
      "haven-night.jpg",
      "haven-moon.jpg",
    ].map((f) => loader.loadAsync(`./assets/${f}`)),
  );
  return buildHaven({ day, clouds, night, moonMap });
}
export function buildHaven({ day, clouds, night, moonMap }) {
  day.colorSpace = night.colorSpace = moonMap.colorSpace = T.SRGBColorSpace;
  for (const map of [day, clouds, night, moonMap]) {
    map.wrapS = T.RepeatWrapping;
    map.anisotropy = 4;
  }
  const group = new T.Group();
  group.position.copy(HAVEN_POSITION);
  const uniforms = {
    day: { value: day },
    clouds: { value: clouds },
    night: { value: night },
    time: { value: 0 },
    sun: { value: SUN_DIRECTION.clone() },
    layered: { value: 1 },
    atmosphere: { value: 1 },
  };
  const hero = new T.SphereGeometry(PLANET_RADIUS, 96, 64),
    simple = new T.SphereGeometry(PLANET_RADIUS, 48, 32),
    shell = new T.SphereGeometry(PLANET_RADIUS, 64, 40);
  const surface = new T.Mesh(
    hero,
    new T.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader: `varying vec2 v;varying vec3 n;varying vec3 p;
uniform sampler2D day;uniform sampler2D clouds;uniform sampler2D night;uniform vec3 sun;uniform float time;uniform float layered;uniform float atmosphere;
void main(){vec3 N=normalize(n),V=normalize(cameraPosition-p);float mu=dot(N,sun),nv=max(dot(N,V),.001);
vec3 terrain=texture2D(day,v).rgb;float lum=dot(terrain,vec3(.2126,.7152,.0722));float ocean=smoothstep(.012,.065,terrain.b-max(terrain.r,terrain.g))*(1.-smoothstep(.18,.45,lum));
terrain=mix(vec3(lum),terrain,.72);terrain=mix(terrain,vec3(.009,.031,.064),ocean*.75);
vec2 cloudUV=vec2(v.x+time*.000025,v.y);float cover=smoothstep(.12,.8,texture2D(clouds,cloudUV).r);vec3 tangent=normalize(vec3(N.z,0.,-N.x)+vec3(.00001,0.,0.));vec3 bitangent=cross(N,tangent);vec2 castOffset=vec2(dot(sun,tangent),dot(sun,bitangent))*.0012/max(mu,.18);float shadow=smoothstep(.12,.8,texture2D(clouds,cloudUV+castOffset).r)*.23;
vec3 albedo=mix(terrain,vec3(.65),cover*(1.-layered));float daylight=max(mu,0.);vec3 color=albedo*(1.-shadow)*daylight*1.65*vec3(1.,.96,.89);
vec3 H=sun+V;H*=inversesqrt(max(dot(H,H),.00000001));float nh=max(dot(N,H),0.),vh=max(dot(V,H),0.);float a2=.0081;float d=a2/(3.141593*pow(nh*nh*(a2-1.)+1.,2.));
float fresnel=.02+.98*pow(1.-vh,5.);float visibility=1./max(4.*(nv*.91+.09)*(daylight*.91+.09),.001);
color+=vec3(1.,.96,.88)*min(4.,d*fresnel*visibility)*daylight*ocean*(1.-cover*.9);color+=terrain*.002;
color+=texture2D(night,v).rgb*.34*(1.-smoothstep(-.12,.04,mu))*(1.-cover*.85);
float path=pow(1.-nv,3.);float lit=smoothstep(-.13,.2,mu);vec3 haze=mix(vec3(.55,.16,.045),vec3(.055,.22,.46),smoothstep(-.04,.22,mu));
color=color*exp(-vec3(.3,.16,.07)*path*atmosphere)+haze*path*lit*.42*atmosphere;
gl_FragColor=vec4(color,1.);
${output}
}`,
    }),
  );
  group.add(surface);
  const cloudLayer = new T.Mesh(
    shell,
    new T.ShaderMaterial({
      uniforms,
      vertexShader,
      transparent: true,
      depthWrite: false,
      fragmentShader: `varying vec2 v;varying vec3 n;varying vec3 p;uniform sampler2D clouds;uniform vec3 sun;uniform float time;
void main(){vec3 N=normalize(n);float mu=dot(N,sun);float cover=smoothstep(.12,.8,texture2D(clouds,vec2(v.x+time*.000025,v.y)).r);float daylight=max(mu,0.);
vec3 warm=mix(vec3(.45,.18,.08),vec3(1.,.98,.94),smoothstep(-.04,.22,mu));vec3 color=warm*(daylight*1.8+.003);gl_FragColor=vec4(color,cover*.9);
${output}
}`,
    }),
  );
  cloudLayer.scale.setScalar(1.0065);
  cloudLayer.renderOrder = 1;
  group.add(cloudLayer);
  const atmosphere = new T.Mesh(
    shell,
    new T.ShaderMaterial({
      uniforms,
      vertexShader,
      transparent: true,
      depthWrite: false,
      fragmentShader: `varying vec3 n;varying vec3 p;uniform vec3 sun;
void main(){vec3 N=normalize(n),V=normalize(cameraPosition-p);float mu=dot(N,sun);float limb=pow(1.-max(dot(N,V),0.),5.);float light=smoothstep(-.14,.22,mu);float phase=.75*(1.+pow(dot(V,sun),2.));
vec3 color=mix(vec3(.6,.19,.055),vec3(.075,.27,.63),smoothstep(-.03,.23,mu));gl_FragColor=vec4(color*phase*1.4,limb*light*.62);
${output}
}`,
    }),
  );
  atmosphere.scale.setScalar(1.018);
  atmosphere.renderOrder = 2;
  group.add(atmosphere);
  const moon = new T.Mesh(
    new T.SphereGeometry(390, 48, 32),
    new T.ShaderMaterial({
      uniforms: { map: { value: moonMap }, sun: uniforms.sun },
      vertexShader,
      fragmentShader: `varying vec2 v;varying vec3 n;varying vec3 p;uniform sampler2D map;uniform vec3 sun;
void main(){vec3 N=normalize(n),V=normalize(cameraPosition-p);float mu=max(dot(N,sun),0.),nv=max(dot(N,V),.001);vec3 albedo=texture2D(map,v).rgb;float lum=dot(albedo,vec3(.2126,.7152,.0722));albedo=mix(vec3(lum),albedo,.25);
// Lommel-Seeliger approximation for a rough airless body.
float light=mu/(mu+nv+.001);gl_FragColor=vec4(albedo*(light*1.35+.003),1.);
${output}
}`,
    }),
  );
  moon.position.copy(MOON_POSITION).sub(HAVEN_POSITION);
  moon.rotation.set(0.15, 0.6, 0.03);
  group.add(moon);
  return {
    group,
    surface,
    atmosphere,
    cloudLayer,
    moon,
    uniforms,
    setQuality(settings) {
      const low = !settings.atmosphere;
      surface.geometry = low ? simple : hero;
      cloudLayer.visible = !low;
      atmosphere.visible = !low;
      uniforms.layered.value = low ? 0 : 1;
      uniforms.atmosphere.value = low ? 0 : 1;
    },
    update(time) {
      surface.rotation.y = time * 0.00006;
      cloudLayer.rotation.y = surface.rotation.y;
      uniforms.time.value = time;
    },
  };
}
