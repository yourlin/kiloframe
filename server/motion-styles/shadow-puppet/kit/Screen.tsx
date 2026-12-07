// 皮影幕布：画面 = 色调映射( 灯光场 × 驴皮透射率 × 布纹 ) + 前景层，再加暖色辉光、暖暗角、饱和、S 曲线和颗粒。
// 透射率画布起白，皮片用 multiply 画上去（镂空最亮、重叠更暗）；前景层（戏台木框、观众、幕后、立柱）不透光，直接盖在上面。
// 两张画布每帧由 draw / front 回调重画，作为贴图交给 ThreeCanvas 里的一个全屏着色器。
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { ThreeCanvas } from '@remotion/three';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { canvas } from './carve';
import { Mat } from './lib';
import { LIGHT } from './theme';
import { Cam3, Lamp, camMatrix, clothRect, exposureFor, unitK } from './motion';

export type ScreenCtx = {
  /** 镜头内秒数 */
  t: number;
  frame: number;
  /** 画面宽高（像素） */
  W: number;
  H: number;
  /** 1 幕布单位 = k × zoom 像素（模糊、线宽乘它） */
  k: number;
  /** 布的范围（幕布坐标） */
  rect: number[];
};
export type ShadowScreenProps = {
  /** 镜头 [cx, cy, zoom]（幕布坐标），默认看布中心、zoom 1 */
  cam?: Cam3;
  /** 灯（幕布坐标），最多 10 盏 */
  lamps: Lamp[];
  /** 画透射率画布（起白）：皮件用 multiply；C = 镜头矩阵 */
  draw: (g: CanvasRenderingContext2D, C: Mat, ctx: ScreenCtx) => void;
  /** 画前景层（透明起）：戏台框、观众、立柱、幕后的暗场和剪影 */
  front?: (g: CanvasRenderingContext2D, C: Mat, ctx: ScreenCtx) => void;
  /** 布的范围（默认横屏 0,0,1920,1080，竖屏 0,0,1080,1920） */
  rect?: number[];
  /** 从幕后看（左右镜像） */
  mirror?: boolean;
  /** 曝光（默认 1.75 / √亮灯总强度） */
  expo?: number;
  /** 热浪扭曲 0～3.2（只在燃烧时用） */
  haze?: number;
  bloom?: number;
  vign?: number;
  sat?: number;
  contrast?: number;
  grain?: number;
  /** 布纹强度 0～1（默认 1） */
  cloth?: number;
  /** 淡到 fadeColor：0～1（闪暖白、黑场） */
  fade?: number;
  fadeColor?: [number, number, number];
  sigB?: number;
  sigC?: number;
  amb?: number;
};

const VS = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FS = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tr, front;
uniform vec2 res; uniform vec3 cam; uniform float unitK; uniform vec4 rect;
uniform vec4 lamps[10]; uniform float sigB, sigC, amb, expo, haze, time, cloth, fade, mir;
uniform vec3 lcol, hotcol, fadeCol, bcol;
uniform float bloom, thr, vign, sat, contrast, grain;
float h2(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.0; for (int i=0;i<4;i++){ s += a*vn(p); p *= 2.03; a *= .5; } return s; }
vec3 lampAt(vec2 s){
  float Ls = 0.0, Lh = 0.0, tot = 0.0;
  for (int k=0;k<10;k++){ vec4 lp = lamps[k]; if (lp.z <= 0.0) continue; vec2 d = s - lp.xy; float r2 = dot(d,d);
    Ls += lp.z * exp(-r2/(2.0*sigB*sigB)); Lh += lp.z * lp.w * exp(-r2/(2.0*sigC*sigC)); tot += lp.z; }
  return (Ls + amb*tot) * lcol + Lh * hotcol;
}
vec3 bright(vec3 c){ float l = dot(c, vec3(.3,.55,.15)); return c * smoothstep(thr, thr+.2, l); }
void main(){
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * res;                       // 像素（y 向下）
  float z = cam.z * unitK;
  vec2 s = cam.xy + (px - res*.5) / z * vec2(mir, 1.0);          // 幕布坐标
  vec4 F = texture2D(front, vUv);
  vec2 hz = vec2(vn(s*.018 + vec2(0.0, time*2.6)) - .5, vn(s*.021 + vec2(5.0, time*3.1)) - .5) * haze;
  vec2 tuv = vUv + vec2(hz.x, -hz.y) * z / res;
  vec3 Tr = texture2D(tr, tuv).rgb;
  vec3 L = lampAt(s);
  float th = .5 + .5*sin(s.x*2.6 + vn(s*.35)*2.0) * sin(s.y*2.6 + vn(s.yx*.35)*2.0);
  float cl = 1.0 - cloth*(.05*th + .05*vn(s*1.7) + .09*(fbm(s*.0045) - .5) + .03*(h2(floor(s*1.3)) - .5));
  float ed = smoothstep(0.0, 70.0, s.x-rect.x) * smoothstep(0.0, 70.0, rect.z-s.x) * smoothstep(0.0, 60.0, s.y-rect.y) * smoothstep(0.0, 60.0, rect.w-s.y);
  float inside = step(rect.x, s.x) * step(s.x, rect.z) * step(rect.y, s.y) * step(s.y, rect.w);
  float gain = cl * (.62 + .38*ed) * expo * inside;
  vec3 c = 1.0 - exp(-L * Tr * gain);
  // 辉光：透射率贴图的三级模糊（mip 3/4/5，每级 9 点）各自过阈值，暖色叠加
  vec3 B = vec3(0.0);
  float wts[3]; wts[0] = .5; wts[1] = .7; wts[2] = .8;
  for (int lv = 0; lv < 3; lv++) {
    float lod = 3.0 + float(lv);
    vec2 st = exp2(lod) / res * 1.2;
    vec3 acc = vec3(0.0);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 o = vec2(float(i), float(j)) * st;
      float w = (i == 0 && j == 0) ? .25 : ((i == 0 || j == 0) ? .125 : .0625);
      acc += w * textureLod(tr, tuv + o, lod).rgb;
    }
    B += wts[lv] * bright(1.0 - exp(-L * acc * gain));
  }
  c = mix(c, F.rgb, F.a);
  c += B * bloom * bcol * (1.0 - F.a * .7);
  c = clamp(c, 0.0, 1.0);
  float l = dot(c, vec3(.299,.587,.114)); c = mix(vec3(l), c, sat);
  c = mix(c, c*c*(3.0-2.0*c), contrast);
  vec2 d = vUv - .5; float vv = vign * smoothstep(.25, .95, dot(d*vec2(1.25*res.x/res.y/1.7778, 1.0), d*vec2(1.25*res.x/res.y/1.7778, 1.0))*2.2);
  c *= mix(vec3(1.0), vec3(.7, .47, .25), vv);
  c += (h2(px + fract(time*7.31)*311.0) - .5) * grain;
  c = mix(c, fadeCol, fade);
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

type Uniforms = Record<string, { value: any }>;

const Quad: React.FC<{ mat: THREE.ShaderMaterial }> = ({ mat }) => {
  const geo = useMemo(() => new THREE.PlaneGeometry(2, 2), []);
  return <mesh geometry={geo} material={mat} frustumCulled={false} />;
};

/** 皮影幕布：每个镜头一个。回调里画皮件和前景，灯、镜头、后期由参数决定 */
export const ShadowScreen: React.FC<ShadowScreenProps> = (p) => {
  const frame = useCurrentFrame();
  const { width: W, height: H, fps } = useVideoConfig();
  const t = frame / fps;
  const res = useMemo(() => {
    const [trc, trg] = canvas(W, H), [frc, frg] = canvas(W, H);
    const mk = (c: HTMLCanvasElement, mip: boolean) => {
      const x = new THREE.CanvasTexture(c);
      x.colorSpace = THREE.NoColorSpace;
      x.generateMipmaps = mip;
      x.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      x.magFilter = THREE.LinearFilter;
      x.wrapS = x.wrapT = THREE.ClampToEdgeWrapping;
      return x;
    };
    const trT = mk(trc, true), frT = mk(frc, false);
    const u: Uniforms = {
      tr: { value: trT }, front: { value: frT }, res: { value: new THREE.Vector2(W, H) }, cam: { value: new THREE.Vector3() },
      unitK: { value: 1 }, rect: { value: new THREE.Vector4() }, lamps: { value: Array.from({ length: 10 }, () => new THREE.Vector4()) },
      sigB: { value: 0 }, sigC: { value: 0 }, amb: { value: 0 }, expo: { value: 1 }, haze: { value: 0 }, time: { value: 0 }, cloth: { value: 1 },
      fade: { value: 0 }, mir: { value: 1 }, lcol: { value: new THREE.Vector3() }, hotcol: { value: new THREE.Vector3() }, fadeCol: { value: new THREE.Vector3() },
      bcol: { value: new THREE.Vector3() }, bloom: { value: 0 }, thr: { value: 0 }, vign: { value: 0 }, sat: { value: 1 }, contrast: { value: 0 }, grain: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: u, depthTest: false, depthWrite: false });
    return { trc, trg, frc, frg, trT, frT, u, mat };
  }, [W, H]);

  const cam: Cam3 = p.cam ?? [clothRect(W, H)[2] / 2, clothRect(W, H)[3] / 2, 1];
  const rect = p.rect ?? clothRect(W, H);
  const mir = p.mirror ? -1 : 1;
  const C = camMatrix(cam, W, H, mir);
  const ctx: ScreenCtx = { t, frame, W, H, k: cam[2] * unitK(W, H), rect };
  // 透射率画布：起白，皮件 multiply
  const g = res.trg;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.filter = 'none'; g.globalCompositeOperation = 'source-over';
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  p.draw(g, C, ctx);
  const f = res.frg;
  f.setTransform(1, 0, 0, 1, 0, 0); f.globalAlpha = 1; f.filter = 'none'; f.globalCompositeOperation = 'source-over';
  f.clearRect(0, 0, W, H);
  if (p.front) p.front(f, C, ctx);
  res.trT.needsUpdate = true;
  res.frT.needsUpdate = true;

  const u = res.u;
  u.cam.value.set(cam[0], cam[1], cam[2]);
  u.unitK.value = unitK(W, H);
  u.rect.value.set(rect[0], rect[1], rect[2], rect[3]);
  const lamps = p.lamps.slice(0, 10);
  (u.lamps.value as THREE.Vector4[]).forEach((v, i) => {
    const l = lamps[i];
    if (l) v.set(l[0], l[1], Math.max(0, l[2]), l[3] ?? LIGHT.core); else v.set(0, 0, 0, 0);
  });
  u.sigB.value = p.sigB ?? LIGHT.sigB;
  u.sigC.value = p.sigC ?? LIGHT.sigC;
  u.amb.value = p.amb ?? LIGHT.amb;
  u.expo.value = p.expo ?? exposureFor(lamps);
  u.haze.value = p.haze ?? 0;
  u.time.value = t;
  u.cloth.value = p.cloth ?? 1;
  u.fade.value = p.fade ?? 0;
  u.mir.value = mir;
  u.lcol.value.set(...LIGHT.lcol);
  u.hotcol.value.set(...LIGHT.hotcol);
  u.fadeCol.value.set(...(p.fadeColor ?? LIGHT.fadeWarm));
  u.bcol.value.set(...LIGHT.bcol);
  u.bloom.value = p.bloom ?? LIGHT.bloom;
  u.thr.value = LIGHT.thr;
  u.vign.value = p.vign ?? LIGHT.vign;
  u.sat.value = p.sat ?? LIGHT.sat;
  u.contrast.value = p.contrast ?? LIGHT.contrast;
  u.grain.value = p.grain ?? LIGHT.grain;
  void fps;

  return (
    <ThreeCanvas
      width={W}
      height={H}
      style={{ position: 'absolute', left: 0, top: 0 }}
      flat
      linear
      gl={{ antialias: false, alpha: false, preserveDrawingBuffer: true }}
      orthographic
      camera={{ position: [0, 0, 1], near: 0.1, far: 10 }}
    >
      <Quad mat={res.mat} />
    </ThreeCanvas>
  );
};
