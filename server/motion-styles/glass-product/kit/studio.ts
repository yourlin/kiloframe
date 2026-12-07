// 影棚：暗场玻璃摄影布光。环境贴图不用 HDRI，而是一个只有发光灯条的小黑场景，每帧烘成 PMREM（光扫 = 真的有一根灯条划过）。
// 地面：黑色亮面 + 模糊镜面反射 + 程序焦散（透镜环 RGB 半径错开、扭曲的 Voronoi 亮丝）+ 从事件外扩的声波环。远处融进背景，没有地平线。
// 单位：毫米。
import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import { GP } from "./theme";

/** 灯条套件（尺寸 mm、强度）。原示范片的数值 */
const KIT = {
  left: { w: 22, h: 170, I: 3.2, col: "#f4f8ff", at: [-150, 40, -60] }, // 左后竖条：勾左轮廓
  right: { w: 22, h: 170, I: 3.2, col: "#fffaf2", at: [150, 40, -70] }, // 右后竖条
  top: { w: 160, h: 70, I: 1.1, col: "#ffffff", at: [0, 170, 10] }, // 顶部柔光：磨砂和金属的体积
  front: { w: 160, h: 50, I: 0.18, col: "#ffffff", at: [0, 10, 170] }, // 前方弱补光（凹面玻璃对着镜头时关掉）
  back: { w: 260, h: 14, I: 1.4, col: "#e8f0ff", at: [0, 20, -190] }, // 背后横条：远处的轮廓光
  key: { w: 150, h: 60, I: 2.5, col: "#ffffff", at: [0, 150, 120] }, // 顶前主柔光：只在要逐个看清零件时开（默认 0）
} as const;
export type StripName = keyof typeof KIT;

/** 每帧的布光。strips 是各灯条相对原强度的倍数（不写 = 1，key 不写 = 0） */
export type StudioLight = {
  strips?: Partial<Record<StripName, number>>;
  /** 光扫：一根 26×240 的竖灯条在相机背后的弧上划过。x：-1～1（弧上 ±1.35 rad）；I：强度（原片 5～7）；tilt：倾斜 rad；y：高度偏移 */
  sweep?: { x: number; I: number; tilt?: number; y?: number } | null;
  /** 彩色反光卡：发光时给玻璃和金属染一点强调色（强度一般 = 闪光量 × 0.9） */
  accentCard?: { I: number; color?: string };
  /** 顶部真实面光源（90×40 mm，在 at 上方 60、前方 30 处朝下打）：爆炸视图里给金属和电路板主光，原片强度 5 */
  topBox?: { I: number; at: [number, number, number] };
  /** 背景径向渐变强度 0～1.1（0 = 纯黑；爆炸视图、片尾 0.9～1.1，让玻璃边缘从黑里分离） */
  bg?: number;
};

/** 地面焦散源：xz 位置、半径（≈10 + 离地高度 × 0.3）、强度 */
export type Caustic = { x: number; z: number; r: number; I: number };
/** 声波环：中心、半径（原片 8 + 55 × 秒）、强度（0.38～0.7 × e^(-秒/0.6)） */
export type Wave = { x: number; z: number; r: number; I: number };

export type StudioFloor = {
  /** 地面高度（mm），默认 -15 */
  y?: number;
  /** 镜面反射强度，默认 0.32 */
  reflect?: number;
  /** 台面下的小光池 0～0.06 */
  spot?: number;
  caustics?: Caustic[];
  waves?: Wave[];
  /** 焦散丝的流动时间（一般 = 秒 × 0.6） */
  time?: number;
  /** 不要地面（纯悬浮镜头） */
  hidden?: boolean;
};

const FLOOR_FRAG = `uniform sampler2D tDiffuse; uniform float uRefl, uFade, uTime, uSpot; uniform vec4 uC[3]; uniform vec4 uWave[12]; uniform vec3 uA, uB; uniform vec2 uCenter; uniform sampler2D uBg; uniform float uBgI; uniform vec2 uRes;
  varying vec4 vUv; varying vec3 vW;
  vec2 h2(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
  float vor(vec2 p, float t){ vec2 i = floor(p), f = fract(p); float d1 = 8., d2 = 8.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)); vec2 o = h2(i + g); o = .5 + .45 * sin(t + 6.2831 * o);
      float d = length(g + o - f); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    return d2 - d1; }
  float caus(vec2 p, float t){ vec2 q = p + .55 * vec2(sin(p.y * 1.3 + t), cos(p.x * 1.1 - t * .8)); q += .25 * vec2(sin(q.y * 3.1 - t * 1.3), cos(q.x * 2.7 + t)); float e = vor(q * 1.4, t); return exp(-e * 14.) * (.6 + .4 * sin(q.x * 2. + q.y)); }
  void main(){
    vec2 xz = vW.xz; float r0 = length(xz - uCenter);
    vec3 refl = vec3(0.); float sum = 0.;
    for (int i = 0; i < 12; i++) { float a = float(i) * 2.39996; float rr = sqrt((float(i) + .5) / 12.) * 5.;
      vec4 uv = vUv + vec4(cos(a) * rr, sin(a) * rr, 0., 0.) * vUv.w / 700.; refl += texture2DProj(tDiffuse, uv).rgb; sum += 1.; }
    refl /= sum;
    float fade = exp(-r0 * r0 / (uFade * uFade));
    vec3 col = refl * uRefl * fade;
    col += vec3(.02, .02, .021) * exp(-r0 * r0 / 9000.) * (1. + uSpot * 10.);
    for (int k = 0; k < 3; k++) { vec4 C = uC[k]; if (C.w <= 0.) continue;
      vec2 d = (xz - C.xy); float r = length(d) / C.z; float m = exp(-r * r * 1.6);
      vec2 p = d / C.z * 3.2;
      vec3 c3 = vec3(caus(p * .985, uTime), caus(p, uTime), caus(p * 1.015, uTime));
      vec3 rr3 = vec3(exp(-pow((r - .70) / .06, 2.)), exp(-pow((r - .72) / .06, 2.)), exp(-pow((r - .74) / .06, 2.)));
      col += (c3 * m * .55 + rr3 * 1.2) * C.w * mix(vec3(1.), uA * 1.3, .3);
    }
    for (int k = 0; k < 12; k++) { vec4 Wv = uWave[k]; if (Wv.w <= 0.) continue;
      float r = length(xz - Wv.xy); float x = (r - Wv.z) / (.8 + Wv.z * .025);
      vec3 band = vec3(exp(-pow(x + .35, 2.) * 3.), exp(-x * x * 3.), exp(-pow(x - .35, 2.) * 3.));
      col += band * mix(uA, uB, clamp(Wv.z / 90., 0., 1.)) * Wv.w * exp(-r * r / 7000.);
    }
    vec3 bgc = texture2D(uBg, gl_FragCoord.xy / uRes).rgb * uBgI;
    col = mix(bgc, col, exp(-r0 * r0 / (uFade * uFade * 2.2)));
    gl_FragColor = vec4(col, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
const FLOOR_VERT = `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
  void main(){ vUv = textureMatrix * vec4(position, 1.); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

export type Studio = ReturnType<typeof makeStudio>;

/** 建影棚（在 useGlassWorld 里调用一次）。返回的 apply / bake / reflect 由 GlassStage 每帧调用 */
export const makeStudio = (scene: THREE.Scene, accent: readonly [string, string] = [GP.accentA, GP.accentB]) => {
  const env = new THREE.Scene();
  env.background = new THREE.Color("#000000");
  const mk = (w: number, h: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: "#000", side: THREE.DoubleSide }));
    env.add(m);
    return m;
  };
  const strips = {} as Record<StripName, THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>;
  (Object.keys(KIT) as StripName[]).forEach((k) => {
    const s = KIT[k];
    strips[k] = mk(s.w, s.h);
    strips[k].position.set(s.at[0], s.at[1], s.at[2]);
    strips[k].lookAt(0, 0, 0);
  });
  const sweep = mk(26, 240);
  const card = mk(140, 140);
  card.position.set(0, -60, 120);
  card.lookAt(0, 0, 0);

  // 背景：深灰径向渐变 #34383d → #16181b（45%）→ 黑
  const bgc = document.createElement("canvas");
  bgc.width = 512;
  bgc.height = 288;
  {
    const g = bgc.getContext("2d") as CanvasRenderingContext2D;
    const gr = g.createRadialGradient(256, 120, 10, 256, 140, 300);
    gr.addColorStop(0, GP.sweep[0]);
    gr.addColorStop(0.45, GP.sweep[1]);
    gr.addColorStop(1, GP.sweep[2]);
    g.fillStyle = gr;
    g.fillRect(0, 0, 512, 288);
  }
  const bgTex = new THREE.CanvasTexture(bgc);
  bgTex.colorSpace = THREE.SRGBColorSpace;
  scene.background = bgTex;
  scene.backgroundIntensity = 0;

  const shader = {
    name: "GlassFloor",
    uniforms: {
      color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
      uRefl: { value: 0.32 }, uFade: { value: 260 }, uTime: { value: 0 },
      uC: { value: [0, 1, 2].map(() => new THREE.Vector4()) },
      uWave: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) },
      uA: { value: new THREE.Color(accent[0]) }, uB: { value: new THREE.Color(accent[1]) }, uSpot: { value: 0.02 },
      uCenter: { value: new THREE.Vector2(0, 0) }, uBg: { value: bgTex }, uBgI: { value: 0 }, uRes: { value: new THREE.Vector2(1920, 1080) },
    },
    vertexShader: FLOOR_VERT,
    fragmentShader: FLOOR_FRAG,
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const floor = new Reflector(new THREE.PlaneGeometry(2000, 2000), { shader, textureWidth: 1920, textureHeight: 1080, clipBias: 0.002, multisample: 4 } as any);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -15;
  scene.add(floor);
  // 镜面反射每帧只手动更新一次（否则透射预渲染会再渲一遍）
  const reflUpdate = floor.onBeforeRender.bind(floor);
  floor.onBeforeRender = () => {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const U = (floor.material as any).uniforms;

  RectAreaLightUniformsLib.init();
  const topBox = new THREE.RectAreaLight("#ffffff", 0, 90, 40);
  scene.add(topBox);

  let envRT: THREE.WebGLRenderTarget | null = null;
  let pmrem: THREE.PMREMGenerator | null = null;
  const tmp = new THREE.Color();

  /** 写入这一帧的布光和地面（不渲染） */
  const apply = (light: StudioLight, fl: StudioFloor, camera: THREE.Camera) => {
    (Object.keys(KIT) as StripName[]).forEach((k) => {
      const mult = light.strips?.[k] ?? (k === "key" ? 0 : 1);
      strips[k].material.color.set(KIT[k].col).multiplyScalar(KIT[k].I * mult);
    });
    const sw = light.sweep;
    sweep.visible = !!sw && sw.I > 0;
    if (sw && sw.I > 0) {
      // 灯条在相机背后的弧上（方位角 = 相机 + π），反射高光扫过玻璃
      const az = Math.atan2(camera.position.x, camera.position.z) + Math.PI;
      const a = az + sw.x * 1.35, r = 170;
      sweep.position.set(Math.sin(a) * r, 30 + (sw.y ?? 0), Math.cos(a) * r);
      sweep.lookAt(0, 0, 0);
      sweep.rotateZ(sw.tilt ?? 0);
      sweep.material.color.setRGB(sw.I, sw.I, sw.I);
    }
    const ac = light.accentCard;
    card.visible = !!ac && ac.I > 0;
    if (ac && ac.I > 0) card.material.color.copy(tmp.set(ac.color ?? accent[0])).multiplyScalar(ac.I);
    topBox.intensity = light.topBox?.I ?? 0;
    if (light.topBox) {
      const [x, y, z] = light.topBox.at;
      topBox.position.set(x, y + 60, z + 30);
      topBox.lookAt(x, y, z);
    }
    const bg = light.bg ?? 0;
    scene.backgroundIntensity = bg;
    U.uBgI.value = bg;

    floor.visible = !fl.hidden;
    floor.position.y = fl.y ?? -15;
    U.uRefl.value = fl.reflect ?? 0.32;
    U.uSpot.value = fl.spot ?? 0.02;
    U.uTime.value = fl.time ?? 0;
    for (let i = 0; i < 3; i++) {
      const c = fl.caustics?.[i];
      U.uC.value[i].set(c ? c.x : 0, c ? c.z : 0, c ? c.r : 1, c ? c.I : 0);
    }
    for (let i = 0; i < 12; i++) {
      const w = fl.waves?.[i];
      U.uWave.value[i].set(w ? w.x : 0, w ? w.z : 0, w ? w.r : 0, w ? w.I : 0);
    }
  };
  /** 把灯条场景烘成环境贴图（每帧一次） */
  const bake = (renderer: THREE.WebGLRenderer) => {
    pmrem ??= new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromScene(env, 0, 1, 1000);
    scene.environment = rt.texture;
    envRT?.dispose();
    envRT = rt;
  };
  /** 更新地面镜面反射（相机矩阵要先更新） */
  const reflect = (renderer: THREE.WebGLRenderer, camera: THREE.Camera, w: number, h: number) => {
    U.uRes.value.set(w, h);
    if (floor.visible) reflUpdate(renderer, scene, camera, undefined as never, undefined as never, undefined as never);
  };
  const setAccent = (a: string, b: string) => {
    U.uA.value.set(a);
    U.uB.value.set(b);
  };
  const dispose = () => {
    envRT?.dispose();
    pmrem?.dispose();
    bgTex.dispose();
    floor.dispose();
  };
  return { env, strips, floor, apply, bake, reflect, setAccent, dispose };
};

/** 鼓点 → 地面声波环（在 t 时刻从 centers 外扩，2.2 s 内）。最多 12 个 */
export const wavesAt = (t: number, kicks: { t: number; big?: boolean }[], centers: { x: number; z: number }[]): Wave[] => {
  const out: Wave[] = [];
  for (const k of kicks) {
    const dt = t - k.t;
    if (dt < 0 || dt > 2.2) continue;
    for (const c of centers) if (out.length < 12) out.push({ x: c.x, z: c.z, r: 8 + 55 * dt, I: (k.big ? 0.7 : 0.38) * Math.exp(-dt / 0.6) });
  }
  return out;
};
