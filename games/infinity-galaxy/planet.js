import * as T from "./vendor/three.module.min.js";
export async function createHaven() {
  const load = new T.TextureLoader(),
    [day, clouds, night] = await Promise.all(
      ["haven-day.jpg", "haven-clouds.jpg", "haven-night.jpg"].map((f) =>
        load.loadAsync(`./assets/${f}`),
      ),
    );
  day.colorSpace = night.colorSpace = T.SRGBColorSpace;
  const group = new T.Group();
  group.position.set(2800, 680, -6200);
  const uniforms = {
    day: { value: day },
    clouds: { value: clouds },
    night: { value: night },
    time: { value: 0 },
    sun: { value: new T.Vector3(-600, 400, 600).normalize() },
  };
  const surface = new T.Mesh(
    new T.SphereGeometry(1650, 96, 64),
    new T.ShaderMaterial({
      uniforms,
      vertexShader:
        "varying vec2 v;varying vec3 n;void main(){v=uv;n=mat3(modelMatrix)*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `varying vec2 v;varying vec3 n;uniform sampler2D day;uniform sampler2D clouds;uniform sampler2D night;uniform vec3 sun;uniform float time;void main(){float mu=dot(normalize(n),sun);vec3 terrain=texture2D(day,v).rgb;float cloud=texture2D(clouds,vec2(v.x+time*.0003,v.y)).r;terrain=mix(vec3(dot(terrain,vec3(.2126,.7152,.0722))),terrain,.82);float cloudShadow=texture2D(clouds,vec2(v.x+time*.0003+.002,v.y+.001)).r;vec3 base=mix(terrain*(1.-cloudShadow*.12),vec3(.8),smoothstep(.16,.85,cloud)*.85);vec3 c=base*(max(mu,0.)*1.8+.012);c+=texture2D(night,v).rgb*.16*(1.-smoothstep(-.12,.05,mu));gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
    }),
  );
  group.add(surface);
  const atmosphere = new T.Mesh(
    new T.SphereGeometry(1680, 64, 48),
    new T.ShaderMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.BackSide,
      uniforms: { sun: uniforms.sun },
      vertexShader:
        "varying vec3 n;varying vec3 eye;varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;n=normalize(mat3(modelMatrix)*normal);eye=normalize(cameraPosition-p.xyz);gl_Position=projectionMatrix*viewMatrix*p;}",
      fragmentShader: `varying vec3 n;varying vec3 eye;varying vec3 w;uniform vec3 sun;void main(){float limb=pow(1.-abs(dot(normalize(n),normalize(eye))),3.5);float illumination=smoothstep(-.25,.3,dot(normalize(n),sun));float phase=.75*(1.+pow(dot(normalize(eye),sun),2.));vec3 rayleigh=vec3(.16,.38,.68);gl_FragColor=vec4(rayleigh*phase,limb*illumination*.38);}`,
    }),
  );
  group.add(atmosphere);
  const ring = new T.Mesh(
    new T.RingGeometry(2050, 2600, 128),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms: { sun: uniforms.sun, center: { value: group.position } },
      vertexShader:
        "varying float r;varying vec3 p;void main(){r=length(position.xy);p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}",
      fragmentShader:
        "varying float r;varying vec3 p;uniform vec3 sun;uniform vec3 center;void main(){float u=(r-2050.)/550.;float band=.45+.17*sin(r*.19)+.12*sin(r*.061);float gap=1.-smoothstep(65.,82.,abs(r-2330.));float alpha=band*smoothstep(0.,.05,u)*(1.-smoothstep(.93,1.,u))*(1.-gap*.8);vec3 v=p-center;float t=-dot(v,sun);float shadow=t>0.&&dot(v,v)-t*t<1650.*1650.? .08:1.;gl_FragColor=vec4(vec3(.42,.39,.33)*shadow,alpha*.42);}",
    }),
  );
  ring.rotation.x = 1.15;
  ring.rotation.y = 0.2;
  group.add(ring);
  return { group, surface, atmosphere, ring };
}
