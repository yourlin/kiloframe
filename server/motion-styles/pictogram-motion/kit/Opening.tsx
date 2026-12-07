// 片头和片尾用的大场面：心跳圆点 + 色弧标志、多色图案标题、图标墙。
import React from "react";
import { AbsoluteFill } from "remotion";
import { BPM, clamp, E, inv, lerp, useBeat } from "./motion";
import { colorsFor, CREAM, CYCLE, Hue, INK, mix, rgba, useGrid } from "./theme";
import { MultiPattern } from "./Pattern";
import { FigureUnits, PoseDef } from "./Figure";
import { POSES } from "./poses";
import { MaskText, TypeOn } from "./Type";

/**
 * 色弧标志：中心实心圆 + 一圈圈色弧（每圈 3/4 圈，开口错开），全由方格网的几何构成。
 * 这是本库自己的通用标志，做片时可以换成片子自己的标志（同样只用圆、弧、方块）。
 * prog(i) = 第 i 圈画出的进度 0→1；rot = 整体转动（弧度）。
 */
export const ArcMark: React.FC<{ x: number; y: number; r0: number; gap: number; w: number; dot: number; dotColor: string; hues: Hue[]; prog: (i: number) => number; rot?: number; alpha?: number }> = ({
  x, y, r0, gap, w, dot, dotColor, hues, prog, rot = 0, alpha = 1,
}) => {
  const { W, H } = useGrid();
  return (
    <AbsoluteFill>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        <circle cx={x} cy={y} r={Math.max(0, dot)} fill={dotColor} />
        {hues.map((h, i) => {
          const p = clamp(prog(i));
          if (p <= 0) return null;
          const r = r0 + i * gap;
          const a0 = rot * (i % 2 ? -1 : 1) + i * 1.3 - Math.PI / 2;
          const a1 = a0 + Math.PI * 1.5 * p;
          const large = a1 - a0 > Math.PI ? 1 : 0;
          const d = `M${x + r * Math.cos(a0)} ${y + r * Math.sin(a0)} A${r} ${r} 0 ${large} 1 ${x + r * Math.cos(a1)} ${y + r * Math.sin(a1)}`;
          return <path key={i} d={d} fill="none" stroke={h.t[2]} strokeWidth={w} opacity={alpha} />;
        })}
      </svg>
    </AbsoluteFill>
  );
};

/**
 * 心跳开场（默认 16 拍 = 6.4 s，可用 len 压缩）：墨底上一个红点像心跳一样每 2 拍跳一下（全片唯一一次 oBack），
 * 每 4 拍荡开一圈细环；第 8 拍起色弧一圈圈画出；最后半拍压缩、闪白，接多色标题。
 */
export const PulseOpen: React.FC<{ top?: string; bottom?: string; hues?: Hue[]; dot?: string; len?: number; bpm?: number }> = ({ top, bottom, hues = CYCLE, dot = "#e83220", len = 16, bpm = BPM }) => {
  const { u: u0 } = useBeat(bpm);
  const { W, H, k } = useGrid();
  const u = (u0 * 16) / len;
  let pulse = 0;
  for (const b of [0, 2, 4, 6, 8, 10, 12, 14]) if (u >= b) pulse += Math.exp(-(u - b) * 5);
  const r = 78 * k * E.oBack(inv(0, 1.2, u), 2.2) * (1 + 0.08 * pulse) * (1 - 0.25 * E.i3(inv(14.5, 16, u)));
  const squeeze = 1 - 0.18 * E.i3(inv(14.8, 16, u));
  const rings = [0, 4, 8, 12].map((b) => {
    const q = u - b;
    if (q < 0 || q > 4) return null;
    return <circle key={b} cx={W / 2} cy={H / 2} r={(90 + q * 260) * k} fill="none" stroke={rgba(dot, 0.5 * (1 - q / 4))} strokeWidth={1.5 * k} />;
  });
  return (
    <AbsoluteFill style={{ background: "#0f0c15" }}>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        {rings}
      </svg>
      <ArcMark x={W / 2} y={H / 2} r0={150 * k * squeeze} gap={58 * k * squeeze} w={30 * k} dot={r} dotColor={dot} hues={hues.slice(0, 4)} prog={(i) => E.io3(inv(8 + i * 0.5, 13 + i * 0.3, u))} rot={u * 0.35} />
      {bottom ? <TypeOn text={bottom} x={W / 2} y={H - 120 * k} px={22 * k} color={rgba(CREAM, 0.7)} p={inv(2.5, 6, u)} align="center" ls={6 * k} /> : null}
      {top ? <TypeOn text={top} x={W / 2} y={140 * k} px={22 * k} color={rgba(CREAM, 0.7)} p={inv(8, 10, u)} align="center" ls={8 * k} /> : null}
      <AbsoluteFill style={{ background: CREAM, opacity: E.i3(inv(15.6, 16, u)) * 0.9 }} />
    </AbsoluteFill>
  );
};

/**
 * 多色标题（猛砸）：每行一个色系的全对比图案从米白里按行错开滑入（每行晚 0.12 拍，oExp），
 * 第 4/8/12 拍整行再跳 1/4 格；中间墨色带（2 行 + 120 px）从中心长出，标题上滑。
 */
export const TitleSlam: React.FC<{ title: string; second?: string; kicker?: string; small?: string; hues?: Hue[]; seed?: number; bpm?: number }> = ({ title, second, kicker, small, hues = CYCLE, seed = 11, bpm = BPM }) => {
  const { u: q } = useBeat(bpm);
  const { W, H, S, k } = useGrid();
  const rows = Math.ceil(H / S);
  const off = (j: number) => {
    const dir = j % 2 ? 1 : -1;
    const inn = (1 - E.oExp(inv(j * 0.12, 1.2 + j * 0.12, q))) * W * 0.9 * dir;
    const hit = [4, 8, 12].reduce((v, b) => v + E.oExp(inv(b, b + 0.4, q)) * S * 0.25 * dir, 0);
    return clamp(inn, -S, S) + q * 6 * k * dir + hit;
  };
  const bp = E.o5(inv(0.6, 2.0, q));
  const bh = 2 * S + 120 * k, by = H / 2 - bh / 2;
  const px = Math.min(168 * k, (W - 160 * k) / Math.max(1, title.length * 0.62));
  return (
    <AbsoluteFill style={{ background: CREAM }}>
      <MultiPattern hues={hues} seed={seed} rowOffset={off} />
      {Array.from({ length: rows }, (_, j) => {
        const kk = 1 - E.oExp(inv(j * 0.12, 1.4 + j * 0.12, q));
        if (kk <= 0.001) return null;
        const dir = j % 2 ? 1 : -1;
        return <div key={j} style={{ position: "absolute", top: j * S, height: S + 1, width: W * kk, left: dir > 0 ? 0 : W * (1 - kk), background: CREAM }} />;
      })}
      <div style={{ position: "absolute", left: W / 2 - (W / 2) * bp, top: by, width: W * bp, height: bh, background: INK }} />
      <div style={{ position: "absolute", left: 0, top: by, width: W, height: bh, overflow: "hidden" }}>
        <div style={{ position: "absolute", left: 0, top: -by, width: W, height: H }}>
          {kicker ? <TypeOn text={kicker} x={W / 2} y={by + 78 * k} px={24 * k} color={rgba(CREAM, 0.72)} p={inv(1.2, 3, q)} align="center" ls={10 * k} /> : null}
          <MaskText text={title} x={W / 2} y={by + 280 * k} px={px} color={CREAM} p={inv(1.0, 2.6, q)} align="center" ls={-4 * k} />
          {second ? <MaskText text={second} x={W / 2} y={by + 380 * k} px={50 * k} weight={800} color={CREAM} p={inv(1.6, 3.2, q)} align="center" ls={8 * k} /> : null}
          {small ? <MaskText text={small} x={W / 2} y={by + 440 * k} px={24 * k} weight={500} color={rgba(CREAM, 0.65)} p={inv(2.0, 3.6, q)} align="center" ls={6 * k} /> : null}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export type WallItem = { pose: string | PoseDef; hue: Hue; label?: string };

/**
 * 图标墙（片尾，默认 20 拍）：cols×rows 的格子从中心先亮，再依次翻开（12 拍内），每格一个定格的人形；
 * 第 12～16 拍整墙缩到 0.9、出 10 px 缝；第 16 拍起由中心向外全部变成一个颜色；16.2～19.6 拍所有格子收向中心，一个太阳从中心长出。
 */
export const IconWall: React.FC<{ items: WallItem[]; cols?: number; rows?: number; one?: Hue; centerText?: string; len?: number; bpm?: number }> = ({
  items, cols = 9, rows = 5, one = CYCLE[0], centerText, len = 20, bpm = BPM,
}) => {
  const { u: u0 } = useBeat(bpm);
  const { W, H, k } = useGrid();
  const u = (u0 * 20) / len;
  const cw = W / cols, ch = H / rows;
  const zoom = lerp(1, 0.9, E.io3(inv(12, 16, u)));
  const gap = 10 * k * E.io3(inv(12, 16, u));
  const collapse = E.i3(inv(16.2, 19.6, u));
  const mc = Math.floor(cols / 2), mr = Math.floor(rows / 2);
  const tiles: React.ReactNode[] = [];
  let idx = 0;
  const n = cols * rows;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const special = r === mr && (c === mc || (centerText && c === mc - 1)) ? (c === mc ? "sun" : "txt") : null;
      const it = special ? null : items[idx++ % Math.max(1, items.length)];
      const order = special ? -1.5 : idx - 1;
      const t0 = (order + 1.5) * (12 / n);
      const fp = E.o3(inv(t0, t0 + 0.8, u));
      if (fp <= 0) continue;
      const d = Math.abs(c - mc) + Math.abs(r - mr);
      const allOne = E.io3(inv(16 + d * 0.15, 16.6 + d * 0.15, u));
      let x = c * cw + gap / 2, y = r * ch + gap / 2, w = cw - gap, h = ch - gap;
      if (collapse > 0) {
        const cx = x + w / 2, cy = y + h / 2, kk = 1 - collapse;
        x = lerp(W / 2, cx, kk) - (w * kk) / 2;
        y = lerp(H / 2, cy, kk) - (h * kk) / 2;
        w *= kk;
        h *= kk;
      }
      const hue = it ? it.hue : one;
      const bg = mix(hue.t[(c + r) % 2 ? 2 : 1], one.t[2], allOne);
      const fg = allOne > 0.5 ? one.fg : hue.fg;
      let inner: React.ReactNode = null;
      if (it) {
        const def = typeof it.pose === "string" ? POSES[it.pose] ?? POSES.wave : it.pose;
        const C = { ...colorsFor(hue, bg), fg, far: mix(fg, bg, 0.42), far2: mix(fg, bg, 0.6), line: mix(fg, bg, 0.55) };
        if (allOne > 0.5) C.acc = one.t[4];
        const U = h * 0.66;
        inner = (
          <>
            <svg width={w} height={h} style={{ position: "absolute", inset: 0 }}>
              <g transform={`translate(${w / 2} ${h * 0.5}) scale(${U})`}>
                <FigureUnits def={def} u={def.iconU ?? 1} C={C} />
              </g>
            </svg>
            {it.label && collapse < 0.3 ? (
              <div style={{ position: "absolute", left: 12 * k, bottom: 10 * k, fontSize: Math.max(1, 13 * k * (w / cw)), letterSpacing: k, color: rgba(fg, 0.75), fontWeight: 500, whiteSpace: "nowrap" }}>{it.label}</div>
            ) : null}
          </>
        );
      } else if (special === "sun") {
        inner = <div style={{ position: "absolute", left: w / 2 - h * 0.28, top: h / 2 - h * 0.28, width: h * 0.56, height: h * 0.56, borderRadius: "50%", background: allOne > 0.5 ? one.fg : one.t[2] }} />;
      } else if (centerText) {
        inner = <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: (64 * k * w) / cw, letterSpacing: -2 * k, color: CREAM }}>{centerText}</div>;
      }
      tiles.push(
        <div key={`${r}-${c}`} style={{ position: "absolute", left: x, top: y, width: w, height: h, background: bg, overflow: "hidden", transform: `scaleY(${fp < 1 ? Math.max(0.02, fp) : 1})` }}>
          {inner}
        </div>,
      );
    }
  const rr = 150 * k * E.oExp(inv(18.4, 20, u));
  return (
    <AbsoluteFill style={{ background: "#0f0c15" }}>
      <AbsoluteFill style={{ transform: `scale(${zoom})` }}>{tiles}</AbsoluteFill>
      {u > 17 ? <div style={{ position: "absolute", left: W / 2 - rr, top: H / 2 - rr, width: rr * 2, height: rr * 2, borderRadius: "50%", background: one.t[2] }} /> : null}
    </AbsoluteFill>
  );
};

