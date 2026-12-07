// 后期：环境光遮蔽（GTAO）→ 物理景深（CoC ∝ |1/对焦距离 − 1/z|）→ 轻辉光 → 色调映射 → 调色（对比、饱和、偏冷、暗角）。
// 内部按 ssaa 倍（默认 2）渲染，最后一步缩回成片尺寸，细凸点边缘和倒角高光不闪。
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { GRADE } from "./theme";

const DOF_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    focus: { value: 40 },
    aper: { value: 800 },
    maxCoc: { value: 16 },
    pxScale: { value: 1 },
    near: { value: 0.5 },
    far: { value: 3000 },
    res: { value: new THREE.Vector2(1920, 1080) },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    #include <packing>
    uniform sampler2D tDiffuse; uniform sampler2D tDepth;
    uniform float focus, aper, maxCoc, pxScale, near, far; uniform vec2 res;
    varying vec2 vUv;
    float viewZ(vec2 uv){ return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, near, far); }
    float coc(float z){ return clamp(aper * abs(1.0 / focus - 1.0 / max(z, 0.01)), 0.0, maxCoc) * pxScale; }
    void main(){
      float zc = viewZ(vUv); float cc = coc(zc);
      vec4 acc = texture2D(tDiffuse, vUv); float wsum = 1.0;
      const int N = 56; float R = maxCoc * pxScale;
      for (int i = 1; i < N; i++) {
        float fi = float(i);
        float r = R * sqrt(fi / float(N));
        float a = fi * 2.39996323;
        vec2 o = vec2(cos(a), sin(a)) * r;
        vec2 uv = vUv + o / res;
        float zs = viewZ(uv); float cs = coc(zs);
        if (zs > zc) cs = min(cs, cc);              // 背景不渗到清晰的前景上
        float w = smoothstep(r - 1.5, r + 0.5, cs);
        acc += texture2D(tDiffuse, uv) * w; wsum += w;
      }
      gl_FragColor = acc / wsum;
    }`,
};

const GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    contrast: { value: GRADE.contrast },
    sat: { value: GRADE.saturation },
    cool: { value: GRADE.cool },
    vig: { value: GRADE.vignette },
    dim: { value: 0 },
    aspect: { value: 16 / 9 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float contrast, sat, cool, vig, dim, aspect; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c = (c - 0.5) * (1.0 + contrast * 0.6) + 0.5;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, sat);
      c *= vec3(1.0 - 0.035 * cool, 1.0 - 0.005 * cool, 1.0 + 0.045 * cool);
      float r = length(vUv - 0.5) * 1.41421;
      c *= 1.0 - vig * smoothstep(0.35, 1.15, r) * 0.9;
      c *= 1.0 - dim;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};

export type PostState = {
  composer: EffectComposer;
  gtao: GTAOPass;
  dof: ShaderPass;
  bloom: UnrealBloomPass;
  grade: ShaderPass;
  dispose: () => void;
};

export function makePost(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, w: number, h: number, ssaa: number): PostState {
  const composer = new EffectComposer(gl);
  composer.setPixelRatio(ssaa);
  composer.setSize(w, h);
  const W = w * ssaa, H = h * ssaa;
  composer.addPass(new RenderPass(scene, camera));
  const gtao = new GTAOPass(scene, camera, W, H);
  gtao.output = GTAOPass.OUTPUT.Default;
  gtao.blendIntensity = 0.9;
  gtao.updateGtaoMaterial({ radius: 3.5, distanceExponent: 1, thickness: 3, scale: 1, samples: 16 });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
  composer.addPass(gtao);
  const dof = new ShaderPass(DOF_SHADER);
  dof.uniforms.tDepth.value = gtao.depthTexture;
  dof.uniforms.res.value.set(W, H);
  dof.uniforms.pxScale.value = H / 1080;
  composer.addPass(dof);
  const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), GRADE.bloom, 0.4, GRADE.bloomThreshold);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GRADE_SHADER);
  grade.uniforms.aspect.value = w / h;
  composer.addPass(grade);
  return {
    composer,
    gtao,
    dof,
    bloom,
    grade,
    dispose: () => {
      composer.dispose();
      gtao.dispose();
      bloom.dispose();
    },
  };
}
