// 丝印旅行海报 · 海报模板（1000×1500）和横幅（1800×440）
import React from "react";
import { Clip, Ink, InkFinish, InkText, PaperSheet, textWidth } from "./Ink";
import { Box, Dir, PathB, Pt, circlePath, polyPath, rectPath, ringPath, wipeFront, wipeRegion } from "./paths";
import { ART, PH, PW, Plane, Scene, planeGroup } from "./scenes";
import { PAPER, Palette, clamp, hash, inkOf, pickInk } from "./theme";

/** 画面区、整体上移量、信息带 */
export const ARTV: Box = [26, 26, 948, 1114];
export const SHIFT = 50;
export const BAND: Box = [26, 1148, 948, 326];
const NAME_Y = 1262, RULE_Y = 1290, LABEL_Y = 1348, VALUE_Y = 1440;

export type StatItem = {
  label: string; value: string;
  /** 难度：1..3 个实心小山形 */
  level?: number;
  /** 用点缀色印（爬升、关键数字） */
  accent?: boolean;
};
export type PosterContent = {
  /** 页眉：印在天空里的地名，字距拉开 */
  header: string;
  /** 信息带的名称（窄体大字，自动缩 122→60 单位） */
  name: string;
  /** 右上角编号（点缀色），如 "01"；不要就不给 */
  num?: string;
  /** 一行 1–4 项统计（标签 + 数值），列宽按内容分配 */
  stats: StatItem[];
};
/** 每一层印到哪儿了。都给 1（或不给）= 印好的海报 */
export type PrintState = {
  /** 每个刮印组（sky / far / mid / near）的拉墨进度 0..1；同组点缀色（sub=1）晚半拍 */
  prog?: (group: string, id: string) => number;
  /** 分层视差：每层的偏移 [dx,dy]（海报单位） */
  off?: (id: string, pl: Plane) => [number, number];
  /** 套色错位倍数（默认 1，最大约 ±2.2 单位） */
  reg?: number;
  /** 纸版分离感 0..1：松开的版下面露纸白缝（3 单位）和纸厚阴影（9 单位 28%）；对准那一下归零 */
  sep?: number;
  trail?: number; header?: number; band?: number; name?: number;
  /** 每个统计项的进度 */
  items?: number[];
  /** 换色重印：斜着刮过去，刀后是新调色板，几何完全不变 */
  swap?: { pal: Palette; p: number; angle?: number };
  dir?: Dir;
  finish?: boolean;
};
const R2 = (seed: number, k: number, amp: number): [number, number] => [(hash(seed * 3.1 + k) - 0.5) * 2 * amp, (hash(seed * 7.7 + k * 1.3) - 0.5) * 2 * amp];
const FD = 900, FL = 600; // 展示字、标签的字重

/** 统计行的布局：标签 38 单位、数值 68→48 单位（上墙后 ≥18 px / ≥30 px） */
export function statLayout(items: StatItem[]) {
  const x0 = 64, x1 = 938, avail = x1 - x0, n = items.length;
  let vs = 68, ls = 38, colW: number[] = [];
  for (; ; vs -= 2, ls = Math.max(30, ls - 1)) {
    colW = items.map((it) => Math.max(textWidth(it.label, ls, FL, 0.1, 1), textWidth(it.value, vs, FD, 0.01, 0.8) + (it.level ? vs * 1.3 : 0)));
    if (colW.reduce((a, b) => a + b, 0) + (n - 1) * 30 <= avail || vs <= 48) break;
  }
  const gap = n > 1 ? (avail - colW.reduce((a, b) => a + b, 0)) / (n - 1) : 0, xs: number[] = [];
  let x = x0; colW.forEach((w) => { xs.push(x); x += w + Math.min(gap, 140); });
  return { xs, colW, vs, ls };
}

function trailDashes(trail: Scene["trail"], plane: string, reveal: number) {
  // 只取落在这一层的折线段，弧长按整条路线算（虚线在层间连续）
  const p = new PathB(); let acc = 0;
  const total = trail.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - trail[i].x, q.y - trail[i].y), 0), maxS = reveal * total, per = 28;
  for (let i = 1; i < trail.length; i++) {
    const a = trail[i - 1], b = trail[i], len = Math.hypot(b.x - a.x, b.y - a.y);
    if (b.plane === plane) {
      for (let s = Math.ceil(acc / per) * per; s < acc + len && s < maxS; s += per) {
        const t0 = (s - acc) / len, t1 = Math.min(1, (Math.min(s + 16, maxS) - acc) / len);
        p.moveTo(a.x + (b.x - a.x) * t0, a.y + (b.y - a.y) * t0).lineTo(a.x + (b.x - a.x) * t1, a.y + (b.y - a.y) * t1);
      }
    }
    acc += len;
  }
  return p.d;
}

const Body: React.FC<{ scene: Scene; content: PosterContent; pal: Palette; st: PrintState; seed: number; paper: string }> = ({ scene, content, pal, st, seed, paper }) => {
  const prog = st.prog || (() => 1), off = st.off || (() => [0, 0] as [number, number]), ra = st.reg ?? 1, sep = st.sep || 0;
  const hp = st.header ?? 1, bp = st.band ?? 1, np = st.name ?? 1, trv = st.trail ?? 1;
  const L = statLayout(content.stats);
  const nameInk = pickInk(pal.near, [pal.sky1, pal.sun, pal.glow], 4.5);
  return (
    <g>
      <PaperSheet x={0} y={0} w={PW} h={PH} paper={paper} />
      <Clip d={rectPath(...ARTV)}>
        <g transform={`translate(0 ${-SHIFT})`}>
          {scene.planes.map((pl, k) => {
            const p = prog(planeGroup(pl.id), pl.id);
            if (p <= 0) return null;
            const [ox, oy] = off(pl.id, pl);
            const box: Box = [ART[0] - ox, ART[1] - oy - 60, ART[2], ART[3] + 180];
            const sil = pl.parts[0].d;
            return (
              <g key={pl.id} transform={`translate(${ox} ${oy})`}>
                {sep > 0 && k > 1 && p >= 1 && (
                  <>
                    <path d={sil} fill="#140f14" opacity={0.28 * Math.min(1, sep * 1.5)} transform={`translate(0 ${-9 * sep})`} />
                    <path d={sil} fill={paper} transform={`translate(${1.5 * sep} ${-3.2 * sep})`} />
                  </>
                )}
                {pl.parts.map((pt, j) => {
                  const pp = pt.sub ? clamp(p * 1.35 - 0.35) : clamp(p * 1.35);
                  if (pp <= 0) return null;
                  return <Ink key={j} d={pt.d} knock={pt.knock} color={inkOf(pal, pt.ink)} reg={R2(seed + k * 5 + j, 1, 2.2 * ra)} clip={pp < 1 ? wipeRegion(box, st.dir || "down", pp, seed + k * 3 + j, 30, 5) : null} sheen={1} trap={1} lw={1.8} />;
                })}
                {trv > 0 && (
                  <g transform={`translate(${R2(seed + 91, 1, 1.5 * ra).join(" ")})`}>
                    <path d={trailDashes(scene.trail, pl.id, trv)} stroke={pal.sun} strokeWidth={7} fill="none" />
                  </g>
                )}
              </g>
            );
          })}
        </g>
      </Clip>
      {hp > 0 && (
        <InkText text={content.header} x={PW / 2 + 7} y={112} size={62} weight={800} tracking={0.22} condense={0.9} anchor="middle" maxWidth={900}
          color={pickInk([pal.sky2, pal.sky1], [pal.near, pal.sun, pal.sky1], 3)} reg={R2(seed + 44, 1, 1.4 * ra)} clip={hp < 1 ? wipeRegion([0, 40, PW, 100], "right", hp, 3) : null} />
      )}
      {bp > 0 && <Ink d={rectPath(...BAND)} color={pal.near} reg={R2(seed + 51, 1, 1.2 * ra)} clip={bp < 1 ? wipeRegion(BAND, "right", bp, 9, 40) : null} sheen={1} />}
      {np > 0 && (
        <>
          <InkText text={content.name} x={64} y={NAME_Y} size={122} minSize={60} maxWidth={content.num ? 690 : 874} color={nameInk} reg={R2(seed + 61, 1, 1.4 * ra)} clip={np < 1 ? wipeRegion([40, 1150, 900, 130], "right", np, 21, 30) : null} />
          {content.num && <InkText text={content.num} x={938} y={NAME_Y} size={122} anchor="end" color={pal.sun} reg={R2(seed + 62, 1, 1.4 * ra)} clip={np < 1 ? wipeRegion([780, 1150, 170, 130], "down", np, 23, 30) : null} />}
          <Ink d={rectPath(64, RULE_Y, 874, 6)} color={pal.sun} reg={R2(seed + 63, 1, 1.2 * ra)} clip={np < 1 ? wipeRegion([60, RULE_Y - 10, 880, 26], "right", np, 5, 20) : null} />
        </>
      )}
      {content.stats.map((it, i) => {
        const ip = st.items ? st.items[i] ?? 0 : 1;
        if (ip <= 0) return null;
        const x = L.xs[i], cw = L.colW[i], clip = ip < 1 ? wipeRegion([x - 6, LABEL_Y - 44, cw + 12, 150], "right", ip, 31 + i, 24) : null;
        const vInk = it.accent || it.level ? pickInk(pal.near, [pal.sun, pal.sky1], 4.5) : pickInk(pal.near, [pal.sky1, pal.sun, pal.glow], 4.5);
        const rv = R2(seed + 80 + i, 1, 1.2 * ra), vs = L.vs;
        return (
          <g key={i}>
            <InkText text={it.label} x={x} y={LABEL_Y} size={L.ls} weight={FL} tracking={0.1} condense={1} color={pickInk(pal.near, [pal.sky2, pal.glow, pal.far, pal.sky1], 3)} reg={R2(seed + 70 + i, 1, 1.2 * ra)} clip={clip} />
            {it.level ? (
              <Clip d={clip}>
                <g transform={`translate(${rv.join(" ")})`}>
                  {[0, 1, 2].map((k) => {
                    const w = vs * 0.34, h = vs * 0.52, px = x + k * vs * 0.4, d = polyPath([[px, VALUE_Y], [px + w / 2, VALUE_Y - h], [px + w, VALUE_Y]]);
                    return k < (it.level || 1) ? <path key={k} d={d} fill={vInk} /> : <path key={k} d={d} fill="none" stroke={vInk} strokeWidth={vs * 0.055} opacity={0.6} />;
                  })}
                </g>
              </Clip>
            ) : null}
            <InkText text={it.value} x={it.level ? x + vs * 1.3 : x} y={VALUE_Y} size={vs} weight={FD} tracking={0.01} color={vInk} reg={rv} clip={clip} />
          </g>
        );
      })}
    </g>
  );
};

export type PosterProps = {
  scene: Scene; content: PosterContent; pal: Palette;
  st?: PrintState; seed?: number; paper?: string;
};
/** 一张旅行海报（海报单位 1000×1500，左上角在当前原点）：纸边、画面区、页眉、底部深色信息带（名称、编号、横线、统计行） */
export const Poster: React.FC<PosterProps> = ({ scene, content, pal, st = {}, seed = 5, paper = PAPER }) => {
  const sw = st.swap, ang = sw?.angle ?? -0.2;
  const swapClip = sw && sw.p > 0 ? wipeRegion([-400, -300, PW + 800, PH + 600], "up", sw.p, 7 + seed, 50, 7) : null;
  return (
    <g>
      <Body scene={scene} content={content} pal={pal} st={st} seed={seed} paper={paper} />
      {sw && swapClip && (
        <Clip d={swapClip} transform={`rotate(${(ang * 180) / Math.PI} ${PW / 2} ${PH / 2})`}>
          <Body scene={scene} content={content} pal={sw.pal} st={st} seed={seed} paper={paper} />
        </Clip>
      )}
      {st.finish !== false && <InkFinish x={0} y={0} w={PW} h={PH} />}
    </g>
  );
};
/** 换色重印时刮板刀口两端（海报坐标），配合 <Squeegee> 用 */
export function swapBlade(p: number, angle = -0.2): [Pt, Pt] {
  const y = wipeFront([-400, -300, PW + 800, PH + 600], "up", p, 50), c = Math.cos(angle), s = Math.sin(angle);
  const rot = (x: number, yy: number): Pt => { const dx = x - PW / 2, dy = yy - PH / 2; return [PW / 2 + dx * c - dy * s, PH / 2 + dx * s + dy * c]; };
  return [rot(-400, y), rot(PW + 400, y)];
}

// ---------------- 横幅（片名） ----------------
export const BW = 1800, BH = 440;
export const BANNER_ART: Box = [14, 14, 1772, 360];
/** 分色刮的墨珠分段（横幅 y 范围） */
export const BANNER_BANDS = { sky2: [0, 150], sky1: [150, 300], far: [300, 374] } as const;
export type BannerProps = {
  /** 片名：一行或两行（数组） */
  title: string | string[];
  /** 底部深色细条里的一行字（字距拉开） */
  footer?: string;
  pal: Palette;
  /** 天空、片名、底条的拉墨进度 */
  sky?: number; titleP?: number; footerP?: number;
  paper?: string; finish?: boolean;
};
/** 横幅 1800×440（约 4:1）：分色天空色带 + 镂空太阳环 + 远山 + 两行片名 + 深色底条 */
export const Banner: React.FC<BannerProps> = ({ title, footer, pal, sky = 1, titleP = 1, footerP = 1, paper = PAPER, finish = true }) => {
  const sc = sky < 1 ? wipeRegion([0, 0, BW, BH], "right", sky, 4, 34, 4) : null;
  const top = new PathB().rect(0, 0, BW, 96);
  for (let i = 0; i < 5; i++) { const cell = 22, th = cell * (1 - (i + 0.5) / 5) * 0.95 + 1.5; top.rect(0, 96 + i * cell, BW, th); }
  const mt: Pt[] = [[-10, 400]];
  for (let x = 0; x <= BW + 20; x += 20) mt.push([x, 352 - 44 * Math.abs(Math.sin(x * 0.0035 + 1.3)) - 22 * Math.abs(Math.sin(x * 0.011))]);
  mt.push([BW + 20, 400]);
  const lines = Array.isArray(title) ? title : [title];
  const tInk = pickInk([pal.sky1, pal.sky2], [pal.near, pal.far], 3);
  const fit = Math.min(...lines.map((l) => (150 * (BW - 200)) / Math.max(1, textWidth(l, 150, FD, 0.02, 0.8))), lines.length > 1 ? 150 : 170);
  const tc = titleP < 1 ? wipeRegion([0, 20, BW, 330], "right", titleP, 17, 40) : null;
  return (
    <g>
      <PaperSheet x={0} y={0} w={BW} h={BH} paper={paper} />
      <Clip d={rectPath(...BANNER_ART)}>
        {sky > 0 && (
          <>
            <Ink d={rectPath(0, 0, BW, BH)} knock={ringPath(1590, 300, 118, 132)} color={pal.sky1} clip={sc} sheen={1} />
            <Ink d={top.d} color={pal.sky2} reg={[1.2, 0.6]} clip={sc} sheen={1} trap={0.35} />
            <Ink d={circlePath(1590, 300, 96)} color={pal.sun || pal.sky1} reg={[2, 1]} clip={sc} sheen={1} />
            <Ink d={polyPath(mt)} color={pal.far} reg={[-0.8, 1]} clip={sc} sheen={1} />
          </>
        )}
      </Clip>
      {titleP > 0 && lines.map((l, i) => (
        <InkText key={i} text={l} x={BW / 2} y={lines.length === 1 ? 200 + fit * 0.35 : 160 + i * fit * 0.98} size={fit} tracking={0.02} anchor="middle" color={tInk} reg={[1.5, -1]} clip={tc} />
      ))}
      {footer && footerP > 0 && (
        <Clip d={footerP < 1 ? wipeRegion([0, 378, BW, 56], "right", footerP, 19, 30) : null}>
          <Ink d={rectPath(14, 382, BW - 28, 44)} color={pal.near} sheen={1} />
          <InkText text={footer} x={BW / 2} y={413} size={25} weight={FL} tracking={0.36} condense={1} anchor="middle" maxWidth={BW - 120} color={pickInk(pal.near, [pal.sky1, pal.sun], 4.5)} reg={[0.8, 0.6]} />
        </Clip>
      )}
      {finish && <InkFinish x={0} y={0} w={BW} h={BH} />}
    </g>
  );
};
