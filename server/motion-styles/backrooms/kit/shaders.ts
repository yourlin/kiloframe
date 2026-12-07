// 着色器：① 空间材质（上千盏灯、没有阴影的平光；雾随当地亮度）② 后期：景深（自动对焦）、泛光、色调映射、VHS 摄像机。
import * as THREE from "three";
import { BR } from "./theme";
import { LN, LOFF, LOX, LOZ } from "./layout";

const H = BR.ceilH;
const LX = BR.lightStep;
const f2 = (v: number) => v.toFixed(3);

/** 所有空间材质共用的 uniform（每帧由 TapeCanvas 写入） */
export type WorldUniforms = {
  uLights: { value: THREE.DataTexture };
  uAO: { value: THREE.DataTexture };
  uAmb: { value: number };
  uI: { value: number };
  uSigPos: { value: THREE.Vector3 };
  uSigCol: { value: THREE.Vector3 };
  uSigI: { value: number };
  uFogCol: { value: THREE.Color };
  uFogD: { value: number };
  uFogG: { value: number };
  uDecay: { value: number };
};
/** AO 图覆盖的范围（米）：x ∈ [AOX0, AOX0 + AOW]，z ∈ [AOZ0, AOZ0 + AOH]，0.1 m 一格 */
export const AO_AREA = { x0: -46, z0: -160, w: 92, h: 172, res: 0.1 };

const VS = /* glsl */ `
varying vec3 vW; varying vec3 vN; varying vec2 vUv;
void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * w; }`;

const COMMON = /* glsl */ `
uniform sampler2D uLights, uAO; uniform float uAmb, uI, uSigI, uFogD, uFogG, uDecay; uniform vec3 uSigPos, uSigCol, uFogCol;
varying vec3 vW; varying vec3 vN; varying vec2 vUv;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int k = 0; k < 5; k++){ s += a * vn(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
// 墙根 / 墙顶的接缝变暗（俯视的墙体占用图，模糊过）
float aoAt(vec2 xz){ vec2 q = (xz - vec2(${f2(AO_AREA.x0)}, ${f2(AO_AREA.z0)})) / vec2(${f2(AO_AREA.w)}, ${f2(AO_AREA.h)}); return texture2D(uAO, q).r; }
// 灯阵光照：周围 5×5 盏灯（每盏近似朝下的面光源）+ 跟着局部亮度走的反弹光。没有遮挡：平光。
void lightAt(vec3 P, vec3 N, vec3 V, float shin, out vec3 dif, out vec3 spc, out vec3 amb){
  dif = vec3(0); spc = vec3(0); amb = vec3(0);
  float gi = floor((P.x - ${f2(LOX)}) / ${f2(LX)} + .5), gj = floor((P.z - ${f2(LOZ)}) / ${f2(LX)} + .5);
  for (int di = -2; di <= 2; di++) for (int dj = -2; dj <= 2; dj++) {
    float i = gi + float(di), j = gj + float(dj);
    vec4 L = texture2D(uLights, (vec2(i, j) + ${LOFF}.5) / ${LN}.);
    if (L.a < .5) continue;
    vec3 lp = vec3(i * ${f2(LX)} + ${f2(LOX)}, ${f2(H - 0.02)}, j * ${f2(LX)} + ${f2(LOZ)});
    vec3 d = lp - P; float d2 = dot(d, d); vec3 l = d * inversesqrt(d2);
    float emit = .3 + .7 * max(l.y, 0.);
    float ndl = max(dot(N, l), 0.);
    dif += L.rgb * ndl * emit / (d2 + .3);
    if (shin > 0.) { vec3 hv = normalize(l + V); spc += L.rgb * pow(max(dot(N, hv), 0.), shin) * emit / (d2 + .3); }
    vec2 dh = d.xz; amb += L.rgb / (dot(dh, dh) + 3.);
  }
  dif *= uI; spc *= uI; amb *= uAmb;
  if (uSigI > 0.) { vec3 d = uSigPos - P; float d2 = dot(d, d); vec3 l = d * inversesqrt(d2);
    dif += uSigCol * uSigI * (max(dot(N, l), 0.) * .9 + .04) / (d2 + .15); }
}
vec3 fog(vec3 c, vec3 P){ float d = length(P - cameraPosition); float f = 1. - exp(-d * uFogD); return mix(c, uFogCol * uFogG, f); }
// 雾色跟着当地亮度：灭灯的地方雾也暗（剪影才是"光里的一个洞"）
vec3 fogA(vec3 c, vec3 P, vec3 a){ float d = length(P - cameraPosition); float f = 1. - exp(-d * uFogD);
  float k = clamp(dot(a, vec3(.333)) / (.2 * uAmb / .16), .15, 1.25); return mix(c, uFogCol * uFogG * k, f); }
`;

const WALL_FS = /* glsl */ `
uniform sampler2D map; uniform vec3 trim;
void main(){
  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);
  float u = abs(N.x) > .5 ? vW.z * sign(N.x) : -vW.x * sign(N.z);
  float roll = floor(u / .53);
  vec3 alb = texture2D(map, vec2(u / .53, vW.y / .53)).rgb;
  alb *= .92 + .12 * h21(vec2(roll, 3.1));
  float st = fbm(vec2(u * .9, vW.y * 1.4) + 5.);
  alb *= mix(vec3(1.), vec3(.82, .74, .55), smoothstep(.55, .78, st) * .8 * uDecay);
  float wmask = smoothstep(.45, .65, fbm(vec2(u * .23, 7.))) * uDecay;
  float wet = (fbm(vec2(u * .8, 3.)) * .5 + .05) * wmask;
  float tide = smoothstep(wet + .05, wet - .06, vW.y) * wmask;
  alb *= mix(vec3(1.), vec3(.74, .63, .42), tide * .55);
  alb *= 1. - .2 * smoothstep(.04, 0., abs(vW.y - wet)) * step(.15, wet);
  alb *= mix(vec3(1.), vec3(.86, .8, .62), smoothstep(${f2(H - 0.35)}, ${f2(H)}, vW.y) * .6 * uDecay);
  float sx = fract(u / .53) * .53;
  alb *= 1. - .4 * smoothstep(.008, 0., sx) * step(.3, h21(vec2(roll, 7.)));
  alb *= 1. + .12 * smoothstep(.012, .004, abs(sx - .012)) * step(.3, h21(vec2(roll, 7.)));
  if (h21(vec2(roll, 11.)) > 1. - .07 * uDecay) {
    float y0 = ${f2(H - 0.3)} - 1.1 * h21(vec2(roll, 13.)), k = clamp((vW.y - y0) / (${f2(H)} - y0), 0., 1.);
    float wpe = .075 * k * (vW.y > y0 ? 1. : 0.);
    float tri = step(sx, wpe);
    alb = mix(alb, vec3(.8, .75, .58), tri * .9);
    alb *= 1. - .4 * smoothstep(.025, 0., sx - wpe) * step(wpe, sx) * step(.001, wpe);
  }
  float sp = vn(vec2(u * 3.1, vW.y * 3.1) + 40.);
  alb *= 1. - .22 * smoothstep(.86, .93, sp) * step(.6, h21(vec2(floor(u / 2.), 9.))) * uDecay;
  if (vW.y < .1) alb = trim * (.9 + .1 * vn(vec2(u * 30., 1.)));
  // 接缝变暗：墙根、墙顶
  alb *= 1. - .35 * smoothstep(.35, 0., vW.y) - .22 * smoothstep(${f2(H - 0.3)}, ${f2(H)}, vW.y);
  vec3 d, s, a; lightAt(vW + N * .02, N, V, 0., d, s, a);
  vec3 c = alb * (d + a);
  gl_FragColor = vec4(fogA(c, vW, a), 1.);
}`;

const FLOOR_FS = /* glsl */ `
uniform sampler2D map; uniform float shinK, carpet;
void main(){
  vec3 N = vec3(0, 1, 0); vec3 V = normalize(cameraPosition - vW);
  vec3 alb = texture2D(map, vW.xz / .9).rgb;
  alb *= .9 + .2 * vn(vW.xz * 1.3);
  float damp = smoothstep(.5, .68, fbm(vW.xz * .45 + 3.)) * uDecay;
  alb *= mix(1., mix(.85, .6, carpet), damp);
  alb = mix(alb, alb * vec3(.95, .9, .8), smoothstep(.6, .8, fbm(vW.xz * 1.1)) * .5 * uDecay);
  alb *= mix(1., .88 + .24 * fbm(vW.xz * 7.), carpet);
  alb *= 1. - .16 * smoothstep(.64, .72, fbm(vW.xz * 2.3 + 11.)) * uDecay;
  alb *= 1. - .55 * aoAt(vW.xz);
  vec3 d, s, a; lightAt(vW, N, V, 22. * shinK, d, s, a);
  vec3 c = alb * (d + a * .7) + s * mix(.18, .012 + .09 * damp, carpet) * vec3(1., .95, .8);
  gl_FragColor = vec4(fogA(c, vW, a), 1.);
}`;

const CEIL_FS = /* glsl */ `
uniform sampler2D map;
void main(){
  vec3 N = vec3(0, -1, 0); vec3 V = normalize(cameraPosition - vW);
  vec2 q = vec2((vW.x + .2) / 1.2, (vW.z - 1.2) / 1.2);
  vec3 alb = texture2D(map, q).rgb;
  vec2 tile = floor(vec2((vW.x + .2) / .6, (vW.z - 1.2) / 1.2));
  float hs = h21(tile);
  alb *= .95 + .08 * hs;
  vec2 f0 = fract(vec2((vW.x + .2) / .6, (vW.z - 1.2) / 1.2));
  bool inner = f0.x > .03 && f0.x < .97 && f0.y > .015 && f0.y < .985;
  float kind = h21(tile + 71.);
  bool missing = kind > 1. - .008 * uDecay && inner, vent = kind > .972 && kind <= .992, yell = kind > 1. - .07 * uDecay && kind <= .972;
  if (yell) alb *= mix(vec3(.93, .86, .7), vec3(.8, .68, .45), smoothstep(.2, .5, length(f0 - .5)));
  if (vent) { vec2 g = (f0 - .5) * vec2(1., 2.); float sq = step(max(abs(g.x), abs(g.y)), .38);
    float slot = step(.5, fract(g.y * 11.)); alb = mix(alb, mix(vec3(.2, .19, .16), vec3(.78, .76, .7), slot), sq);
    alb *= 1. - .3 * sq * step(.34, max(abs(g.x), abs(g.y))); }
  if (hs > 1. - .07 * uDecay && !vent && !missing) { vec2 f = f0 - .5; f.x *= .5;
    float r = length(f + (vec2(h21(tile + 3.), h21(tile + 5.)) - .5) * .3); float ring = smoothstep(.22, .19, r) * (.5 + .5 * smoothstep(.12, .2, r));
    alb *= mix(vec3(1.), vec3(.72, .58, .34), ring * .8); }
  alb *= 1. - .45 * aoAt(vW.xz);
  vec3 d, s, a; lightAt(vW - vec3(0, .05, 0), N, V, 0., d, s, a);
  vec3 c = alb * (d * .55 + a * 1.05);
  if (missing) c = vec3(.012, .01, .008) * (1. + 2. * smoothstep(.3, .0, min(min(f0.x, 1. - f0.x), min(f0.y, 1. - f0.y) * 2.)));
  gl_FragColor = vec4(fogA(c, vW, a), 1.);
}`;

const TROF_FS = /* glsl */ `
uniform sampler2D map; uniform float uEmit;
void main(){
  vec2 cell = vec2(floor((vW.x - ${f2(LOX)}) / ${f2(LX)} + .5), floor((vW.z - ${f2(LOZ)}) / ${f2(LX)} + .5));
  vec4 L = texture2D(uLights, (cell + ${LOFF}.5) / ${LN}.);
  vec3 tx = texture2D(map, vUv).rgb;
  float glow = smoothstep(.75, .95, dot(tx, vec3(.33)));
  vec3 c = mix(tx * .25 * (L.rgb * .3 + .05), tx * L.rgb * uEmit, glow);
  gl_FragColor = vec4(fog(c, vW), 1.);
}`;

const PAINT_FS = /* glsl */ `
uniform sampler2D map; uniform vec3 color; uniform float useMap, shin, spec, emit;
void main(){
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; vec3 V = normalize(cameraPosition - vW);
  vec3 alb = color; if (useMap > .5) alb *= texture2D(map, vUv).rgb;
  vec3 d, s, a; lightAt(vW + N * .02, N, V, shin, d, s, a);
  vec3 c = alb * (d + a) + s * spec + alb * emit;
  gl_FragColor = vec4(fogA(c, vW, a), 1.);
}`;

const SIL_FS = /* glsl */ `
uniform sampler2D map;
void main(){
  vec4 tx = texture2D(map, vUv); if (tx.a < .5) discard;
  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);
  vec3 d, s, a; lightAt(vW + N * .05, N, V, 0., d, s, a);
  vec3 c = vec3(.012, .011, .009) * (d + a);
  gl_FragColor = vec4(fogA(c, vW, a), 1.);
}`;

function mat(U: WorldUniforms, frag: string, extra: Record<string, { value: unknown }> = {}) {
  return new THREE.ShaderMaterial({ uniforms: { ...U, ...extra }, vertexShader: VS, fragmentShader: COMMON + frag });
}
export const wallMat = (U: WorldUniforms, map: THREE.Texture, trim: string) =>
  mat(U, WALL_FS, { map: { value: map }, trim: { value: new THREE.Color(trim) } });
export const floorMat = (U: WorldUniforms, map: THREE.Texture, carpet: boolean) =>
  mat(U, FLOOR_FS, { map: { value: map }, shinK: { value: carpet ? 1 : 2.4 }, carpet: { value: carpet ? 1 : 0 } });
export const ceilMat = (U: WorldUniforms, map: THREE.Texture) => mat(U, CEIL_FS, { map: { value: map } });
export const trofMat = (U: WorldUniforms, map: THREE.Texture) => mat(U, TROF_FS, { map: { value: map }, uEmit: { value: 5 } });
export const silMat = (U: WorldUniforms, map: THREE.Texture) => {
  const m = mat(U, SIL_FS, { map: { value: map } });
  m.side = THREE.DoubleSide;
  return m;
};
export type PaintOpts = { map?: THREE.Texture; color?: string; shin?: number; spec?: number; emit?: number };
export const paintMat = (U: WorldUniforms, o: PaintOpts = {}) =>
  mat(U, PAINT_FS, {
    map: { value: o.map ?? null },
    color: { value: new THREE.Color(o.color ?? "#ffffff") },
    useMap: { value: o.map ? 1 : 0 },
    shin: { value: o.shin ?? 0 },
    spec: { value: o.spec ?? 0 },
    emit: { value: o.emit ?? 0 },
  });

// ———————————————————— 后期 ————————————————————
const FS_VS = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const pass = (fs: string, uniforms: Record<string, { value: unknown }>) =>
  new THREE.ShaderMaterial({ vertexShader: FS_VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false });

/** 景深（物理近似）：CoC = aper × |1/focus − 1/depth|（像素，720 宽下），黄金角 32 点采样。对焦距离来回拉 = 自动对焦找焦 */
export const dofPass = () =>
  pass(
    /* glsl */ `
precision highp float;
uniform sampler2D tColor, tDepth; uniform vec2 res; uniform float focus, aper, maxCoc, near, far;
varying vec2 vUv;
float lin(float z){ float n = near, f = far; return n * f / (f - z * (f - n)); }
float coc(vec2 uv){ float d = lin(texture2D(tDepth, uv).x); return min(maxCoc, aper * abs(1. / max(focus, .05) - 1. / d) * 6.); }
void main(){
  float c0 = coc(vUv);
  vec3 acc = texture2D(tColor, vUv).rgb; float ws = 1.;
  if (c0 > .6) {
    for (int k = 1; k < 33; k++) {
      float fk = float(k); float r = sqrt(fk / 32.) * c0; float a = fk * 2.39996;
      vec2 o = vec2(cos(a), sin(a)) * r / res;
      float cs = coc(vUv + o);
      float w = smoothstep(r - 1., r + .5, max(cs, c0 * .6));
      acc += texture2D(tColor, vUv + o).rgb * w; ws += w;
    }
  }
  gl_FragColor = vec4(acc / ws, 1.);
}`,
    { tColor: { value: null }, tDepth: { value: null }, res: { value: new THREE.Vector2(BR.tapeW, BR.tapeH) }, focus: { value: 2 }, aper: { value: 3 }, maxCoc: { value: 14 }, near: { value: 0.03 }, far: { value: 160 } },
  );

/** 泛光：亮部提取（阈值，线性 HDR） */
export const brightPass = () =>
  pass(
    /* glsl */ `
uniform sampler2D tColor; uniform float threshold; varying vec2 vUv;
void main(){ vec3 c = texture2D(tColor, vUv).rgb; float l = dot(c, vec3(.2126, .7152, .0722));
  gl_FragColor = vec4(c * smoothstep(threshold, threshold + .01, l), 1.); }`,
    { tColor: { value: null }, threshold: { value: 1.1 } },
  );
/** 可分离高斯模糊：dir = 方向 / 分辨率，sigma = 标准差（纹素），13 点覆盖 ±3σ */
export const blurPass = () =>
  pass(
    /* glsl */ `
uniform sampler2D tColor; uniform vec2 dir; uniform float sigma; varying vec2 vUv;
void main(){ vec3 s = vec3(0.); float ws = 0.;
  for (int k = -6; k <= 6; k++) { float x = float(k) * .5; float w = exp(-x * x * .5); s += texture2D(tColor, vUv + dir * x * sigma).rgb * w; ws += w; }
  gl_FragColor = vec4(s / ws, 1.); }`,
    { tColor: { value: null }, dir: { value: new THREE.Vector2() }, sigma: { value: 2 } },
  );
/** 泛光各级加权求和 */
export const bloomSumPass = () =>
  pass(
    /* glsl */ `
uniform sampler2D t0, t1, t2, t3, t4; uniform float fac[5]; varying vec2 vUv;
void main(){ vec3 s = texture2D(t0, vUv).rgb * fac[0] + texture2D(t1, vUv).rgb * fac[1] + texture2D(t2, vUv).rgb * fac[2]
  + texture2D(t3, vUv).rgb * fac[3] + texture2D(t4, vUv).rgb * fac[4]; gl_FragColor = vec4(s, 1.); }`,
    { t0: { value: null }, t1: { value: null }, t2: { value: null }, t3: { value: null }, t4: { value: null }, fac: { value: [1, 1, 1, 1, 1] } },
  );
/** 合成：画面 + 泛光 → 中性色调映射 → sRGB */
export const compositePass = () =>
  pass(
    /* glsl */ `
uniform sampler2D tColor, tB1; uniform float bloom, exposure; varying vec2 vUv;
vec3 neutral(vec3 color){ const float S = .76, D = .15; float x = min(color.r, min(color.g, color.b));
  float off = x < .08 ? x - 6.25 * x * x : .04; color -= off; float peak = max(color.r, max(color.g, color.b));
  if (peak < S) return color; float d = 1. - S; float np = 1. - d * d / (peak + d - S); color *= np / peak;
  float g = 1. - 1. / (D * (peak - np) + 1.); return mix(color, vec3(np), g); }
vec3 toSRGB(vec3 c){ c = max(c, 0.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main(){ vec3 c = texture2D(tColor, vUv).rgb + texture2D(tB1, vUv).rgb * bloom;
  gl_FragColor = vec4(toSRGB(neutral(c * exposure)), 1.); }`,
    { tColor: { value: null }, tB1: { value: null }, bloom: { value: 0.5 }, exposure: { value: 0.85 } },
  );

/** VHS 摄像机后期（不是 CRT）：最后一道，画到整张画布上，磁带画面只在 rect（像素，左下原点）内，其余是黑边 */
export const vhsPass = () =>
  pass(
    /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse; uniform vec4 rect; uniform vec2 src; uniform vec3 tint;
uniform float frame, expo, gain, sharp, lumaW, chromaW, chromaShift, sat, jitter, track, roll, barrel, vig, black, dropout, off, smear;
varying vec2 vUv;
float h1(float n){ return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vn1(float x){ float i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(h1(i), h1(i+1.), f); }
const mat3 toYIQ = mat3(.299, .596, .211, .587, -.274, -.523, .114, -.322, .312);
const mat3 toRGB = mat3(1., 1., 1., .956, -.272, -1.106, .621, -.647, 1.703);
vec2 lens(vec2 q){ vec2 p = q - .5; vec2 pa = p * vec2(rect.z / rect.w, 1.); float r2 = dot(pa, pa); p *= 1. + barrel * r2; p *= 1. - barrel * .3; return p + .5; }
vec3 sig(vec2 q){ vec2 ql = lens(q); vec3 c = texture2D(tDiffuse, ql).rgb;
  if (ql.x < 0. || ql.x > 1. || ql.y < 0. || ql.y > 1.) c = vec3(0.); return c; }
void main(){
  vec2 fc = gl_FragCoord.xy;
  if (fc.x < rect.x || fc.x > rect.x + rect.z || fc.y < rect.y || fc.y > rect.y + rect.w) { gl_FragColor = vec4(0., 0., 0., 1.); return; }
  vec2 uv = (fc - rect.xy) / rect.zw;
  float F = floor(frame);
  uv.y = fract(uv.y + roll);
  float line = floor((1. - uv.y) * src.y);
  float dx = 1. / src.x;
  float off1 = (h1(line * .37 + F * 1.13) - .5) * jitter * dx;
  off1 += (vn1(line * .012 + F * .7) - .5) * jitter * .8 * dx;
  float hsw = smoothstep(src.y - 10., src.y - 3., line);
  off1 += hsw * (.012 + .025 * h1(line + F * 3.1));
  float band = 0.;
  if (track > 0.) {
    float by = fract(h1(F * .31) * .6 + F * .037);
    band = smoothstep(.09 * track + .02, 0., abs(uv.y - by));
    off1 += (h1(line * .13 + F * 7.1) - .5) * .05 * track * (1. + band * 4.);
    off1 += band * track * .06 * sin(F * 2.3 + line * .02);
    uv.y += (h1(F * 1.9) - .5) * .02 * track;
  }
  vec2 q = vec2(uv.x + off1, uv.y);
  float Y = 0., Yw = 0., ws = 0., wws = 0.;
  for (int i = -3; i <= 3; i++) { float fi = float(i); float w = exp(-fi * fi / (2. * lumaW * lumaW)); Y += dot(sig(q + vec2(fi * dx, 0.)), vec3(.299, .587, .114)) * w; ws += w; }
  for (int i = -4; i <= 4; i++) { float fi = float(i) * 1.8; float w = exp(-fi * fi / (2. * 12.)); Yw += dot(sig(q + vec2(fi * dx, 0.)), vec3(.299, .587, .114)) * w; wws += w; }
  Y /= ws; Yw /= wws;
  Y = Y + sharp * (Y - Yw);
  vec2 IQ = vec2(0.); float cw = 0.;
  for (int i = -5; i <= 5; i++) { float fi = float(i) * chromaW * .4; float w = exp(-float(i * i) / 12.); IQ += (toYIQ * sig(q + vec2((fi - chromaShift) * dx, 0.))).yz * w; cw += w; }
  IQ /= cw;
  float tail = 0.;
  for (int i = 1; i <= 6; i++) { float yy = dot(sig(q - vec2(float(i) * 2.5 * dx, 0.)), vec3(.299, .587, .114)); tail += max(yy - .82, 0.) * (1. - float(i) / 7.); }
  Y += tail * smear;
  float px = floor(uv.x * src.x / 1.5);
  float nY = (h2(vec2(px, line) + F * 7.3) - .5) + (h2(vec2(floor(px / 3.), line) + F * 3.1) - .5) * .6;
  Y += nY * gain * (1.3 - Y * .8);
  IQ += (vec2(vn1(uv.x * 38. + line * 3.1 + F * 17.), vn1(uv.x * 31. + line * 1.7 + F * 11.)) - .5) * gain * .5;
  IQ *= sat;
  vec3 c = toRGB * vec3(Y, IQ);
  if (track > 0.) { float sn = h2(vec2(floor(uv.x * src.x * 2. / 3.), line) + F * 31.); c = mix(c, vec3(sn), band * .8 * track); c = mix(c, vec3(dot(c, vec3(.33))), band * track); }
  if (hsw > 0.) c = mix(c, vec3(h2(vec2(px, line + F))), hsw * .35);
  if (dropout > 0.) for (int k = 0; k < 3; k++) {
    float fk = float(k); float hk = h1(F * 3.7 + fk * 11.3);
    if (hk > .55) continue;
    float dl = floor(h1(F * 1.3 + fk * 5.1) * src.y), dxs = h1(F * 2.9 + fk * 7.7), dlen = .02 + .1 * h1(F * 4.1 + fk);
    if (abs(line - dl) < .6 && uv.x > dxs && uv.x < dxs + dlen) c = mix(c, vec3(.95), dropout * (1. - (uv.x - dxs) / dlen));
  }
  c *= tint * expo;
  c = c * (1. - black) + black;
  c = mix(c, (1. - exp(-c * 1.6)) / (1. - exp(-1.6)), smoothstep(.55, 1.2, c));
  vec2 d = (uv - .5) * vec2(1.25, 1.); c *= 1. - vig * smoothstep(.2, .85, length(d));
  c = mix(c, vec3(0.), off);
  gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
}`,
    {
      tDiffuse: { value: null },
      rect: { value: new THREE.Vector4(240, 0, 1440, 1080) },
      src: { value: new THREE.Vector2(BR.tapeW, BR.tapeH) },
      frame: { value: 0 },
      tint: { value: new THREE.Vector3(1, 1, 1) },
      expo: { value: 1 },
      gain: { value: 0.03 },
      sharp: { value: 0.9 },
      lumaW: { value: 1.25 },
      chromaW: { value: 5.0 },
      chromaShift: { value: 1.6 },
      sat: { value: 1.0 },
      jitter: { value: 0.3 },
      track: { value: 0 },
      roll: { value: 0 },
      barrel: { value: 0.07 },
      vig: { value: 0.42 },
      black: { value: 0.045 },
      dropout: { value: 1 },
      off: { value: 0 },
      smear: { value: 0.35 },
    },
  );
