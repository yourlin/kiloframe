// 孔版印刷合成着色器（旧版 riso.js 的 WebGL2 片元着色器，原样搬进 three 的 ShaderMaterial）。
// 写成 GLSL1（three 在 WebGL2 下自动转换；GLSL3 写法在渲染池上不出图）。
// 输入：画版纹理（R/G/B = 三版浓度）。输出：暖白纸上三块专色 multiply 叠印，每版独立的套色错位、网点（各自网角）、
// 墨粒、实地漏白、沿走纸方向的墨色条纹和大块浓淡、上版开关、滚筒刷墨揭示、水面倒影分版摆动。
import * as THREE from "three";

export const RISO_VS = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

export const RISO_FS = /* glsl */ `
precision highp float;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform vec2 uOff[3];
uniform float uRot[3];
uniform float uAng[3];
uniform vec3 uInk[3];
uniform vec3 uPaper;
uniform float uSeed;
uniform float uBoil;
uniform float uSheet;
uniform float uPeriod;
uniform float uGate[3];
uniform float uSweep[3];
uniform float uGrain;
uniform float uPx;
uniform float uWaterY;
uniform float uWaterAmp;
uniform float uWaterT;
uniform float uWaterSep;
uniform float uRefl;
uniform float uWaterB;
varying vec2 vUv;

float h21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float h21s(vec2 p, float s){ return h21(p + s * 17.13); }
float vn(vec2 p, float s){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  float a = h21s(i, s), b = h21s(i + vec2(1, 0), s), c = h21s(i + vec2(0, 1), s), d = h21s(i + vec2(1, 1), s);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
vec2 rot(vec2 v, float a){ float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
float chan(vec4 t, int i){ return i == 0 ? t.r : (i == 1 ? t.g : t.b); }

float dens(int i, vec2 px){
  vec2 q = rot(px - uRes * .5, uRot[i]) + uRes * .5 - uOff[i];
  float d = chan(texture2D(uTex, q / uRes), i);
  if (uWaterY > 0. && q.y > uWaterY && q.y < uWaterB) {
    float fi = float(i);
    float yy = 2. * uWaterY - q.y;
    float depth = (q.y - uWaterY) / uPx;
    float qy = q.y / uPx;
    float w = sin(qy * .09 + uWaterT * 2.3 + fi * 2.1) * (1. + depth * .012) + sin(qy * .031 - uWaterT * 1.3 + fi) * .6;
    float sep = uWaterSep * (fi - 1.) * 14. * uPx;
    vec2 rq = vec2(q.x + w * uWaterAmp * uPx + sep, yy);
    float r = rq.y > 0. ? chan(texture2D(uTex, rq / uRes), i) : 0.;
    float gap = step(.72, vn(vec2(q.x / uPx * .012, qy * .35) + uWaterT * vec2(.8, 0), 3.));
    r *= uRefl * (1. - gap * .85);
    d = 1. - (1. - d) * (1. - r);
  }
  return d;
}

void main(){
  vec2 px = vec2(vUv.x, 1. - vUv.y) * uRes;
  vec2 pu = px / uPx;
  float fib = vn(pu * vec2(.9, .25), 7.) * .5 + vn(pu * .05, 9.) * .5;
  vec3 col = uPaper * (.975 + .03 * fib);
  for (int i = 0; i < 3; i++) {
    if (uGate[i] <= 0.001) continue;
    vec2 q = rot(px - uRes * .5, uRot[i]) + uRes * .5 - uOff[i];
    vec2 qu = q / uPx;
    float d = dens(i, px);
    float reveal = 1. - smoothstep(-5. * uPx, 5. * uPx, px.x - uSweep[i]);
    float band = exp(-pow((px.x - uSweep[i]) / (22. * uPx), 2.));
    if (d < .002 && band < .01) continue;
    vec2 g = rot(q, uAng[i]) / uPeriod;
    float spot = 1. - (cos(6.2831853 * g.x) + cos(6.2831853 * g.y) + 2.) * .25;
    float n1 = mix(h21s(floor(qu * .9), uSheet + float(i) * 3.1), h21s(floor(qu * .9), uSeed + float(i) * 3.1), uBoil);
    float n2 = vn(qu * .33, uSheet * .7 + float(i));
    float thr = spot + (n1 - .5) * .16 * uGrain + (n2 - .5) * .12;
    float dd = d * 1.06;
    float cov = smoothstep(thr - .07, thr + .07, dd);
    cov = max(cov, smoothstep(.9, 1., d) * .96);
    float sp = h21s(floor(qu * .55), uSheet * 1.3 + float(i) * 7.7);
    cov *= 1. - step(.955 - .03 * uGrain, sp) * .75 * smoothstep(.4, 1., d);
    float streak = vn(vec2(qu.x * .025, qu.y * .0022), 11. + float(i) + uSheet * .37);
    float blot = vn(qu * .004, 5. + float(i) * 2. + uSheet * .13);
    float k = clamp(.80 + .14 * streak + .08 * blot, 0., 1.);
    float c = clamp(cov * k * reveal + band * .45 * smoothstep(0., .25, d), 0., 1.) * uGate[i];
    col *= mix(vec3(1.), uInk[i], c);
  }
  gl_FragColor = vec4(col, 1.);
}`;

export function makeRisoMaterial(tex: THREE.Texture) {
  const v2 = () => [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()];
  const v3 = () => [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  return new THREE.ShaderMaterial({
    vertexShader: RISO_VS,
    fragmentShader: RISO_FS,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTex: { value: tex }, uRes: { value: new THREE.Vector2(1920, 1080) },
      uOff: { value: v2() }, uRot: { value: [0, 0, 0] }, uAng: { value: [0, 0, 0] }, uInk: { value: v3() },
      uPaper: { value: new THREE.Vector3() }, uSeed: { value: 0 }, uBoil: { value: 0.35 }, uSheet: { value: 0 },
      uPeriod: { value: 7 }, uGate: { value: [1, 1, 1] }, uSweep: { value: [1e5, 1e5, 1e5] }, uGrain: { value: 1 }, uPx: { value: 1 },
      uWaterY: { value: -1 }, uWaterAmp: { value: 0 }, uWaterT: { value: 0 }, uWaterSep: { value: 0 }, uRefl: { value: 0 }, uWaterB: { value: 0 },
    },
  });
}
