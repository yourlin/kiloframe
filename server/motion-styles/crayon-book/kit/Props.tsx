// 绘本道具和角色：孩子式透视的房子、圆树、草地、物件的脸、大圆脸（月亮 / 太阳 / 星球）、小孩、小羊、白蜡星星、星星、梯子、箭头、花、云。
// 都用世界坐标、放在 <Layer> 里。lineDraw / fillDraw 是画出进度（用 useShotTime().d 算，12 fps 步进）。
import React from "react";
import { CrayonFill, CrayonLine, Dab, Knock, Part } from "./Crayon";
import { curve, ellipse, handCircle, lerp2, Pt, scallop, starPts, tube } from "./geom";
import { clamp, hash, mulberry } from "./noise";
import { K } from "./theme";

type Draw = {
  /** 轮廓画出进度 0..1 */
  lineDraw?: number;
  /** 涂色进度 0..1 */
  fillDraw?: number;
};
const pr = (v: number, a: number, b: number) => clamp((v - a) / (b - a));
const mk = (x: number, y: number, u: number) => (px: number, py: number): Pt => [x + px * u, y + py * u];

// ———————————————— 房子 ————————————————
export type ChildHouseProps = Draw & {
  /** 山墙底边中点（地面）的世界坐标 */
  x: number;
  y: number;
  /** 缩放，1 = 山墙宽 400、到屋脊约 590 高 */
  sc?: number;
  wall?: string;
  roof?: string;
  /** 窗里亮灯的进度 0..1（涂黄 + 粉窗帘） */
  windowLit?: number;
  /** 侧墙在右边（默认）还是左边 */
  flip?: boolean;
};

/** 孩子式透视的房子：山墙正面 + 斜着的侧墙 + 大屋顶 + 烟囱 + 门 + 阁楼圆窗 + 侧墙窗 */
export const ChildHouse: React.FC<ChildHouseProps> = ({ x, y, sc = 1, wall = K.ochre, roof = K.red, windowLit = 1, lineDraw = 1, fillDraw = 1, flip }) => {
  const P = (px: number, py: number): Pt => [x + (flip ? -1 : 1) * (px - 1100) * sc, y + (py - 1640) * sc];
  const A = P(1100, 1050), B = P(1720, 1010), C = P(1950, 1318), D = P(1320, 1360), Le = P(870, 1360);
  const wl = 900, wr = 1300, wt = 1345, g = 1640, sr = 1900;
  const side = [P(wr, wt + 8), P(sr, wt - 28), P(sr, g), P(wr, g)];
  const gable = [P(wl, g), P(wl, wt), A, P(wr, wt), P(wr, g)];
  const roofP = [A, B, C, D];
  const eave = [Le, A, D, P(1290, 1364), P(1100, 1086), P(900, 1364)];
  const chim = [P(1212, 928), P(1294, 928), P(1294, 1072), P(1212, 1082)];
  const cap = [P(1200, 912), P(1306, 912), P(1306, 940), P(1200, 940)];
  const door = [P(1058, 1640), P(1058, 1512), P(1080, 1494), P(1128, 1494), P(1150, 1512), P(1150, 1640)];
  const win = [P(1440, 1420), P(1680, 1406), P(1680, 1592), P(1440, 1602)];
  const att = ellipse(P(1100, 1210)[0], P(1100, 1210)[1], 44 * sc, 44 * sc, 30);
  const hf = fillDraw, hl = lineDraw;
  const lw = 8;
  return (
    <g>
      <CrayonFill poly={side} col={wall} p={0.8} gap={10} w={12} ang={0.3} seed={50} draw={hf} boil={0} cross crossP={0.5} />
      <CrayonFill poly={gable} col={wall} p={0.82} gap={10} w={12} ang={-0.5} seed={51} draw={hf} boil={0} cross crossP={0.5} />
      <CrayonFill poly={roofP} col={roof} p={0.78} gap={11} w={13} ang={0.62} seed={52} draw={hf} boil={0} />
      <CrayonFill poly={eave} col={roof} p={0.85} gap={7} w={9} ang={1.3} seed={53} draw={hf} boil={0} />
      <CrayonFill poly={chim} col={K.brown} p={0.8} gap={8} w={10} ang={1.5} seed={54} draw={hf} boil={0} />
      <CrayonFill poly={cap} col={roof} p={0.9} gap={6} w={8} seed={55} draw={hf} boil={0} />
      <CrayonFill poly={door} col={K.brown} p={0.85} gap={8} w={10} ang={1.45} seed={56} draw={hf} boil={0} />
      <CrayonFill poly={att} col={K.sky} p={0.7} gap={7} w={9} seed={57} draw={hf} boil={0} />
      <CrayonFill poly={win} col={windowLit > 0 ? K.yellow : K.sky} p={0.9} gap={8} w={11} ang={0.4} seed={58} draw={windowLit > 0 ? windowLit : hf} boil={0} cross crossP={0.6} />
      {windowLit > 0.6 ? (
        <>
          <CrayonFill poly={[P(1446, 1424), P(1500, 1422), P(1470, 1520), P(1446, 1560)]} col={K.pink} p={0.85} gap={6} w={8} seed={59} boil={0} />
          <CrayonFill poly={[P(1674, 1410), P(1620, 1412), P(1650, 1510), P(1674, 1550)]} col={K.pink} p={0.85} gap={6} w={8} seed={60} boil={0} />
        </>
      ) : null}
      <CrayonLine pts={[Le, A, D]} w={lw} seed={80} draw={hl} />
      <CrayonLine pts={[A, B, C, D]} w={lw} seed={81} draw={pr(hl, 0.1, 1)} />
      <CrayonLine pts={[P(wl, wt + 2), P(wl, g)]} w={lw} seed={82} draw={pr(hl, 0.2, 1)} />
      <CrayonLine pts={[P(wr, wt + 10), P(wr, g)]} w={lw} seed={83} draw={pr(hl, 0.25, 1)} />
      <CrayonLine pts={[P(sr, wt - 26), P(sr, g)]} w={lw} seed={84} draw={pr(hl, 0.3, 1)} />
      <CrayonLine pts={[P(wl - 20, g), P(sr + 20, g)]} w={lw} seed={85} draw={pr(hl, 0.35, 1)} />
      <CrayonLine pts={[...chim, chim[0]]} w={7} seed={86} draw={pr(hl, 0.4, 1)} />
      <CrayonLine pts={[...cap, cap[0]]} w={6} seed={87} draw={pr(hl, 0.45, 1)} />
      <CrayonLine pts={door} w={7} seed={88} draw={pr(hl, 0.5, 1)} />
      <CrayonLine pts={handCircle(P(1100, 1210)[0], P(1100, 1210)[1], 44 * sc, 90)} w={7} seed={90} draw={pr(hl, 0.55, 1)} />
      <CrayonLine pts={[P(1058, 1210), P(1142, 1210)]} w={5} seed={91} draw={pr(hl, 0.6, 1)} />
      <CrayonLine pts={[P(1100, 1168), P(1100, 1252)]} w={5} seed={92} draw={pr(hl, 0.62, 1)} />
      <CrayonLine pts={[...win, win[0]]} w={lw} seed={93} draw={pr(hl, 0.6, 1)} />
      <CrayonLine pts={[P(1430, 1606), P(1690, 1596)]} w={9} seed={94} draw={pr(hl, 0.7, 1)} col={K.brown} />
      {hl > 0.7 ? <Dab x={P(1136, 1575)[0]} y={P(1136, 1575)[1]} r={6 * sc} col={K.yellow} p={1} seed={89} /> : null}
      {hf > 0.5
        ? [1, 2, 3, 4].map((r) => {
            const u = r / 5;
            const a = lerp2(A, D, u), b = lerp2(B, C, u);
            return Array.from({ length: 9 }, (_, i) => {
              const q0 = lerp2(a, b, i / 9), q1 = lerp2(a, b, (i + 1) / 9);
              const m: Pt = [(q0[0] + q1[0]) / 2, (q0[1] + q1[1]) / 2 + 16 * sc];
              return <CrayonLine key={`${r}-${i}`} pts={[q0, m, q1]} w={4} seed={100 + r * 10 + i} col={K.brown} p={0.55} taper={0.3} />;
            });
          })
        : null}
    </g>
  );
};

// ———————————————— 树、草、花、云 ————————————————
/** 圆树：棕树干 + 扇贝边的树冠 + 红果子。x,y 是树干底部 */
export const RoundTree: React.FC<Draw & { x: number; y: number; sc?: number; crown?: string; fruit?: string | null; seed?: number }> = ({
  x, y, sc = 1, crown = K.green, fruit = K.red, seed = 30, lineDraw = 1, fillDraw = 1,
}) => {
  const P = mk(x, y, sc);
  const trunk = [P(-25, 0), P(-30, -220), P(30, -220), P(26, 0)];
  const cr = scallop(x, y - 350 * sc, 185 * sc, 165 * sc, 9, 0.09, 72);
  return (
    <g>
      <CrayonFill poly={trunk} col={K.brown} p={0.8} gap={9} w={11} ang={1.5} seed={seed} draw={fillDraw} boil={0} />
      <CrayonFill poly={cr} col={crown} p={0.72} gap={12} w={14} ang={0.8} seed={seed + 3} draw={fillDraw} boil={0} cross crossP={0.4} />
      <CrayonLine pts={[P(-25, 2), P(-28, -210)]} w={7} seed={seed + 1} draw={lineDraw} />
      <CrayonLine pts={[P(26, 2), P(28, -210)]} w={7} seed={seed + 2} draw={lineDraw} />
      <CrayonLine pts={cr} w={7.5} seed={seed + 4} draw={lineDraw} />
      {fruit && fillDraw > 0.7
        ? [[-70, -410], [70, -370], [-10, -280], [110, -460], [-110, -310]].map(([a, b], i) => <Dab key={i} x={P(a, b)[0]} y={P(a, b)[1]} r={13 * sc} col={fruit} p={0.85} seed={seed + 10 + i} boil={0} />)
        : null}
    </g>
  );
};

/** 草地：从 x0 到 x1、顶边在 y 附近起伏的一大片绿，带小草丛；flowers 给几朵花 */
export const Grass: React.FC<Draw & { x0: number; x1: number; y: number; bottom?: number; col?: string; seed?: number; tufts?: number; flowers?: number }> = ({
  x0, x1, y, bottom, col = K.green, seed = 11, tufts = 12, flowers = 4, lineDraw = 1, fillDraw = 1,
}) => {
  const top: Pt[] = [];
  for (let x = x0; x <= x1 + 1; x += 80) top.push([x, y + 14 * Math.sin(x * 0.013) + 10 * hash(x + seed)]);
  const yb = bottom ?? y + 400;
  const ground: Pt[] = [...top, [x1, yb], [x0, yb]];
  const R = mulberry(seed * 13);
  return (
    <g>
      <CrayonFill poly={ground} col={col} p={0.7} gap={12} w={13} ang={1.25} seed={seed} draw={fillDraw} boil={0} over={10} />
      <CrayonLine pts={top} w={7} seed={seed + 1} draw={lineDraw} col={col} p={0.95} />
      {Array.from({ length: tufts }, (_, i) => {
        const tx = x0 + (x1 - x0) * ((i + 0.5 + (R() - 0.5) * 0.6) / tufts), ty = y + 50 + R() * Math.max(10, Math.min(120, yb - y - 70));
        return <CrayonLine key={i} pts={[[tx - 10, ty + 8], [tx - 4, ty - 14], [tx + 2, ty + 6], [tx + 9, ty - 12], [tx + 14, ty + 8]]} w={4.5} seed={seed + 20 + i} col={col} p={0.9} draw={fillDraw} />;
      })}
      {fillDraw > 0.5
        ? Array.from({ length: flowers }, (_, i) => {
            const fx = x0 + (x1 - x0) * ((i + 0.5) / flowers) + (R() - 0.5) * 120, fy = y + 70 + R() * 80;
            return <Flower key={i} x={fx} y={fy} col={i % 2 ? K.yellow : K.pink} seed={seed + 60 + i * 7} />;
          })
        : null}
    </g>
  );
};

/** 小花：五片圆瓣 + 橙色花心 + 绿茎 */
export const Flower: React.FC<{ x: number; y: number; col?: string; r?: number; seed?: number }> = ({ x, y, col = K.pink, r = 11, seed = 60 }) => (
  <g>
    <CrayonLine pts={[[x, y + 40], [x + 2, y + 8]]} w={5} col={K.green} seed={seed} />
    {Array.from({ length: 5 }, (_, k) => {
      const a = (k / 5) * 6.28;
      return <Dab key={k} x={x + Math.cos(a) * r} y={y + Math.sin(a) * r} r={r * 0.75} col={col} p={0.85} seed={seed + k + 1} boil={0} />;
    })}
    <Dab x={x} y={y} r={r * 0.55} col={K.orange} p={0.9} seed={seed + 9} boil={0} />
  </g>
);

/** 云：扇贝边、白蜡涂一层（水彩下会显形）+ 天蓝轮廓 */
export const Cloud: React.FC<Draw & { x: number; y: number; w?: number; h?: number; col?: string; line?: string; seed?: number }> = ({
  x, y, w = 260, h = 110, col = K.white, line = K.sky, seed = 200, lineDraw = 1, fillDraw = 1,
}) => {
  const pts = scallop(x, y, w / 2, h / 2, 7, 0.16, 84);
  return (
    <g>
      <Knock poly={pts} />
      <CrayonFill poly={pts} col={col} p={1} gap={8} w={11} seed={seed} draw={fillDraw} boil={0} />
      <CrayonLine pts={pts} w={6} col={line} seed={seed + 1} draw={lineDraw} />
    </g>
  );
};

// ———————————————— 脸 ————————————————
export type FaceProps = {
  x: number;
  y: number;
  /** 脸的尺寸：两眼间距的一半（世界单位） */
  size?: number;
  /** 视线方向 [-1..1, -1..1] */
  look?: [number, number];
  /** 眼皮合上 0..1（1 = 睡着：变成两道弧） */
  lids?: number;
  /** 眼皮颜色（涂色的眼皮），默认和脸同色 */
  lidCol?: string;
  mouth?: "smile" | "flat" | "o" | "grin" | "frown";
  cheeks?: boolean;
  /** 黑眼圈（累了） */
  bags?: boolean;
  /** 大眼睛（物件的脸）还是小圆点眼睛（人物） */
  big?: boolean;
  /** 腮红颜色，默认粉；黄色的脸用橙 */
  cheekCol?: string;
  seed?: number;
};

/** 一张孩子画的脸：圆点眼 + 白蜡高光、粉腮红、一道嘴；big=true 时是物件的大眼睛（眼白 + 眼珠 + 眼皮） */
export const DoodleFace: React.FC<FaceProps> = ({ x, y, size = 40, look = [0, 0], lids = 0, lidCol = K.yellow, mouth = "smile", cheeks = true, bags, big, cheekCol = K.pink, seed = 300 }) => {
  const s = size;
  const eyes: Pt[] = [[x - s, y], [x + s, y]];
  const er = big ? s * 0.62 : s * 0.16;
  const asleep = lids >= 0.95;
  const my = y + s * (big ? 1.25 : 0.75);
  const mw = s * (big ? 0.5 : 0.45);
  const mouthPts: Pt[] =
    mouth === "smile" ? curve([[x - mw, my - mw * 0.15], [x, my + mw * 0.45], [x + mw, my - mw * 0.15]])
    : mouth === "grin" ? curve([[x - mw * 1.3, my - mw * 0.25], [x, my + mw * 0.7], [x + mw * 1.3, my - mw * 0.25]])
    : mouth === "frown" ? curve([[x - mw, my + mw * 0.3], [x, my - mw * 0.2], [x + mw, my + mw * 0.3]])
    : mouth === "flat" ? [[x - mw * 0.5, my], [x + mw * 0.5, my + 1]]
    : handCircle(x, my, mw * 0.4, seed + 9, 0.1, 24);
  return (
    <g>
      {eyes.map(([ex, ey], i) =>
        asleep ? (
          <CrayonLine key={i} pts={curve([[ex - er * (big ? 0.9 : 3), ey], [ex, ey + er * (big ? 0.6 : 2)], [ex + er * (big ? 0.9 : 3), ey]])} w={big ? 7 : 5} seed={seed + i} />
        ) : big ? (
          <g key={i}>
            <Knock poly={ellipse(ex, ey, er, er * 1.1)} />
            <CrayonFill poly={ellipse(ex, ey, er, er * 1.1)} col={K.white} p={1} gap={5} w={7} seed={seed + i} />
            <Dab x={ex + look[0] * er * 0.45} y={ey + look[1] * er * 0.45} r={er * 0.42} col={K.ink} p={1} seed={seed + 5 + i} />
            <Dab x={ex + look[0] * er * 0.45 - er * 0.14} y={ey + look[1] * er * 0.45 - er * 0.16} r={er * 0.16} col={K.white} p={1} seed={seed + 7 + i} />
            {lids > 0 ? (
              <CrayonFill poly={[[ex - er * 1.1, ey - er * 1.25], [ex + er * 1.1, ey - er * 1.25], [ex + er * 1.1, ey - er * 1.1 + er * 2.2 * lids], [ex - er * 1.1, ey - er * 1.1 + er * 2.2 * lids]].map(([px, py]) => [px, Math.min(py, ey + Math.sqrt(Math.max(0, er * er * 1.2 - (px - ex) ** 2)))] as Pt)} col={lidCol} p={0.95} gap={5} w={8} seed={seed + 11 + i} ang={0.1} />
            ) : null}
            <CrayonLine pts={handCircle(ex, ey, er, seed + 3 + i)} w={6} seed={seed + 3 + i} />
            {lids > 0 ? <CrayonLine pts={[[ex - er, ey - er * 1.1 + er * 2.2 * lids], [ex + er, ey - er * 1.1 + er * 2.2 * lids]]} w={5} seed={seed + 13 + i} /> : null}
          </g>
        ) : (
          <g key={i}>
            <Dab x={ex + look[0] * er * 0.5} y={ey + look[1] * er * 0.5} r={er} col={K.ink} p={1} seed={seed + i} />
            <Dab x={ex + look[0] * er * 0.5 - er * 0.35} y={ey + look[1] * er * 0.5 - er * 0.35} r={er * 0.32} col={K.white} p={1} seed={seed + 2 + i} />
          </g>
        ),
      )}
      {bags
        ? eyes.map(([ex, ey], i) => <CrayonLine key={`b${i}`} pts={curve([[ex - er * 0.8, ey + er * 1.35], [ex, ey + er * 1.6], [ex + er * 0.8, ey + er * 1.35]])} w={4} col={K.violet} p={0.8} seed={seed + 20 + i} />)
        : null}
      {cheeks ? eyes.map(([ex, ey], i) => <Dab key={`c${i}`} x={ex + (i ? 1 : -1) * s * 0.55} y={ey + s * (big ? 1.05 : 0.6)} r={s * (big ? 0.3 : 0.28)} col={cheekCol} p={0.8} sq={0.75} seed={seed + 30 + i} />) : null}
      <CrayonLine pts={mouthPts} w={big ? 6 : 4.5} seed={seed + 40} />
    </g>
  );
};

/** 大圆脸（月亮、太阳、星球、皮球）：涂满的圆 + 斑点 + 一张大眼睛的脸 */
export const FaceBall: React.FC<Draw & Omit<FaceProps, "x" | "y" | "size"> & { x: number; y: number; r: number; col?: string; spots?: string | null; rays?: boolean }> = ({
  x, y, r, col = K.yellow, spots = K.orange, rays, lineDraw = 1, fillDraw = 1, seed = 400, lidCol, ...face
}) => {
  const disc = handCircle(x, y, r, seed, 0.06, 72);
  return (
    <g>
      {rays
        ? Array.from({ length: 12 }, (_, i) => {
            const a = (i / 12) * 6.283 + 0.13;
            return <CrayonLine key={i} pts={[[x + Math.cos(a) * r * 1.18, y + Math.sin(a) * r * 1.18], [x + Math.cos(a) * r * 1.45, y + Math.sin(a) * r * 1.45]]} w={9} col={K.orange} seed={seed + 50 + i} draw={lineDraw} />;
          })
        : null}
      <Knock poly={disc} />
      <CrayonFill poly={disc} col={col} p={1} gap={9} w={12} ang={0.7} seed={seed + 1} draw={fillDraw} cross crossP={0.6} />
      {spots && fillDraw > 0.8
        ? [[-0.05, -0.72, 0.13], [0.55, -0.42, 0.17], [-0.62, 0.45, 0.11], [0.5, 0.55, 0.1]].map(([a, b, c], i) => <Dab key={i} x={x + a * r} y={y + b * r} r={c * r} col={spots} p={0.8} seed={seed + 10 + i} />)
        : null}
      <CrayonLine pts={disc} w={8} seed={seed + 2} draw={lineDraw} />
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      {fillDraw > 0.9 ? <DoodleFace x={x} y={y - r * 0.08} size={r * 0.36} big lidCol={lidCol ?? col} cheekCol={spots ?? K.orange} seed={seed + 100} {...face} /> : null}
    </g>
  );
};

// ———————————————— 角色 ————————————————
export type KidPose = "stand" | "armsUp" | "wave" | "point" | "hold" | "cheer";
export type KidProps = Draw & {
  /** 两脚中间（地面）的世界坐标 */
  x: number;
  y: number;
  /** 身高（世界单位），默认 260；头身比约 2.6 */
  h?: number;
  pose?: KidPose;
  /** 重复动作的第二张关键画（0 / 1，配 alt2() 用） */
  alt?: 0 | 1;
  hair?: string;
  outfit?: string;
  skin?: string;
  shoes?: string;
  /** 头发样式：短发齐刘海 / 两个小辫 */
  hairStyle?: "bob" | "pigtails" | "short";
  /** 发夹（一颗小星星）的颜色，null = 不戴 */
  clip?: string | null;
  face?: Omit<FaceProps, "x" | "y" | "size">;
  seed?: number;
};

/** 小孩（正面）：圆头约占 1/2.6 身高、圆点眼、粉腮红、管子四肢、连指手套似的手、大块头发。
 *  换姿势 = 换一张画（不做中间帧）：pose 跟着节拍切，重复动作用 alt 两张交替 */
export const Kid: React.FC<KidProps> = ({
  x, y, h = 260, pose = "stand", alt = 0, hair = K.brown, outfit = K.pink, skin = K.peach, shoes = K.sky, hairStyle = "bob", clip = K.yellow, face, seed = 500, lineDraw = 1, fillDraw = 1,
}) => {
  const u = h / 260;
  const P = mk(x, y, u);
  const head: Pt = P(0, -200);
  const hr = 50 * u;
  const sh: [Pt, Pt] = [P(-26, -146), P(26, -146)];
  const hands: Record<KidPose, [Pt, Pt]> = {
    stand: [P(-46, -84), P(46, -84)],
    armsUp: alt ? [P(-70, -222), P(64, -238)] : [P(-62, -238), P(70, -222)],
    wave: alt ? [P(-46, -84), P(82, -206)] : [P(-46, -84), P(62, -236)],
    point: [P(-46, -84), P(104, -152)],
    hold: [P(-14, -112), P(14, -112)],
    cheer: alt ? [P(-80, -180), P(80, -180)] : [P(-66, -230), P(66, -230)],
  };
  const elbows = (a: Pt, b: Pt, side: number): Pt[] => {
    const m: Pt = [(a[0] + b[0]) / 2 + side * 10 * u, (a[1] + b[1]) / 2 + 6 * u];
    return curve([a, m, b], 4);
  };
  const [hl, hrd] = hands[pose];
  const armL = tube(elbows(sh[0], hl, -1), 17 * u, 15 * u), armR = tube(elbows(sh[1], hrd, 1), 17 * u, 15 * u);
  const legL = tube([P(-16, -76), P(-18, -14)], 18 * u), legR = tube([P(16, -76), P(18, -14)], 18 * u);
  const dress = curve([P(-24, -156), P(24, -156), P(52, -70), P(0, -64), P(-52, -70), P(-24, -156)], 3);
  const hairCap = [...ellipse(head[0], head[1] - 4 * u, hr * 1.08, hr * 1.02, 30, Math.PI * 1.02, Math.PI * 1.98), ...(hairStyle === "short" ? [] : [P(52, -186), P(46, -168)])];
  const fringe: Pt[] = [];
  for (let i = 0; i <= 5; i++) {
    const fx = -44 + i * 17.6;
    fringe.push(P(fx, -214 - (i % 2 ? 0 : 6)), P(fx + 8.8, -206));
  }
  const hairShape: Pt[] = hairStyle === "short" ? [...hairCap, P(44, -222), ...fringe.slice().reverse(), P(-48, -214)] : [...hairCap, P(52, -150), P(40, -150), P(44, -210), ...fringe.slice().reverse(), P(-44, -210), P(-40, -150), P(-52, -150)];
  const fd = fillDraw, ld = lineDraw;
  const fillO = { boil: 1, draw: fd };
  return (
    <g>
      {hairStyle === "pigtails"
        ? [-1, 1].map((sd) => {
            const tail = ellipse(head[0] + sd * 64 * u, head[1] + 4 * u, 18 * u, 26 * u, 24, 0, 6.283, sd * 0.4);
            return <Part key={sd} poly={tail} fill={{ col: hair, p: 0.9, gap: 6, w: 9, seed: seed + 70 + sd, ...fillO }} line={{ w: 6, seed: seed + 72 + sd, draw: ld }} />;
          })
        : null}
      <Part poly={legL} fill={{ col: skin, p: 0.75, gap: 6, w: 8, ang: 1.5, seed: seed + 1, ...fillO }} line={{ w: 6, seed: seed + 2, draw: ld }} />
      <Part poly={legR} fill={{ col: skin, p: 0.75, gap: 6, w: 8, ang: 1.5, seed: seed + 3, ...fillO }} line={{ w: 6, seed: seed + 4, draw: ld }} />
      {[-1, 1].map((sd) => {
        const shoe = ellipse(x + sd * 22 * u, y - 8 * u, 20 * u, 11 * u, 20);
        return <Part key={sd} poly={shoe} fill={{ col: shoes, p: 0.95, gap: 5, w: 8, seed: seed + 10 + sd, ...fillO }} line={{ w: 6, seed: seed + 12 + sd, draw: ld }} />;
      })}
      <Part poly={dress} fill={{ col: outfit, p: 0.9, gap: 8, w: 11, ang: 0.5, seed: seed + 20, cross: true, crossP: 0.5, ...fillO }} line={{ w: 7, seed: seed + 21, draw: ld }} />
      {[armL, armR].map((arm, i) => (
        <Part key={i} poly={arm} fill={{ col: outfit, p: 0.88, gap: 6, w: 9, ang: 1.1, seed: seed + 30 + i, ...fillO }} line={{ w: 6, seed: seed + 32 + i, draw: ld }} />
      ))}
      {[hl, hrd].map((hp, i) => (
        <Part key={i} poly={handCircle(hp[0], hp[1], 11 * u, seed + 40 + i, 0, 20)} fill={{ col: skin, p: 0.85, gap: 4, w: 6, seed: seed + 42 + i, ...fillO }} line={{ w: 5, seed: seed + 44 + i, draw: ld }} />
      ))}
      <Part poly={handCircle(head[0], head[1], hr, seed + 50, 0, 48)} fill={{ col: skin, p: 0.62, gap: 7, w: 9, ang: 0.6, seed: seed + 51, ...fillO }} line={{ w: 7, seed: seed + 52, draw: ld }} />
      {/* 头发只描外缘（描在发际上会像发箍） */}
      <Knock poly={hairShape} />
      <CrayonFill poly={hairShape} col={hair} p={0.95} gap={6} w={9} ang={1.2} seed={seed + 60} draw={fd} />
      <CrayonLine pts={hairCap} w={7} seed={seed + 61} draw={ld} />
      {clip ? <CrayonStarShape x={P(30, -236)[0]} y={P(30, -236)[1]} r={13 * u} col={clip} seed={seed + 65} rot={0.2} /> : null}
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      {fd > 0.8 ? <DoodleFace x={head[0]} y={head[1] + 6 * u} size={18 * u} seed={seed + 80} {...face} /> : null}
    </g>
  );
};

/** 小羊：白羊毛团（扇贝边，浅灰排线）+ 紫色脑袋 + 四条小腿。x,y 是脚底中间 */
export const Sheep: React.FC<Draw & { x: number; y: number; sc?: number; flip?: boolean; head?: string; seed?: number; eyes?: "open" | "sleep" }> = ({
  x, y, sc = 1, flip, head = K.violet, seed = 600, lineDraw = 1, fillDraw = 1, eyes = "open",
}) => {
  const d = flip ? -1 : 1;
  const P = (px: number, py: number): Pt => [x + d * px * sc, y + py * sc];
  const wool = scallop(x, y - 70 * sc, 90 * sc, 52 * sc, 11, 0.13, 88);
  const hd = ellipse(P(92, -92)[0], P(92, -92)[1], 36 * sc, 26 * sc, 28, 0, 6.283, d * 0.35);
  return (
    <g>
      {[-50, -22, 22, 50].map((lx, i) => <CrayonLine key={i} pts={[P(lx, -40), P(lx + 2, 0)]} w={8} seed={seed + i} draw={lineDraw} />)}
      <Knock poly={wool} />
      <CrayonFill poly={wool} col={K.white} p={1} gap={7} w={10} seed={seed + 10} draw={fillDraw} />
      <CrayonFill poly={wool} col="#c9c4bb" p={0.35} gap={14} w={6} seed={seed + 12} ang={1.1} draw={fillDraw} />
      {[[-40, -78], [0, -96], [30, -64], [-10, -58]].map(([a, b], i) => (
        <CrayonLine key={i} pts={handCircle(P(a, b)[0], P(a, b)[1], 9 * sc, seed + 20 + i, 0.3, 18)} w={3.5} p={0.6} seed={seed + 20 + i} />
      ))}
      <CrayonLine pts={wool} w={6.5} seed={seed + 11} draw={lineDraw} />
      <Part poly={ellipse(P(78, -112)[0], P(78, -112)[1], 9 * sc, 16 * sc, 18, 0, 6.283, d * -0.6)} fill={{ col: head, p: 0.95, gap: 4, w: 6, seed: seed + 33, draw: fillDraw }} line={{ w: 4.5, seed: seed + 34, draw: lineDraw }} />
      <Part poly={hd} fill={{ col: head, p: 0.95, gap: 5, w: 8, seed: seed + 30, draw: fillDraw }} line={{ w: 6, seed: seed + 31, draw: lineDraw }} />
      {eyes === "open" ? (
        <>
          <Dab x={P(100, -98)[0]} y={P(100, -98)[1]} r={6.5 * sc} col={K.white} p={1} seed={seed + 40} />
          <Dab x={P(102, -97)[0]} y={P(102, -97)[1]} r={3.2 * sc} col={K.ink} p={1} seed={seed + 41} />
        </>
      ) : (
        <CrayonLine pts={[P(92, -98), P(106, -96)]} w={3.5} col={K.white} p={1} seed={seed + 40} />
      )}
      <Dab x={P(118, -84)[0]} y={P(118, -84)[1]} r={4 * sc} col={K.pink} p={0.9} seed={seed + 42} />
    </g>
  );
};

// ———————————————— 星星、白蜡 ————————————————
/** 一颗蜡笔星星（涂色 + 轮廓） */
export const CrayonStarShape: React.FC<Draw & { x: number; y: number; r: number; col?: string; rot?: number; outline?: boolean; seed?: number }> = ({
  x, y, r, col = K.yellow, rot = 0, outline = true, seed = 700, lineDraw = 1, fillDraw = 1,
}) => {
  const pts = starPts(x, y, r, rot);
  return (
    <g>
      <Knock poly={pts} />
      <CrayonFill poly={pts} col={col} p={0.95} gap={Math.max(3, r * 0.22)} w={Math.max(4, r * 0.3)} over={1.5} seed={seed} draw={fillDraw} />
      {outline ? <CrayonLine pts={pts} w={Math.min(6, Math.max(3, r * 0.22))} seed={seed + 1} draw={lineDraw} /> : null}
    </g>
  );
};

export type WaxStarsProps = {
  /** 撒星星的区域（世界坐标） */
  x: number;
  y: number;
  w: number;
  h: number;
  /** 最多几颗，默认 120 */
  n?: number;
  /** 留空的地方：圆 [cx, cy, r] 或矩形 [x, y, w, h] */
  avoid?: ([number, number, number] | [number, number, number, number])[];
  seed?: number;
  /** 颜色：默认白蜡（水彩前几乎看不见）。也可以用别的蜡笔色 */
  col?: string;
  /** 大星星的比例，默认 0.42 */
  bigRatio?: number;
};

/** 一片白蜡星星：从第一帧就画在纸上，几乎看不见，水彩刷过才显形（放在 Wash 之上的层） */
export const WaxStars: React.FC<WaxStarsProps> = ({ x, y, w, h, n = 120, avoid = [], seed = 4242, col = K.white, bigRatio = 0.42 }) => {
  const R = mulberry(seed);
  const stars: { x: number; y: number; r: number; big: boolean; rot: number; s: number }[] = [];
  for (let k = 0; stars.length < n && k < n * 30; k++) {
    const sx = x + R() * w, sy = y + R() * h, rr = R(), sz = R(), rot = R() * 1.2;
    if (avoid.some((a) => (a.length === 3 ? Math.hypot(sx - a[0], sy - a[1]) < a[2] : sx > a[0] && sx < a[0] + a[2] && sy > a[1] && sy < a[1] + a[3]))) continue;
    if (stars.some((s) => Math.hypot(s.x - sx, s.y - sy) < 55)) continue;
    stars.push({ x: sx, y: sy, big: sz < bigRatio, r: sz < bigRatio ? 11 + rr * 13 : 4 + rr * 4, rot, s: seed + k });
  }
  return (
    <g>
      {stars.map((s, i) =>
        s.big ? (
          <CrayonFill key={i} poly={starPts(s.x, s.y, s.r, s.rot)} col={col} p={0.9} gap={3} w={4} over={0.5} seed={s.s} boil={0.25} />
        ) : (
          <Dab key={i} x={s.x} y={s.y} r={s.r} col={col} p={0.85} seed={s.s} boil={0.25} />
        ),
      )}
    </g>
  );
};

// ———————————————— 梯子、箭头 ————————————————
/** 梯子：两根扶手先画出（rail 0..1），横档一格一格出现（rungs 可带小数，最后一格正在画） */
export const Ladder: React.FC<{ x: number; y: number; h: number; w?: number; n?: number; rungs: number; rail?: number; col?: string; lean?: number; seed?: number }> = ({
  x, y, h, w = 80, n = 8, rungs, rail = 1, col = K.brown, lean = 15, seed = 170,
}) => {
  if (rail <= 0) return null;
  const l0: Pt = [x - w / 2, y], l1: Pt = [x - w / 2 + lean, y - h], r0: Pt = [x + w / 2, y], r1: Pt = [x + w / 2 + lean, y - h];
  const top = Math.min(1, rail);
  return (
    <g>
      <CrayonLine pts={[l0, lerp2(l0, l1, top)]} w={8} col={col} seed={seed} p={0.95} />
      <CrayonLine pts={[r0, lerp2(r0, r1, top)]} w={8} col={col} seed={seed + 1} p={0.95} />
      {Array.from({ length: n }, (_, i) => {
        const d = clamp(rungs - i);
        if (d <= 0) return null;
        const v = (i + 0.5) / n;
        const a = lerp2(l0, l1, v), b = lerp2(r0, r1, v);
        return <CrayonLine key={i} pts={[[a[0] - 6, a[1] + 2], [b[0] + 6, b[1]]]} w={7.5} col={col} seed={seed + 10 + i} draw={d} />;
      })}
    </g>
  );
};

/** 手画箭头：一笔弯弯的线 + 两笔箭头。bend 是弯曲程度（相对长度） */
export const CrayonArrow: React.FC<{ from: Pt; to: Pt; bend?: number; col?: string; w?: number; draw?: number; seed?: number }> = ({
  from, to, bend = 0.15, col = K.ink, w = 7, draw = 1, seed = 800,
}) => {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  const L = Math.hypot(dx, dy) || 1;
  const m: Pt = [(from[0] + to[0]) / 2 - (dy / L) * L * bend, (from[1] + to[1]) / 2 + (dx / L) * L * bend];
  const body = curve([from, m, to], 10);
  const n = body.length;
  const a = body[n - 1], b = body[Math.max(0, n - 4)];
  const ang = Math.atan2(a[1] - b[1], a[0] - b[0]);
  const hl = Math.min(46, L * 0.25);
  const h1: Pt = [a[0] - Math.cos(ang - 0.5) * hl, a[1] - Math.sin(ang - 0.5) * hl];
  const h2: Pt = [a[0] - Math.cos(ang + 0.5) * hl, a[1] - Math.sin(ang + 0.5) * hl];
  return (
    <g>
      <CrayonLine pts={body} w={w} col={col} seed={seed} draw={clamp(draw / 0.75)} />
      <CrayonLine pts={[h1, a]} w={w} col={col} seed={seed + 1} draw={pr(draw, 0.75, 0.88)} />
      <CrayonLine pts={[h2, a]} w={w} col={col} seed={seed + 2} draw={pr(draw, 0.87, 1)} />
    </g>
  );
};
