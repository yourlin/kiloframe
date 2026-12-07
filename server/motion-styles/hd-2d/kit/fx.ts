// 氛围件：天空穹顶、像素星星、像素海面、确定性粒子（浮尘/萤火/火星）、斜雨、体积光柱、光带卡片。
// 所有 update 只吃 t（秒）：同一帧永远同一画面。
import * as THREE from "three";
import { mulberry } from "./math";

export type Sky = { mesh: THREE.Mesh; u: { [k: string]: THREE.IUniform } };
/** 天空穹顶：三段渐变 + 月亮光晕，不受雾影响。u.k.value = 整体亮度（闪电时抬高） */
export function sky(o: { top?: string; mid?: string; hor?: string; moonDir?: THREE.Vector3; moonCol?: string; moonI?: number } = {}): Sky {
  const u = {
    top: { value: new THREE.Color(o.top ?? "#070b1c") },
    mid: { value: new THREE.Color(o.mid ?? "#16254a") },
    hor: { value: new THREE.Color(o.hor ?? "#3a5270") },
    moonDir: { value: (o.moonDir ?? new THREE.Vector3(-0.3, 0.35, -1)).clone().normalize() },
    moonCol: { value: new THREE.Color(o.moonCol ?? "#dfe8ff") },
    moonI: { value: o.moonI ?? 1 },
    k: { value: 1 },
  };
  const m = new THREE.ShaderMaterial({
    uniforms: u,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `varying vec3 vD; void main(){ vD = normalize((modelMatrix * vec4(position,0.)).xyz); vec4 p = projectionMatrix * viewMatrix * vec4((modelMatrix*vec4(position,1.)).xyz,1.); gl_Position = p.xyww; }`,
    fragmentShader: `varying vec3 vD; uniform vec3 top, mid, hor, moonCol; uniform vec3 moonDir; uniform float moonI, k;
      void main(){ float y = vD.y; vec3 c = y > .18 ? mix(mid, top, smoothstep(.18, .75, y)) : mix(hor, mid, smoothstep(-.02, .18, y));
        float d = max(dot(normalize(vD), moonDir), 0.); c += moonCol * (pow(d, 900.) * 6. + pow(d, 60.) * .25 + pow(d, 8.) * .06) * moonI;
        gl_FragColor = vec4(c * k, 1.); }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), m);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return { mesh, u };
}

/** 星星：方形像素点，缓慢闪烁。每帧设 (points.material as ShaderMaterial).uniforms.t.value = t */
export function stars(n = 600, seed = 3, o: { px?: number } = {}) {
  const R = mulberry(seed);
  const pos: number[] = [];
  const ph: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2;
    const y = 0.08 + Math.pow(R(), 0.8) * 0.9;
    const r = Math.sqrt(1 - y * y);
    pos.push(Math.cos(a) * r * 800, y * 800, Math.sin(a) * r * 800);
    ph.push(R() * 10, 0.4 + R() * R() * 1.6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("ph", new THREE.Float32BufferAttribute(ph, 2));
  const m = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, k: { value: 1 }, px: { value: o.px ?? 3 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    vertexShader: `attribute vec2 ph; uniform float t, px; varying float vA; void main(){ vec4 p = projectionMatrix * viewMatrix * vec4(position,1.); gl_Position = p.xyww; vA = ph.y * (.65 + .35 * sin(t * (1.5 + ph.x * .3) + ph.x * 7.)); gl_PointSize = px * (ph.y > 1.3 ? 2. : 1.); }`,
    fragmentShader: `varying float vA; uniform float k; void main(){ gl_FragColor = vec4(vec3(.8,.87,1.) * vA * k, 1.); }`,
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  p.renderOrder = -9;
  return p;
}

export type SeaLight = { p: THREE.Vector3; c: THREE.Color; i: number };
export type Sea = { mesh: THREE.Mesh; u: { [k: string]: THREE.IUniform }; setLights: (arr: SeaLight[]) => void; update: (t: number, cam: THREE.Camera, fog?: THREE.FogExp2 | null) => void };
/** 像素海面：量化波纹 + 浪峰带 + 朝相机拉长的灯光倒影（最多 8 盏）+ 碎光闪点。calm 0~1 风平浪静 */
export function sea(size = 600, o: { ppm?: number; deep?: string; shallow?: string; crest?: string } = {}): Sea {
  const N = 8;
  const u: { [k: string]: THREE.IUniform } = {
    t: { value: 0 },
    ppm: { value: o.ppm ?? 10 },
    deep: { value: new THREE.Color(o.deep ?? "#050c18") },
    shallow: { value: new THREE.Color(o.shallow ?? "#112640") },
    crest: { value: new THREE.Color(o.crest ?? "#3a6286") },
    camPos: { value: new THREE.Vector3() },
    lp: { value: [...Array(N)].map(() => new THREE.Vector3()) },
    lc: { value: [...Array(N)].map(() => new THREE.Vector3()) },
    nL: { value: 0 },
    fogColor: { value: new THREE.Color() },
    fogDensity: { value: 0 },
    calm: { value: 0 },
    bright: { value: 1 },
  };
  const m = new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: `varying vec3 vW; varying float vFog; void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; vec4 mv = viewMatrix * w; vFog = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `
      varying vec3 vW; varying float vFog; uniform float t, ppm, nL, fogDensity, calm, bright; uniform vec3 deep, shallow, crest, camPos, fogColor; uniform vec3 lp[${N}]; uniform vec3 lc[${N}];
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec2 P = floor(vW.xz * ppm) / ppm;
        vec2 G = floor(vW.xz * ppm);
        float amp = 1. - calm * .7;
        float w1 = n(P * vec2(.35, 1.4) + vec2(t * .25, t * .06)), w2 = n(P * vec2(.8, 2.6) - vec2(t * .18, -t * .1) + 13.);
        float w = w1 * .6 + w2 * .4;
        float dist = length(vW.xz - camPos.xz);
        vec3 col = mix(shallow, deep, smoothstep(10., 120., dist));
        float band = smoothstep(.62, .7, w) * amp; col = mix(col, crest, band * .55 * (1. - smoothstep(60., 220., dist)));
        vec3 add = vec3(0.);
        for (int i = 0; i < ${N}; i++) { if (float(i) >= nL) break;
          vec2 L = lp[i].xz, C = camPos.xz; vec2 dir = normalize(C - L + vec2(1e-4)); vec2 d = vW.xz - L; float along = dot(d, dir); float perp = abs(d.x * dir.y - d.y * dir.x);
          float wid = max(.35, .5 + lp[i].y * .06 + along * .018); float s = exp(-perp * perp / (wid * wid)) * smoothstep(-2., 1., along) * exp(-max(along, 0.) / (18. + lp[i].y * 1.5));
          float br = step(.45 - .12 * sin(t * 2. + G.y * .7), fract(w * 5. + G.y * .13 + t * .6));
          add += lc[i] * s * (.25 + .75 * br);
        }
        float sp = step(.985, h(G + floor(t * 6.))) * step(.55, w) * amp * (1. - smoothstep(20., 90., dist));
        col += add * bright + crest * sp * 1.2 * bright;
        float fog = 1. - exp(-fogDensity * fogDensity * vFog * vFog);
        col = mix(col, fogColor, fog);
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m);
  mesh.rotation.x = -Math.PI / 2;
  return {
    mesh,
    u,
    setLights(arr) {
      arr.slice(0, N).forEach((L, i) => {
        (u.lp.value as THREE.Vector3[])[i].copy(L.p);
        (u.lc.value as THREE.Vector3[])[i].set(L.c.r * L.i, L.c.g * L.i, L.c.b * L.i);
      });
      u.nL.value = Math.min(N, arr.length);
    },
    update(t, cam, fog) {
      u.t.value = t;
      (u.camPos.value as THREE.Vector3).copy(cam.position);
      if (fog) {
        (u.fogColor.value as THREE.Color).copy(fog.color);
        u.fogDensity.value = fog.density;
      }
    },
  };
}

export type ParticleOut = { x: number; y: number; z: number; a: number; s: number; r: number; g: number; b: number };
export type Particles = THREE.Points & { userData: { update: (t: number) => void } };
/** 确定性粒子：fn(i, t, o) 填 o.x/y/z（米）、a 透明度、s 大小、r/g/b（可 >1 发光）。soft 柔边圆点，否则方形像素点。每帧 .userData.update(t) */
export function particles(n: number, fn: (i: number, t: number, o: ParticleOut) => void, o: { soft?: boolean; scale?: number; blend?: THREE.Blending } = {}) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3);
  const a = new Float32Array(n);
  const sz = new Float32Array(n);
  const col = new Float32Array(n * 3);
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("a", new THREE.BufferAttribute(a, 1));
  g.setAttribute("sz", new THREE.BufferAttribute(sz, 1));
  g.setAttribute("col", new THREE.BufferAttribute(col, 3));
  const m = new THREE.ShaderMaterial({
    uniforms: { scale: { value: o.scale ?? 1 }, soft: { value: o.soft ? 1 : 0 }, pr: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: o.blend ?? THREE.AdditiveBlending,
    vertexShader: `attribute float a, sz; attribute vec3 col; varying float vA; varying vec3 vC; uniform float scale, pr; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * mv; gl_PointSize = sz * scale * pr * 400. / -mv.z; vA = a; vC = col; }`,
    fragmentShader: `varying float vA; varying vec3 vC; uniform float soft; void main(){ vec2 d = gl_PointCoord - .5; float r = length(d) * 2.; float m = soft > .5 ? pow(max(0., 1. - r), 1.6) : step(max(abs(d.x), abs(d.y)), .5); gl_FragColor = vec4(vC * vA * m, soft > .5 ? m * vA : vA); }`,
  });
  const p = new THREE.Points(g, m) as unknown as Particles;
  p.frustumCulled = false;
  const tmp: ParticleOut = { x: 0, y: 0, z: 0, a: 0, s: 1, r: 1, g: 1, b: 1 };
  p.userData.update = (t: number) => {
    for (let i = 0; i < n; i++) {
      tmp.a = 1;
      tmp.s = 1;
      fn(i, t, tmp);
      pos[i * 3] = tmp.x;
      pos[i * 3 + 1] = tmp.y;
      pos[i * 3 + 2] = tmp.z;
      a[i] = tmp.a;
      sz[i] = tmp.s;
      col[i * 3] = tmp.r;
      col[i * 3 + 1] = tmp.g;
      col[i * 3 + 2] = tmp.b;
    }
    g.attributes.position.needsUpdate = true;
    g.attributes.a.needsUpdate = true;
    g.attributes.sz.needsUpdate = true;
    g.attributes.col.needsUpdate = true;
  };
  return p;
}

export type Rain = THREE.LineSegments & { userData: { update: (t: number, wind?: [number, number]) => void } };
/** 斜雨：box = [x0, y0, z0, x1, y1, z1]；update(t, [风x, 0]) */
export function rain(n: number, bx: [number, number, number, number, number, number], o: { color?: string; opacity?: number; speed?: number; len?: number; seed?: number } = {}) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 6);
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const m = new THREE.LineBasicMaterial({ color: o.color ?? "#9fb4d0", transparent: true, opacity: o.opacity ?? 0.35, depthWrite: false, blending: THREE.AdditiveBlending });
  const L = new THREE.LineSegments(g, m) as unknown as Rain;
  L.frustumCulled = false;
  const R = mulberry(o.seed ?? 9);
  const seeds = [...Array(n)].map(() => [R(), R(), R(), 0.7 + R() * 0.6]);
  L.userData.update = (t, wind = [-6, 0]) => {
    const [x0, y0, z0, x1, y1, z1] = bx;
    const H = y1 - y0;
    const sp = o.speed ?? 22;
    const len = o.len ?? 0.9;
    for (let i = 0; i < n; i++) {
      const s = seeds[i];
      const ph = (((s[1] * H - t * sp * s[3]) % H) + H) % H;
      const y = y0 + ph;
      const dt = (H - ph) / (sp * s[3]);
      const x = x0 + ((((s[0] * (x1 - x0) + wind[0] * dt) % (x1 - x0)) + (x1 - x0)) % (x1 - x0));
      const z = z0 + s[2] * (z1 - z0);
      const vx = (wind[0] / sp) * len;
      pos.set([x, y, z, x - vx, y + len, z], i * 6);
    }
    g.attributes.position.needsUpdate = true;
  };
  return L;
}

export type BeamCard = THREE.Mesh & { userData: { aim: (origin: THREE.Vector3, dir: THREE.Vector3, cam: THREE.Camera) => number } };
/** 光带卡片：沿轴线的条带，始终把宽面朝相机；正对相机时返回的侧向系数→0，用它乘亮度，交给光晕接力。
 *  每帧：const side = b.userData.aim(起点, 方向, cam); (b.material as ShaderMaterial).uniforms.k.value = 亮度 * side ** 1.5 */
export function beamCard(len: number, w0: number, w1: number, col: string, o: { k?: number; fall?: number } = {}) {
  const geo = new THREE.BufferGeometry();
  const N = 16;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const uu = i / N;
    const w = w0 + (w1 - w0) * uu;
    pos.push(uu * len, -w / 2, 0, uu * len, w / 2, 0);
    uv.push(uu, 0, uu, 1);
    if (i < N) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const m = new THREE.ShaderMaterial({
    uniforms: { col: { value: new THREE.Color(col) }, k: { value: o.k ?? 0.5 }, t: { value: 0 }, fall: { value: o.fall ?? 1.2 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `varying vec2 vUv; uniform vec3 col; uniform float k, t, fall;
      void main(){ float e = 1. - abs(vUv.y * 2. - 1.); e = e * e * (3. - 2. * e); float a = pow(max(1. - vUv.x, 0.001), fall) * smoothstep(0., .04, vUv.x);
        float dust = .85 + .15 * sin(vUv.x * 60. - t * 1.3) * sin(vUv.y * 9. + t * .5);
        gl_FragColor = vec4(col * max(k, 0.) * e * a * dust, 1.); }`,
  });
  const mesh = new THREE.Mesh(geo, m) as unknown as BeamCard;
  mesh.frustumCulled = false;
  const D = new THREE.Vector3();
  const V = new THREE.Vector3();
  const Nn = new THREE.Vector3();
  const B = new THREE.Vector3();
  const M4 = new THREE.Matrix4();
  mesh.userData.aim = (origin, dir, cam) => {
    D.copy(dir).normalize();
    V.copy(cam.position).sub(origin);
    const vl = V.length();
    V.divideScalar(vl);
    Nn.copy(V).addScaledVector(D, -V.dot(D));
    if (Nn.lengthSq() < 1e-8) Nn.set(0, 1, 0);
    Nn.normalize();
    B.crossVectors(Nn, D).normalize();
    M4.makeBasis(D, B, Nn);
    mesh.quaternion.setFromRotationMatrix(M4);
    mesh.position.copy(origin);
    return Math.sqrt(Math.max(0, 1 - Math.pow(V.dot(D), 2)));
  };
  return mesh;
}
