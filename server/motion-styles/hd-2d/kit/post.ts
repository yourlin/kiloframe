// 后期链（渲染时，按帧确定）：超采样渲染（MSAA + 深度）→ 物理景深 + 移轴（同一个带符号的弥散圈）→ 泛光 → 暗角/调色 → ACES 色调映射 → 缩到输出尺寸。
// 和原版 post_ts.js 的参数一一对应：dof.focus / aper / maxCoc / tiltAmt / tiltC / tiltW / tiltF，bloom.strength / radius / threshold，vig.amt / warm / contrast / sat / fade。
import * as THREE from "three";

/** 每帧可调的后期参数（HD2DStage 每帧先重置成默认值，再交给布景的 update 改） */
export type PostParams = {
  /** 对焦距离（米）：一般 = cam.position.distanceTo(主体 + 0.7 m) */
  focus: number;
  /** 光圈（像素·米）：越大越糊；大全景 380~520，中景 300，贴近 140~170 */
  aper: number;
  /** 最大弥散圈（输出像素），默认 22；开移轴时至少 24 */
  maxCoc: number;
  /** 移轴：模糊量（像素，默认 17，0 = 关）、清晰带中心（屏幕高度 0 底 ~ 1 顶）、半宽、羽化 */
  tiltAmt: number;
  tiltC: number;
  tiltW: number;
  tiltF: number;
  /** 清晰带跟随的世界坐标点（设了就自动投影算 tiltC，限制在 .2~.8）；null 用 tiltC */
  tiltTarget: THREE.Vector3 | null;
  bloom: { strength: number; radius: number; threshold: number };
  vig: { amt: number; warm: number; contrast: number; sat: number; fade: number };
  exposure: number;
};
export const POST_DEFAULTS = (): PostParams => ({
  focus: 20, aper: 300, maxCoc: 22, tiltAmt: 17, tiltC: 0.45, tiltW: 0.075, tiltF: 0.3, tiltTarget: null,
  bloom: { strength: 0.55, radius: 0.75, threshold: 0.85 },
  vig: { amt: 0.62, warm: 0.1, contrast: 0.2, sat: 1.05, fade: 1 },
  exposure: 1.15,
});

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const cocFS = `
  #include <packing>
  varying vec2 vUv; uniform sampler2D tColor, tDepth; uniform float focus, aper, maxCoc, near, far, tiltAmt, tiltC, tiltW, tiltF;
  void main(){
    float d = texture2D(tDepth, vUv).x;
    float z = -perspectiveDepthToViewZ(d, near, far);
    float c = clamp(aper * (1.0/focus - 1.0/z), -maxCoc, maxCoc);
    float dy = vUv.y - tiltC, tc = min(maxCoc, tiltAmt * smoothstep(tiltW, tiltW + tiltF, abs(dy)));
    if (tc > abs(c)) c = dy > 0. ? tc : -tc;
    gl_FragColor = vec4(texture2D(tColor, vUv).rgb, c);
  }`;
const gatherFS = `
  varying vec2 vUv; uniform sampler2D tIn; uniform vec2 res; uniform float maxCoc;
  void main(){
    vec4 c0 = texture2D(tIn, vUv); float a0 = abs(c0.a);
    if (maxCoc < .5) { gl_FragColor = vec4(c0.rgb, 1.); return; }
    vec3 acc = c0.rgb / (a0*a0 + 1.); float wsum = 1. / (a0*a0 + 1.);
    const int N = 96;
    for (int i = 0; i < N; i++) {
      float r = maxCoc * sqrt((float(i) + .5) / float(N));
      float th = float(i) * 2.39996;
      vec2 off = vec2(cos(th), sin(th)) * r / res;
      vec4 s = texture2D(tIn, vUv + off);
      float sa = abs(s.a);
      if (s.a > c0.a) sa = min(sa, max(a0, 0.));
      float w = smoothstep(r - 1.5, r + .5, sa) / (sa*sa + 1.);
      acc += s.rgb * w; wsum += w;
    }
    gl_FragColor = vec4(acc / wsum, 1.);
  }`;
const brightFS = `
  varying vec2 vUv; uniform sampler2D tIn; uniform float threshold; uniform vec2 texel;
  void main(){
    vec3 c = .25 * (texture2D(tIn, vUv + texel * vec2(-.5,-.5)).rgb + texture2D(tIn, vUv + texel * vec2(.5,-.5)).rgb + texture2D(tIn, vUv + texel * vec2(-.5,.5)).rgb + texture2D(tIn, vUv + texel * vec2(.5,.5)).rgb);
    float l = dot(c, vec3(.299, .587, .114));
    gl_FragColor = vec4(c * smoothstep(threshold, threshold + .01, l), 1.);
  }`;
const blurFS = (R: number) => `
  varying vec2 vUv; uniform sampler2D tIn; uniform vec2 dir; uniform vec2 texel;
  float g(float x, float s){ return .39894 * exp(-.5 * x * x / (s * s)) / s; }
  void main(){
    float s = ${R.toFixed(1)}; float ws = g(0., s); vec3 acc = texture2D(tIn, vUv).rgb * ws;
    for (int i = 1; i < ${R}; i++) { float x = float(i); float w = g(x, s); vec2 o = dir * texel * x;
      acc += (texture2D(tIn, vUv + o).rgb + texture2D(tIn, vUv - o).rgb) * w; ws += 2. * w; }
    gl_FragColor = vec4(acc / ws, 1.);
  }`;
const finalFS = `
  varying vec2 vUv; uniform sampler2D tIn, b0, b1, b2, b3, b4; uniform float strength, radius, amt, fade, warm, contrast, sat, aspect; uniform vec2 otexel;
  float lf(float f){ return mix(f, 1.2 - f, radius); }
  void main(){
    vec2 o = otexel * .25;
    vec3 c = .25 * (texture2D(tIn, vUv + vec2(-o.x,-o.y)).rgb + texture2D(tIn, vUv + vec2(o.x,-o.y)).rgb + texture2D(tIn, vUv + vec2(-o.x,o.y)).rgb + texture2D(tIn, vUv + vec2(o.x,o.y)).rgb);
    vec3 bl = lf(1.) * texture2D(b0, vUv).rgb + lf(.8) * texture2D(b1, vUv).rgb + lf(.6) * texture2D(b2, vUv).rgb + lf(.4) * texture2D(b3, vUv).rgb + lf(.2) * texture2D(b4, vUv).rgb;
    c += bl * strength;
    vec2 d = vUv - .5; if (aspect >= 1.) d.x *= 1.25; else d.y *= 1.25;
    float v = 1. - amt * smoothstep(.25, .85, length(d));
    c *= v * fade; c *= mix(vec3(1.), vec3(1.06, 1., .9), warm);
    float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, sat);
    c = c * (1. + contrast) / (1. + contrast * c / (c + .6));
    gl_FragColor = vec4(max(c, 0.), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    gl_FragColor.rgb += (n - .5) / 255.;
  }`;

const quad = (fs: string, uniforms: Record<string, THREE.IUniform>) => {
  const m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false });
  const me = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  me.frustumCulled = false;
  return { m, me };
};

export type Post = {
  /** 渲染一帧到画布：scene + cam，参数 p */
  render: (scene: THREE.Scene, cam: THREE.PerspectiveCamera, p: PostParams) => void;
  dispose: () => void;
};
/** 建后期链。outW/outH = 画布像素；ssaa 内部超采样倍数（默认 1.5）；msaa 多重采样数（默认 4） */
export function makePost(gl: THREE.WebGLRenderer, outW: number, outH: number, o: { ssaa?: number; msaa?: number } = {}): Post {
  const s = o.ssaa ?? 1.5;
  const W = Math.round(outW * s);
  const H = Math.round(outH * s);
  const HF = THREE.HalfFloatType;
  const rt = new THREE.WebGLRenderTarget(W, H, { samples: o.msaa ?? 4, type: HF, depthTexture: new THREE.DepthTexture(W, H, THREE.FloatType) });
  const rtC = new THREE.WebGLRenderTarget(W, H, { type: HF });
  const rtD = new THREE.WebGLRenderTarget(W, H, { type: HF });
  const qs = new THREE.Scene();
  const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const coc = quad(cocFS, { tColor: { value: null }, tDepth: { value: null }, focus: { value: 1 }, aper: { value: 1 }, maxCoc: { value: 1 }, near: { value: 0.3 }, far: { value: 2000 }, tiltAmt: { value: 0 }, tiltC: { value: 0.5 }, tiltW: { value: 0.1 }, tiltF: { value: 0.3 } });
  const gat = quad(gatherFS, { tIn: { value: null }, res: { value: new THREE.Vector2(W, H) }, maxCoc: { value: 1 } });
  // 泛光：5 级半分辨率链，每级高斯模糊（核半径 3/5/7/9/11），合成权重同 UnrealBloom
  const KR = [3, 5, 7, 9, 11];
  const lv = KR.map((_, i) => {
    const w = Math.max(1, Math.round(W / 2 ** (i + 1)));
    const h = Math.max(1, Math.round(H / 2 ** (i + 1)));
    return { w, h, a: new THREE.WebGLRenderTarget(w, h, { type: HF }), b: new THREE.WebGLRenderTarget(w, h, { type: HF }) };
  });
  const bright = quad(brightFS, { tIn: { value: null }, threshold: { value: 0.85 }, texel: { value: new THREE.Vector2() } });
  const blurs = KR.map((r) => quad(blurFS(r), { tIn: { value: null }, dir: { value: new THREE.Vector2() }, texel: { value: new THREE.Vector2() } }));
  const fin = quad(finalFS, {
    tIn: { value: null }, b0: { value: null }, b1: { value: null }, b2: { value: null }, b3: { value: null }, b4: { value: null },
    strength: { value: 0.55 }, radius: { value: 0.75 }, amt: { value: 0.62 }, fade: { value: 1 }, warm: { value: 0.1 }, contrast: { value: 0.2 }, sat: { value: 1.05 },
    aspect: { value: outW / outH }, otexel: { value: new THREE.Vector2(1 / outW, 1 / outH) },
  });
  const all = [coc, gat, bright, fin, ...blurs];
  const run = (q: { me: THREE.Mesh }, target: THREE.WebGLRenderTarget | null) => {
    qs.children.length = 0;
    qs.add(q.me);
    gl.setRenderTarget(target);
    gl.render(qs, qc);
  };
  return {
    render(scene, cam, p) {
      gl.autoClear = true;
      gl.setRenderTarget(rt);
      gl.clear();
      gl.render(scene, cam);
      const u = coc.m.uniforms;
      u.tColor.value = rt.texture;
      u.tDepth.value = rt.depthTexture;
      u.focus.value = Math.max(0.05, p.focus);
      u.aper.value = p.aper * s;
      u.maxCoc.value = p.maxCoc * s;
      u.near.value = cam.near;
      u.far.value = cam.far;
      u.tiltAmt.value = p.tiltAmt * s;
      u.tiltC.value = p.tiltC;
      u.tiltW.value = p.tiltW;
      u.tiltF.value = p.tiltF;
      run(coc, rtC);
      gat.m.uniforms.tIn.value = rtC.texture;
      gat.m.uniforms.maxCoc.value = p.maxCoc * s;
      run(gat, rtD);
      // 泛光
      let src: THREE.Texture = rtD.texture;
      let sw = W;
      let sh = H;
      lv.forEach((L, i) => {
        if (i === 0) {
          bright.m.uniforms.tIn.value = src;
          bright.m.uniforms.threshold.value = p.bloom.threshold;
          (bright.m.uniforms.texel.value as THREE.Vector2).set(1 / sw, 1 / sh);
          run(bright, L.a);
        } else {
          bright.m.uniforms.tIn.value = src;
          bright.m.uniforms.threshold.value = -1;
          (bright.m.uniforms.texel.value as THREE.Vector2).set(1 / sw, 1 / sh);
          run(bright, L.a);
        }
        const bq = blurs[i];
        (bq.m.uniforms.texel.value as THREE.Vector2).set(1 / L.w, 1 / L.h);
        bq.m.uniforms.tIn.value = L.a.texture;
        (bq.m.uniforms.dir.value as THREE.Vector2).set(1, 0);
        run(bq, L.b);
        bq.m.uniforms.tIn.value = L.b.texture;
        (bq.m.uniforms.dir.value as THREE.Vector2).set(0, 1);
        run(bq, L.a);
        src = L.a.texture;
        sw = L.w;
        sh = L.h;
      });
      const f = fin.m.uniforms;
      f.tIn.value = rtD.texture;
      lv.forEach((L, i) => (f["b" + i].value = L.a.texture));
      f.strength.value = p.bloom.strength;
      f.radius.value = p.bloom.radius;
      f.amt.value = p.vig.amt;
      f.fade.value = p.vig.fade;
      f.warm.value = p.vig.warm;
      f.contrast.value = p.vig.contrast;
      f.sat.value = p.vig.sat;
      gl.toneMapping = THREE.ACESFilmicToneMapping;
      gl.toneMappingExposure = p.exposure;
      gl.outputColorSpace = THREE.SRGBColorSpace;
      run(fin, null);
    },
    dispose() {
      [rt, rtC, rtD, ...lv.flatMap((L) => [L.a, L.b])].forEach((r) => r.dispose());
      all.forEach((q) => {
        q.m.dispose();
        q.me.geometry.dispose();
      });
    },
  };
}
