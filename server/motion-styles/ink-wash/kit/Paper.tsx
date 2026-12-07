// 宣纸合成器：每个画面三张墨层（wet / dry / col），在显卡上乘到程序化宣纸上。
// 湿墨 12 点泊松模糊晕开 + 边缘积墨 + 颗粒；干墨纤维抖动 + 纸齿咬边；朱砂印泥不匀；
// 两套画面 A/B 用"墨晕"蒙版转场（新画面从一团正在扩散的墨里长出来，前沿一圈深色水线）；暗角、暖调。
// 画面只由帧决定：每帧清空墨层、调用 paint 重画、上传、合成。
import React, { useMemo } from "react";
import * as THREE from "three";
import { ThreeCanvas } from "@remotion/three";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { layerSet, Layers } from "./layers";
import { PAPER } from "./theme";

const VS = `in vec3 position; out vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
const FS = `precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D wA, dA, cA, wB, dB, cB;
uniform vec2 res;
uniform vec3 paperX;           // 纸纹偏移(px) + 缩放
uniform vec3 paperXB;
uniform vec2 bleed;            // A/B 晕染半径 px
uniform vec2 rim;              // A/B 积边强度
uniform vec4 trans;            // 转场：cx, cy, R(px), on
uniform vec4 rev;              // A 画面的墨晕显现：cx, cy, R, on
uniform vec2 shake; uniform float flash, fade, vig, warm;
uniform vec3 paperCol;
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0., w = .5; for(int i=0;i<5;i++){ a += w*vn(p); p = p*2.03 + 17.1; w *= .5; } return a; }
// 纸：大块云纹 + 三个方向的长纤维 + 细颗粒
float fiber(vec2 p, float ang){ float c = cos(ang), s = sin(ang); vec2 q = vec2(c*p.x + s*p.y, -s*p.x + c*p.y);
  float n = vn(vec2(q.x*.018, q.y*.9)); return smoothstep(.78, .95, n); }
vec3 paper(vec2 fc, vec3 X){
  vec2 p = (fc + X.xy) / X.z;
  float fine = clamp(X.z*1.2, 0., 1.);                 // 缩小时淡出细纹，防闪烁
  float cloud = fbm(p*.0028) - .5, cloud2 = fbm(p*.011 + 3.) - .5;
  float fb = fiber(p, .35) + fiber(p + 91., 2.1) * .8 + fiber(p*1.7 + 13., 1.2) * .6;
  float grain = vn(p*.9) - .5;
  vec3 c = paperCol * (1. + cloud*.07 + cloud2*.03*fine + grain*.035*fine);
  c += vec3(.018,.016,.012) * fb * fine;
  c -= vec3(.012,.014,.018) * smoothstep(.65,.9, vn(p*.05 + 7.)) * fine;   // 纸浆暗斑
  return c;
}
const vec2 PD[12] = vec2[](vec2(-.326,-.406), vec2(-.840,-.074), vec2(-.696,.457), vec2(-.203,.621), vec2(.962,-.195), vec2(.473,-.480),
  vec2(.519,.767), vec2(.185,-.893), vec2(.507,.064), vec2(.896,.412), vec2(-.322,-.933), vec2(-.792,-.598));
float revealM(vec2 fc){
  if (rev.w < .5) return 1.;
  float d = length(fc - rev.xy); float n = fbm(fc*.004 + 5.)*.55 + fbm(fc*.02)*.25;
  float dn = d * (.7 + n) ;
  return 1. - smoothstep(rev.z*.92, rev.z, dn);
}
// 一套画面的墨色密度（0..1）与朱砂层
float inkD(sampler2D W, sampler2D D, vec2 fc, float R, float rimK, vec3 X, bool isA){
  vec2 p = (fc + X.xy) / X.z;
  vec2 disp = vec2(fbm(p*.012), fbm(p*.012 + 31.)) - .5;
  vec2 feather = vec2(vn(p*.21), vn(p*.21 + 7.)) - .5;
  vec2 q = fc + disp * R * 1.1 + feather * R * .35;
  float a = 0., b = 0.;
  for (int i = 0; i < 12; i++) {
    vec2 o1 = q + PD[i] * R * .5, o2 = q + PD[i] * R * 1.35;
    float m1 = 1., m2 = 1.;
    if (isA && rev.w > .5) { m1 = revealM(o1); m2 = revealM(o2); }
    a += texture(W, o1 / res).a * m1; b += texture(W, o2 / res).a * m2;
  }
  a /= 12.; b /= 12.;
  float s0 = texture(W, q / res).a * ((isA && rev.w > .5) ? revealM(q) : 1.);
  float edge = max(0., a - b);
  float g1 = vn(p*.35), g2 = fbm(p*.06);
  float wet = mix(s0, a, .72) * (.86 + .22*g2) + edge * rimK * (.8 + .5*g1) + b * .10;
  // 干墨：纤维抖动 + 纸纹咬边
  vec2 j = vec2(vn(p*.7), vn(p*.7 + 5.)) - .5;
  float dry = texture(D, (fc + j * 1.6) / res).a;
  if (isA && rev.w > .5) dry *= revealM(fc);
  float tooth = smoothstep(.62, .9, vn(p*.55 + 3.)) * .45;
  dry *= 1. - tooth * (1. - dry*.5);
  // 显现前沿的积墨水线
  float front = 0.;
  if (isA && rev.w > .5) { float m = revealM(fc); front = m * (1. - smoothstep(.0, .6, m)) ; }
  return clamp(1. - (1. - clamp(wet,0.,1.)) * (1. - clamp(dry,0.,1.)), 0., 1.);
}
vec3 inkCol(float D){ return mix(vec3(.52,.55,.58), vec3(.075,.068,.062), smoothstep(.0, .85, D)); }
vec3 shade(vec3 pc, float D, vec4 col, vec2 fc, vec3 X){
  vec3 c = pc * mix(vec3(1.), inkCol(D), clamp(D*1.05, 0., 1.));
  vec2 p = (fc + X.xy) / X.z;
  float sp = smoothstep(.2, .45, vn(p*.8 + 11.)) * .25 + .75;        // 印泥/颜料吃纸不匀
  c = mix(c, col.rgb * (pc / paperCol) , col.a * sp);
  return c;
}
void main(){
  vec2 fc = vec2(vUv.x, 1. - vUv.y) * res; fc += shake;
  vec3 pa = paper(fc, paperX);
  float DA = inkD(wA, dA, fc, bleed.x, rim.x, paperX, true);
  vec4 CA = texture(cA, fc / res);
  vec3 c = shade(pa, DA, CA, fc, paperX);
  if (trans.w > .5) {
    vec3 pb = paper(fc, paperXB);
    float DB = inkD(wB, dB, fc, bleed.y, rim.y, paperXB, false);
    vec4 CB = texture(cB, fc / res);
    vec3 cb = shade(pb, DB, CB, fc, paperXB);
    float d = length(fc - trans.xy);
    float n = fbm(fc*.0028 + 2.)*.7 + fbm(fc*.009 + 9.)*.2;
    float dn = d * (.72 + n);
    float m = 1. - smoothstep(trans.z*.9, trans.z, dn);
    float band = exp(-pow((dn - trans.z*.95)/(trans.z*.05 + 14.), 2.)) * .6;
    c = mix(c, cb, m);
    c *= 1. - band * .38 * smoothstep(0., 40., trans.z) * (1. - smoothstep(res.x*1.1, res.x*1.5, trans.z));
  }
  // 暗角 + 旧纸暖调
  vec2 uv = vUv - .5;
  c *= 1. - vig * dot(uv*vec2(1.,.9), uv*vec2(1.,.9)) * 1.2;
  c = mix(c, c * vec3(1.02, .99, .94), warm);
  c = mix(c, paperCol, flash);
  c = mix(c, vec3(0.), fade);
  o = vec4(clamp(c, 0., 1.), 1.);
}`;

/** paint 回调拿到的上下文 */
export type PaintCtx = {
  /** 镜头内帧号、秒 */ f: number; t: number; fps: number;
  W: number; H: number;
  /** 尺寸系数：min(W,H)/1080（所有笔宽、字号乘它，横竖屏通用） */ u: number;
  /** 一拍二的时间（人物用）：floor(f/2)*2/fps */ t2: number;
};
export type InkPaperProps = {
  /** 画这一帧：往 L 的墨层里画（L 已清空） */
  paint: (L: Layers, c: PaintCtx) => void;
  /** 墨晕转场的下一个画面（trans 生效时才画） */
  paintB?: (L: Layers, c: PaintCtx) => void;
  /** 墨晕转场：新画面 B 从 (x,y) 一团墨里长出，r 是当前半径 px（0 → 约 1.5×画面宽 盖满）。null 不转场 */
  trans?: { x: number; y: number; r: number } | null;
  /** 画面 A 自己的墨晕显现（整幅画从一滴墨里长出来）。null 不用 */
  reveal?: { x: number; y: number; r: number } | null;
  /** 湿墨晕开半径 px（1080p 下默认 6） */ bleed?: number;
  /** 边缘积墨 0..1.5（默认 .8） */ rim?: number;
  /** 暗角（默认 .22） */ vig?: number;
  /** 旧纸暖调（默认 .5） */ warm?: number;
  /** 纸纹偏移和缩放 [x, y, s]：镜头平移时传相机位移，纸纹跟着画走（锚在世界上） */ paper?: number[];
  paperB?: number[];
  /** 画面震动 px */ shake?: number[];
  /** 闪白 0..1 / 淡到黑 0..1 */ flash?: number; fade?: number;
  /** 纸色 rgb 0..1（默认 PAPER.rgb） */ paperColor?: number[];
};

const Compositor: React.FC<InkPaperProps & { W: number; H: number }> = (p) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { W, H } = p;
  const res = useMemo(() => {
    const A = layerSet(W, H), B = layerSet(W, H);
    const tex = [A.wet, A.dry, A.col, B.wet, B.dry, B.col].map((cv) => {
      const t = new THREE.CanvasTexture(cv);
      t.flipY = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    });
    const U: Record<string, { value: unknown }> = {
      wA: { value: tex[0] }, dA: { value: tex[1] }, cA: { value: tex[2] }, wB: { value: tex[3] }, dB: { value: tex[4] }, cB: { value: tex[5] },
      res: { value: new THREE.Vector2(W, H) }, paperX: { value: new THREE.Vector3(0, 0, 1) }, paperXB: { value: new THREE.Vector3(0, 0, 1) },
      bleed: { value: new THREE.Vector2(6, 6) }, rim: { value: new THREE.Vector2(0.8, 0.8) },
      trans: { value: new THREE.Vector4(0, 0, 0, 0) }, rev: { value: new THREE.Vector4(0, 0, 0, 0) }, shake: { value: new THREE.Vector2(0, 0) },
      flash: { value: 0 }, fade: { value: 0 }, vig: { value: 0.22 }, warm: { value: 0.5 }, paperCol: { value: new THREE.Vector3(...PAPER.rgb) },
    };
    const mat = new THREE.RawShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: U, glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false });
    const geo = new THREE.PlaneGeometry(2, 2);
    return { A, B, tex, U, mat, geo };
  }, [W, H]);
  const u = Math.min(W, H) / 1080;
  const ctx: PaintCtx = { f: frame, t: frame / fps, fps, W, H, u, t2: (Math.floor(frame / 2) * 2) / fps };
  const { A, B, tex, U } = res;
  A.clear(); p.paint(A, ctx);
  const tr = p.trans && p.paintB ? p.trans : null;
  if (tr) { B.clear(); p.paintB!(B, ctx); }
  tex.forEach((t, i) => { if (i < 3 || tr) t.needsUpdate = true; });
  const set = (k: string, v: unknown) => { U[k].value = v; };
  const px = p.paper ?? [0, 0, 1], pb = p.paperB ?? [0, 0, 1];
  (U.paperX.value as THREE.Vector3).set(px[0], px[1], px[2] ?? 1);
  (U.paperXB.value as THREE.Vector3).set(pb[0], pb[1], pb[2] ?? 1);
  const bl = (p.bleed ?? 6) * u;
  (U.bleed.value as THREE.Vector2).set(bl, bl);
  (U.rim.value as THREE.Vector2).set(p.rim ?? 0.8, p.rim ?? 0.8);
  (U.trans.value as THREE.Vector4).set(tr?.x ?? 0, tr?.y ?? 0, tr?.r ?? 0, tr ? 1 : 0);
  const rv = p.reveal;
  (U.rev.value as THREE.Vector4).set(rv?.x ?? 0, rv?.y ?? 0, rv?.r ?? 0, rv ? 1 : 0);
  const sk = p.shake ?? [0, 0];
  (U.shake.value as THREE.Vector2).set(sk[0], sk[1]);
  set("flash", p.flash ?? 0); set("fade", p.fade ?? 0); set("vig", p.vig ?? 0.22); set("warm", p.warm ?? 0.5);
  const pc = p.paperColor ?? PAPER.rgb;
  (U.paperCol.value as THREE.Vector3).set(pc[0], pc[1], pc[2]);
  return <mesh geometry={res.geo} material={res.mat} frustumCulled={false} />;
};

/** 一整张宣纸画面（全屏）。镜头里放在最底层，字幕等 DOM 叠在上面 */
export const InkPaper: React.FC<InkPaperProps> = (props) => {
  const { width, height } = useVideoConfig();
  return (
    <ThreeCanvas width={width} height={height} style={{ position: "absolute", left: 0, top: 0 }} flat linear
      gl={{ antialias: false, alpha: false, preserveDrawingBuffer: true }}
      onCreated={({ gl }) => { gl.setClearColor(PAPER.hex, 1); }}>
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <Compositor {...props} W={width} H={height} />
    </ThreeCanvas>
  );
};

/** 镜头外框：纸色底 + 字体。<InkShot><InkPaper …/><InkTitle …/><InkCaptions …/></InkShot> */
export const InkShot: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill style={{ background: PAPER.hex, overflow: "hidden", fontFamily: '"Noto Sans CJK SC", sans-serif' }}>{children}</AbsoluteFill>
);
