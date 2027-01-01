import * as T from "./vendor/three.module.min.js";
// One distant star shared by material shading, shadows and the visible disk.
export const SUN_DIRECTION = new T.Vector3(-0.72, 0.5, -0.48).normalize();
export const HAVEN_POSITION = new T.Vector3(2800, 680, -6200);
export const MOON_POSITION = new T.Vector3(-5800, 1600, -9000);
export const PLANET_RADIUS = 1650;
export const LIGHTING = Object.freeze({
  exposure: 1,
  sunlight: 3,
  ambient: 0.2,
  earthshine: 0.16,
  sky: 0.065,
});
export function createSun() {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    vertexShader:
      "varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec2 v;void main(){float r=length(v);float disk=1.-smoothstep(.455,.475,r);float corona=exp(-r*9.)*.08;float alpha=max(disk,corona);gl_FragColor=vec4(vec3(24.,22.5,20.)*disk+vec3(1.,.8,.6)*corona,alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  // 0.53-degree disk, tiny corona, one background draw and no flare pass.
  const mesh = new T.Mesh(new T.PlaneGeometry(298, 298), material);
  mesh.quaternion.setFromUnitVectors(
    new T.Vector3(0, 0, 1),
    SUN_DIRECTION.clone().negate(),
  );
  mesh.renderOrder = -1000;
  mesh.frustumCulled = false;
  return mesh;
}
