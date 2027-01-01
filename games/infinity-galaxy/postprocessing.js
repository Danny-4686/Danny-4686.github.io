import * as T from "./vendor/three.module.min.js";
const vertexShader =
  "varying vec2 uvScreen;void main(){uvScreen=uv;gl_Position=vec4(position.xy,0.,1.);}";
// A bounded two-pass bloom at quarter resolution. UI remains outside this pipeline.
export class PostProcessing {
  constructor(renderer) {
    this.renderer = renderer;
    this.supported = renderer.extensions.has("EXT_color_buffer_float");
    this.enabled = false;
    this.scene = new T.Scene();
    this.camera = new T.Camera();
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2));
    this.scene.add(this.quad);
    this.blur = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        source: { value: null },
        direction: { value: new T.Vector2() },
        threshold: { value: 1 },
      },
      vertexShader,
      fragmentShader: `varying vec2 uvScreen;uniform sampler2D source;uniform vec2 direction;uniform float threshold;vec3 sampleLight(vec2 uv){vec3 c=texture2D(source,uv).rgb;return c*max(0.,1.-threshold/max(max(c.r,c.g),max(c.b,.001)));}void main(){vec3 c=sampleLight(uvScreen)*.227027;c+=(sampleLight(uvScreen+direction*1.384615)+sampleLight(uvScreen-direction*1.384615))*.316216;c+=(sampleLight(uvScreen+direction*3.230769)+sampleLight(uvScreen-direction*3.230769))*.070270;gl_FragColor=vec4(c,1.);}`,
    });
    this.composite = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        source: { value: null },
        bloom: { value: null },
        strength: { value: 0.28 },
      },
      vertexShader,
      fragmentShader: `varying vec2 uvScreen;uniform sampler2D source;uniform sampler2D bloom;uniform float strength;void main(){vec3 c=texture2D(source,uvScreen).rgb+texture2D(bloom,uvScreen).rgb*strength;c*=1.1;c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);c=pow(c,vec3(1./2.2));gl_FragColor=vec4(c,1.);}`,
    });
  }
  resize(width, height) {
    if (!this.supported) return;
    if (
      this.enabled &&
      this.main?.width === width &&
      this.main?.height === height
    )
      return;
    this.main?.dispose();
    this.a?.dispose();
    this.b?.dispose();
    if (!this.enabled) {
      this.main = this.a = this.b = null;
      return;
    }
    const target = (w, h) =>
      new T.WebGLRenderTarget(w, h, {
        type: T.HalfFloatType,
        depthBuffer: true,
      });
    this.main = target(width, height);
    this.main.samples = this.renderer.getContextAttributes().antialias ? 4 : 0;
    this.a = target(Math.max(1, width >> 2), Math.max(1, height >> 2));
    this.b = this.a.clone();
  }
  render(scene, camera) {
    const r = this.renderer;
    if (!this.enabled || !this.supported || !this.main) {
      r.render(scene, camera);
      return;
    }
    r.setRenderTarget(this.main);
    r.render(scene, camera);
    this.quad.material = this.blur;
    this.blur.uniforms.source.value = this.main.texture;
    this.blur.uniforms.direction.value.set(1 / this.a.width, 0);
    this.blur.uniforms.threshold.value = 1.15;
    r.setRenderTarget(this.a);
    r.render(this.scene, this.camera);
    this.blur.uniforms.source.value = this.a.texture;
    this.blur.uniforms.direction.value.set(0, 1 / this.a.height);
    this.blur.uniforms.threshold.value = 0;
    r.setRenderTarget(this.b);
    r.render(this.scene, this.camera);
    this.quad.material = this.composite;
    this.composite.uniforms.source.value = this.main.texture;
    this.composite.uniforms.bloom.value = this.b.texture;
    r.setRenderTarget(null);
    r.render(this.scene, this.camera);
  }
}
