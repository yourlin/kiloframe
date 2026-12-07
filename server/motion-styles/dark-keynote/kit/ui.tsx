// UI 元件：全部原创、用代码画（不仿任何真实系统和应用）。数字照旧版引擎 appIcon / badge / notif / fileIcon / photo / windowBox / storageBar。
import React from "react";
import { FONT, PAL, mix, monoStyle, rgba, useAccent } from "./theme";
import { hash, lerp } from "./motion";
import { Panel, useSvgId } from "./Surface";

// ---------- 应用小图标 ----------
const APPS = [
  { c: "#5B7CFA", g: "bubble" }, { c: "#8C6CF0", g: "cal" }, { c: "#2FB6A6", g: "bell" }, { c: "#E0A33A", g: "star" },
  { c: "#4C9BE8", g: "mail" }, { c: "#D0668A", g: "heart" }, { c: "#6E7890", g: "gear" },
] as const;
export const APP_COUNT = APPS.length;

/** 彩色渐变圆角方块 + 白色符号。k 选 7 种之一（0 气泡 1 日历 2 铃 3 星 4 信封 5 心 6 齿轮）。左上锚点 */
export const AppIcon: React.FC<{ x: number; y: number; s: number; k: number }> = ({ x, y, s, k }) => {
  const a = APPS[((k % APPS.length) + APPS.length) % APPS.length];
  const id = useSvgId("ai");
  const cx = s / 2, cy = s / 2, u = s * 0.22, wht = "rgba(255,255,255,0.92)", lw = Math.max(1, s * 0.08);
  let g: React.ReactNode;
  switch (a.g) {
    case "bubble": g = <ellipse cx={cx} cy={cy - u * 0.1} rx={u * 1.2} ry={u * 0.9} fill={wht} />; break;
    case "cal": g = <><rect x={cx - u} y={cy - u * 0.8} width={u * 2} height={u * 1.8} fill="none" stroke={wht} strokeWidth={lw} /><line x1={cx - u} y1={cy - u * 0.2} x2={cx + u} y2={cy - u * 0.2} stroke={wht} strokeWidth={lw} /></>; break;
    case "bell": g = <path d={`M${cx - u} ${cy}A${u} ${u} 0 0 1 ${cx + u} ${cy}L${cx + u * 1.2} ${cy + u * 0.7}L${cx - u * 1.2} ${cy + u * 0.7}Z`} fill={wht} />; break;
    case "star": {
      let d = "";
      for (let i = 0; i < 10; i++) { const r = i % 2 ? u * 0.5 : u * 1.2, an = -Math.PI / 2 + (i * Math.PI) / 5; d += `${i ? "L" : "M"}${cx + Math.cos(an) * r} ${cy + Math.sin(an) * r}`; }
      g = <path d={d + "Z"} fill={wht} />; break;
    }
    case "mail": g = <path d={`M${cx - u * 1.2} ${cy - u * 0.8}h${u * 2.4}v${u * 1.6}h${-u * 2.4}ZM${cx - u * 1.2} ${cy - u * 0.8}L${cx} ${cy + u * 0.1}L${cx + u * 1.2} ${cy - u * 0.8}`} fill="none" stroke={wht} strokeWidth={lw} strokeLinecap="round" strokeLinejoin="round" />; break;
    case "heart": g = <path d={`M${cx} ${cy + u}C${cx - u * 2} ${cy - u * 0.2} ${cx - u * 0.6} ${cy - u * 1.5} ${cx} ${cy - u * 0.4}C${cx + u * 0.6} ${cy - u * 1.5} ${cx + u * 2} ${cy - u * 0.2} ${cx} ${cy + u}Z`} fill={wht} />; break;
    default: g = <><circle cx={cx} cy={cy} r={u} fill="none" stroke={wht} strokeWidth={lw} /><circle cx={cx} cy={cy} r={u * 0.35} fill={wht} /></>;
  }
  return (
    <svg style={{ position: "absolute", left: x, top: y, overflow: "visible" }} width={s} height={s}>
      <defs>
        <linearGradient id={id} x1={0} y1={0} x2={0} y2={1}><stop offset={0} stopColor={mix(a.c, "#ffffff", 0.15)} /><stop offset={1} stopColor={mix(a.c, "#000000", 0.25)} /></linearGradient>
      </defs>
      <rect width={s} height={s} rx={s * 0.26} fill={`url(#${id})`} />
      {g}
    </svg>
  );
};

/** 红色计数角标（中心锚点，s 倍数：s = 1 时高 20px）。问题色，只在问题段 */
export const Badge: React.FC<{ x: number; y: number; text: string; s?: number }> = ({ x, y, text, s = 1 }) => {
  const h = 20 * s, w = Math.max(20 * s, text.length * 13 * s * 0.62 + 12 * s);
  return (
    <div style={{ position: "absolute", left: x - w / 2, top: y - h / 2, width: w, height: h, borderRadius: h / 2, background: PAL.red, boxShadow: `0 0 ${8 * s}px ${rgba(PAL.red, 0.5)}`, color: "#fff", fontSize: 13 * s, fontWeight: 700, lineHeight: `${h}px`, textAlign: "center", fontFamily: FONT.ui }}>
      {text}
    </div>
  );
};

export type NotifProps = {
  x: number; y: number; w: number; h: number;
  /** 图标种类 0~6 */
  app?: number;
  title?: string;
  body?: string;
  time?: string;
  /** 图标角上的红角标文字 */
  badge?: string | null;
  cheap?: boolean;
  alpha?: number;
};
/** 通知卡（左上锚点）：圆角 0.24h，图标 0.46h，标题 0.2h 粗，正文 0.18h 灰，右上角时间 */
export const Notif: React.FC<NotifProps> = ({ x, y, w, h, app = 0, title = "提醒", body = "你有 3 条未读消息", time = "现在", badge = null, cheap = true, alpha = 1 }) => {
  const s = h * 0.46, ix = h * 0.22, tx = ix + s + h * 0.18;
  return (
    <Panel x={x} y={y} w={w} h={h} r={h * 0.24} fill={PAL.surf2} cheap={cheap} alpha={alpha} style={{ overflow: "visible" }}>
      <AppIcon x={ix} y={(h - s) / 2} s={s} k={app} />
      <div style={{ position: "absolute", left: tx, top: h * 0.2, right: h * 0.9, fontSize: h * 0.2, fontWeight: 600, color: PAL.text, whiteSpace: "nowrap", overflow: "hidden" }}>{title}</div>
      <div style={{ position: "absolute", left: tx, top: h * 0.5, right: h * 0.2, fontSize: h * 0.18, fontWeight: 400, color: PAL.dim, whiteSpace: "nowrap", overflow: "hidden" }}>{body}</div>
      <div style={{ position: "absolute", right: h * 0.2, top: h * 0.2, fontSize: h * 0.15, fontWeight: 500, color: PAL.mute }}>{time}</div>
      {badge ? <Badge x={ix + s} y={(h - s) / 2} text={badge} s={h / 76} /> : null}
    </Panel>
  );
};

export const EXT_TINT: Record<string, string> = { PDF: "#E5534B", DOC: "#4C7DE8", JPG: "#4C9BE8", TXT: "#8A90A0", XLS: "#3FA36B", PNG: "#3FA36B", M4A: "#C561A8", ZIP: "#B07A3C", KEY: "#5B5FD8" };
export type FileIconProps = {
  /** 中心锚点 */
  x: number; y: number;
  /** 倍数：1 = 44×56 */
  s?: number;
  name?: string;
  ext?: string;
  tint?: string;
  label?: boolean;
  cheap?: boolean;
};
/** 折角文件图标：浅灰纸 + 彩色扩展名标签 + 三条文字线，下方等宽文件名 */
export const FileIcon: React.FC<FileIconProps> = ({ x, y, s = 1, name = "未命名.txt", ext = "TXT", tint, label = true, cheap = true }) => {
  const id = useSvgId("fi");
  const w = 44 * s, h = 56 * s, f = 12 * s, x0 = x - w / 2, y0 = y - h / 2 - 8 * s;
  const tc = tint ?? EXT_TINT[ext] ?? PAL.dim;
  return (
    <div style={{ position: "absolute", left: x0, top: y0, width: w, height: h }}>
      <svg width={w} height={h} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
        <defs><linearGradient id={id} x1={0} y1={0} x2={0} y2={1}><stop offset={0} stopColor="#E9ECF3" /><stop offset={1} stopColor="#B9BFCC" /></linearGradient></defs>
        {cheap ? <rect x={2 * s} y={4 * s} width={w} height={h} rx={5 * s} fill="rgba(0,0,0,0.35)" /> : null}
        <path d={`M${5 * s} 0H${w - f}L${w} ${f}V${h - 5 * s}Q${w} ${h} ${w - 5 * s} ${h}H${5 * s}Q0 ${h} 0 ${h - 5 * s}V${5 * s}Q0 0 ${5 * s} 0Z`} fill={`url(#${id})`} />
        <path d={`M${w - f} 0V${f}H${w}Z`} fill="#9EA5B4" />
        {[0, 1, 2].map((i) => <rect key={i} x={8 * s} y={(14 + i * 6) * s} width={(w - 18 * s) * (i === 2 ? 0.6 : 1)} height={2 * s} fill="rgba(40,46,60,0.28)" />)}
        <rect x={5 * s} y={h - 19 * s} width={w - 10 * s} height={12 * s} rx={3 * s} fill={tc} />
        <text x={w / 2} y={h - 13 * s} fill="#fff" fontSize={8 * s} fontWeight={700} textAnchor="middle" dominantBaseline="central" fontFamily={FONT.ui}>{ext}</text>
      </svg>
      {label ? <div style={{ position: "absolute", left: -w, width: w * 3, top: h + 5 * s, textAlign: "center", ...monoStyle(9 * s, 500, 0.02), textTransform: "none", color: PAL.text, whiteSpace: "nowrap" }}>{name.length > 16 ? name.slice(0, 15) + "…" : name}</div> : null}
    </div>
  );
};

const SKY = [["#F7B267", "#F4845F", "#7D4E88"], ["#8EC5FC", "#A7C7E7", "#E0C3FC"], ["#2B3A67", "#496A81", "#F2A65A"], ["#9BE3DE", "#BEEBE9", "#F4DADA"], ["#FFD194", "#D1913C", "#5C3D2E"], ["#3A1C71", "#D76D77", "#FFAF7B"]];
/** 程序化风景缩略图（左上锚点）：三色天空 + 日 + 三层山影。seed 决定样子 */
export const Photo: React.FC<{ x: number; y: number; w: number; h: number; seed?: number; border?: boolean; cheap?: boolean; r?: number }> = ({ x, y, w, h, seed = 1, border = true, cheap = true, r }) => {
  const id = useSvgId("ph");
  const rr = r ?? Math.min(w, h) * 0.06;
  let k = 0;
  const R = () => hash(seed * 7.919 + 13.1 + k++ * 1.731);
  const sky = SKY[Math.floor(R() * SKY.length) % SKY.length];
  const sun = { x: w * (0.2 + R() * 0.6), y: h * (0.25 + R() * 0.25), r: h * (0.07 + R() * 0.06) };
  const hills = [0, 1, 2].map((L) => {
    const base = h * (0.55 + L * 0.15);
    let px = 0, d = `M0 ${h}L0 ${base}`;
    while (px < w) { px += w * (0.08 + R() * 0.16); d += `L${Math.min(px, w)} ${base - h * R() * 0.22}`; }
    return { d: d + `L${w} ${h}Z`, fill: `rgba(${20 + L * 8},${24 + L * 6},${40 - L * 6},${0.35 + L * 0.25})` };
  });
  return (
    <svg style={{ position: "absolute", left: x, top: y, overflow: "visible" }} width={w} height={h}>
      <defs>
        <linearGradient id={`${id}s`} x1={0} y1={0} x2={0} y2={1}><stop offset={0} stopColor={sky[0]} /><stop offset={0.6} stopColor={sky[1]} /><stop offset={1} stopColor={sky[2]} /></linearGradient>
        <clipPath id={`${id}c`}><rect width={w} height={h} rx={rr} /></clipPath>
      </defs>
      {cheap ? <rect x={3} y={6} width={w} height={h} rx={rr} fill="rgba(0,0,0,0.4)" /> : null}
      <g clipPath={`url(#${id}c)`}>
        <rect width={w} height={h} fill={`url(#${id}s)`} />
        <circle cx={sun.x} cy={sun.y} r={sun.r} fill="rgba(255,250,235,0.85)" />
        {hills.map((hl, i) => <path key={i} d={hl.d} fill={hl.fill} />)}
      </g>
      {border ? <rect x={0.5} y={0.5} width={w - 1} height={h - 1} rx={rr} fill="none" stroke="rgba(255,255,255,0.18)" /> : null}
    </svg>
  );
};

export type WindowKind = "note" | "inbox" | "browser" | "sheet" | "chat" | "viewer" | "code";
export type WindowBoxProps = {
  x: number; y: number; w: number; h: number;
  title?: string;
  /** 标题栏小图标种类 */
  app?: number;
  /** 内容：内置几种，或自己放 children（相对内容区定位） */
  kind?: WindowKind;
  seed?: number;
  /** inbox：滚动像素；browser：标签页数 */
  scroll?: number;
  tabs?: number;
  r?: number;
  /** 标题栏高（默认 40） */
  bar?: number;
  cheap?: boolean;
  alpha?: number;
  children?: React.ReactNode;
};
const INBOX = ["每周摘要", "回复：回复：转发：终版方案", "你的订单已发货", "发票 #2291", "周会改时间了", "别错过这个", "安全提醒", "周六的照片"];
/** 窗口（左上锚点）：40px 标题栏只有小图标和标题（不画系统按钮、菜单栏）。内容区从标题栏下 1px 开始 */
export const WindowBox: React.FC<WindowBoxProps> = ({ x, y, w, h, title = "未命名", app = 6, kind, seed = 1, scroll = 0, tabs = 6, r = 14, bar = 40, cheap = false, alpha = 1, children }) => {
  const cw = w, ch = h - bar - 1;
  let k = 0;
  const R = () => hash(seed * 1.31 + 7 + k++ * 0.917);
  let content: React.ReactNode = null;
  if (kind === "inbox") {
    const rh = 46, off = scroll % rh, rows: React.ReactNode[] = [];
    for (let i = -1; i < ch / rh + 1; i++) {
      const yy = i * rh - off + 8, kk = i + Math.floor(scroll / rh);
      rows.push(
        <div key={i} style={{ position: "absolute", left: 0, top: yy, width: cw, height: rh }}>
          {hash(kk * 3.1 + seed) < 0.6 ? <div style={{ position: "absolute", left: 12, top: 12, width: 8, height: 8, borderRadius: 4, background: "#5B8CFF" }} /> : null}
          <div style={{ position: "absolute", left: 30, top: 5, fontSize: 13, fontWeight: 600, color: PAL.text, whiteSpace: "nowrap" }}>{INBOX[((kk % 8) + 8) % 8]}</div>
          <div style={{ position: "absolute", left: 30, top: 28, width: cw * (0.4 + hash(kk * 1.7) * 0.4), height: 5, background: PAL.mute }} />
          <div style={{ position: "absolute", left: 12, top: rh - 8, width: cw - 24, height: 1, background: "rgba(255,255,255,0.05)" }} />
        </div>,
      );
    }
    content = rows;
  } else if (kind === "browser") {
    const tw = (cw - 16) / tabs;
    content = (
      <>
        {Array.from({ length: tabs }, (_, i) => (
          <div key={i} style={{ position: "absolute", left: 8 + i * tw, top: 6, width: Math.max(1, tw - 3), height: 26, borderRadius: Math.min(7, tw / 3), background: i === tabs - 1 ? PAL.surf3 : "rgba(255,255,255,0.04)" }}>
            {tw > 34 ? <AppIcon x={6} y={6} s={14} k={i + seed} /> : null}
          </div>
        ))}
        <div style={{ position: "absolute", left: 12, top: 40, width: cw - 24, height: 24, borderRadius: 12, background: "rgba(255,255,255,0.05)" }} />
        {[0, 1, 2, 3, 4].map((i) => <div key={i} style={{ position: "absolute", left: 20, top: 84 + i * 26, width: (cw - 40) * (0.5 + R() * 0.5), height: 10, background: "rgba(255,255,255,0.06)" }} />)}
      </>
    );
  } else if (kind === "sheet") {
    const cells: React.ReactNode[] = [];
    for (let j = 0; j < ch / 24; j++) for (let i = 0; i < cw / 64; i++) if (R() < 0.55) cells.push(<div key={`${i}-${j}`} style={{ position: "absolute", left: i * 64 + 8, top: j * 24 + 4, ...monoStyle(11, 500, 0), color: PAL.dim }}>{Math.floor(R() * 9000 + 100)}</div>);
    content = (
      <>
        <div style={{ position: "absolute", inset: 0, backgroundImage: "linear-gradient(rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px)", backgroundSize: "64px 24px" }} />
        {cells}
      </>
    );
  } else if (kind === "chat") {
    content = Array.from({ length: 6 }, (_, i) => {
      const me = R() < 0.4, bw = cw * (0.35 + R() * 0.3);
      return <div key={i} style={{ position: "absolute", left: me ? cw - bw - 14 : 14, top: 14 + i * 40, width: bw, height: 30, borderRadius: 14, background: me ? "rgba(91,124,250,0.35)" : "rgba(255,255,255,0.07)" }} />;
    });
  } else if (kind === "viewer") {
    content = <Photo x={10} y={10} w={cw - 20} h={ch - 20} seed={seed} cheap={false} />;
  } else if (kind === "code") {
    content = Array.from({ length: Math.floor(ch / 20) }, (_, i) => {
      const ind = Math.floor(R() * 4) * 18;
      return <div key={i} style={{ position: "absolute", left: 20 + ind, top: 14 + i * 20, width: (cw - 60 - ind) * (0.2 + R() * 0.7), height: 8, background: `rgba(255,255,255,${0.05 + R() * 0.08})` }} />;
    });
  } else if (kind === "note") {
    content = <div style={{ position: "absolute", inset: 0, background: "rgba(255,255,255,0.035)" }} />;
  }
  return (
    <Panel x={x} y={y} w={w} h={h} r={r} cheap={cheap} alpha={alpha}>
      <div style={{ position: "absolute", left: 0, top: 0, width: w, height: bar, background: "rgba(255,255,255,0.025)" }} />
      <div style={{ position: "absolute", left: 0, top: bar, width: w, height: 1, background: PAL.line }} />
      <AppIcon x={13} y={bar / 2 - 9} s={18} k={app} />
      <div style={{ position: "absolute", left: 41, top: 0, height: bar, lineHeight: `${bar}px`, fontSize: 14, fontWeight: 500, color: PAL.dim, whiteSpace: "nowrap" }}>{title}</div>
      <div style={{ position: "absolute", left: 0, top: bar + 1, width: cw, height: ch, overflow: "hidden" }}>
        {content}
        {children}
      </div>
    </Panel>
  );
};

/** 存储条：p 0~1，0.6 起从灰渐红，>0.85 全红带红光。label 左上，value 右上（等宽） */
export const StorageBar: React.FC<{ x: number; y: number; w: number; h: number; p: number; label?: string; value?: string }> = ({ x, y, w, h, p, label = "存储空间快满了", value = "" }) => {
  const t = Math.min(1, Math.max(0, (p - 0.6) / 0.25));
  const c = p > 0.85 ? PAL.red : mix("#8A90A0", PAL.red, t);
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, height: h }}>
      <div style={{ position: "absolute", left: 0, bottom: h * 1.8, fontSize: h * 1.1, fontWeight: 600, color: PAL.text, whiteSpace: "nowrap" }}>{label}</div>
      <div style={{ position: "absolute", right: 0, bottom: h * 1.8, ...monoStyle(h * 0.9, 500, 0.02), textTransform: "none", color: PAL.dim }}>{value}</div>
      <div style={{ position: "absolute", inset: 0, borderRadius: h / 2, background: "rgba(255,255,255,0.06)" }} />
      <div style={{ position: "absolute", left: 0, top: 0, height: h, width: w * p, borderRadius: h / 2, background: c, boxShadow: p > 0.85 ? `0 0 ${h}px ${rgba(PAL.red, 0.6)}` : undefined }} />
    </div>
  );
};

/** 统一格子（中心锚点，s 边长，圆角 20%）：吸附网格里的一格。lit 时描边亮成强调色 */
export const Tile: React.FC<{ x: number; y: number; s: number; lit?: number; alpha?: number; children?: React.ReactNode }> = ({ x, y, s, lit = 0, alpha = 1, children }) => {
  const acc = useAccent();
  return (
    <div style={{ position: "absolute", left: x - s / 2, top: y - s / 2, width: s, height: s, borderRadius: s * 0.2, boxSizing: "border-box", opacity: alpha,
      background: `linear-gradient(180deg, #1F2430 0%, ${PAL.surf2} 100%)`,
      border: `1px solid ${lit > 0 ? rgba(acc, 0.25 + 0.6 * lit) : "rgba(255,255,255,0.09)"}`,
      boxShadow: `inset 0 1px 0 rgba(255,255,255,0.06)${lit > 0 ? `, 0 0 ${10 * lit}px ${rgba(acc, 0.35 * lit)}` : ""}`, overflow: "hidden" }}>
      {children}
    </div>
  );
};

/** 骨架占位（三条灰横线），格子里"还没内容"时用 */
export const Skeleton: React.FC<{ s: number }> = ({ s }) => (
  <>{[0, 1, 2].map((i) => <div key={i} style={{ position: "absolute", left: s * 0.2, top: s * (0.3 + i * 0.16), width: s * (i === 2 ? 0.35 : 0.6), height: Math.max(2, s * 0.05), borderRadius: 2, background: "rgba(255,255,255,0.12)" }} />)}</>
);

/** 强调色圆勾（中心锚点，r 半径，p 0~1 弹出） */
export const Check: React.FC<{ x: number; y: number; r?: number; p?: number }> = ({ x, y, r = 11, p = 1 }) => {
  const acc = useAccent();
  if (p <= 0) return null;
  const t = Math.min(1, p) - 1, s = 1 + t * t * (3.2 * t + 2.2);
  return (
    <svg style={{ position: "absolute", left: x - r * 2, top: y - r * 2, overflow: "visible", transform: `scale(${s})`, transformOrigin: "center" }} width={r * 4} height={r * 4}>
      <circle cx={r * 2} cy={r * 2} r={r} fill={acc} style={{ filter: `drop-shadow(0 0 6px ${rgba(acc, 0.7)})` }} />
      <path d={`M${r * 2 - r * 0.45} ${r * 2}l${r * 0.32} ${r * 0.36}l${r * 0.6} ${-r * 0.72}`} fill="none" stroke={PAL.ink} strokeWidth={r * 0.24} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

/** 强调色胶囊按钮（产品的号召，左上锚点）。深色字 */
export const AccentPill: React.FC<{ x: number; y: number; w: number; h: number; text: string; glow?: number }> = ({ x, y, w, h, text, glow = 1 }) => {
  const acc = useAccent();
  return <div style={{ position: "absolute", left: x, top: y, width: w, height: h, borderRadius: h / 2, background: acc, color: PAL.ink, fontSize: h * 0.45, fontWeight: 600, lineHeight: `${h}px`, textAlign: "center", boxShadow: glow > 0 ? `0 0 ${h * 0.6 * glow}px ${rgba(acc, 0.35 * glow)}` : undefined, whiteSpace: "nowrap" }}>{text}</div>;
};

/** 分段标签（左上锚点）：第 active 个高亮 */
export const SegTabs: React.FC<{ x: number; y: number; items: string[]; active?: number; px?: number }> = ({ x, y, items, active = 0, px = 16 }) => (
  <div style={{ position: "absolute", left: x, top: y, display: "flex", gap: 4, padding: 5, borderRadius: 12, background: "rgba(255,255,255,0.04)" }}>
    {items.map((s, i) => <div key={i} style={{ padding: `0 ${px * 1.1}px`, height: px * 1.9, lineHeight: `${px * 1.9}px`, borderRadius: 9, fontSize: px, fontWeight: 500, color: i === active ? PAL.text : PAL.dim, background: i === active ? "rgba(255,255,255,0.09)" : "transparent", whiteSpace: "nowrap" }}>{s}</div>)}
  </div>
);

/** 状态点（强调色发光小圆点，中心锚点） */
export const StatusDot: React.FC<{ x: number; y: number; r?: number }> = ({ x, y, r = 5 }) => {
  const acc = useAccent();
  return <div style={{ position: "absolute", left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: r, background: acc, boxShadow: `0 0 ${r * 1.6}px ${rgba(acc, 0.8)}` }} />;
};

// ---------- 通用元件（堆积、归位时用） ----------
export type ThingKind = "file" | "photo" | "notif" | "window";
export type Thing = {
  kind: ThingKind;
  /** 种子：决定图标、扩展名、照片样子 */
  seed: number;
  /** 文件名 / 通知标题 / 窗口标题 */
  label?: string;
  body?: string;
};
const EXTS = ["PDF", "DOC", "JPG", "TXT", "XLS", "PNG", "M4A", "ZIP", "KEY"];
/** 文件、照片、通知卡、窗口的统一入口（中心锚点）。s = 1 是正常大小；morph 0~1 把它变成统一格子（归位时） */
export const ThingView: React.FC<{ thing: Thing; x: number; y: number; s?: number; rot?: number; morph?: number; tile?: number; alpha?: number }> = ({ thing, x, y, s = 1, rot = 0, morph = 0, tile = 60, alpha = 1 }) => {
  const k = thing.seed;
  const size = { file: [44, 70], photo: [190, 130], notif: [330, 76], window: [420, 280] }[thing.kind];
  const ext = EXTS[Math.floor(hash(k * 2.3) * EXTS.length) % EXTS.length];
  const inner = (() => {
    if (thing.kind === "file") return <FileIcon x={size[0] / 2} y={size[1] / 2} name={thing.label ?? `文件_${k}.${ext.toLowerCase()}`} ext={ext} />;
    if (thing.kind === "photo") return <Photo x={0} y={0} w={size[0]} h={size[1]} seed={k} />;
    if (thing.kind === "notif") return <Notif x={0} y={0} w={size[0]} h={size[1]} app={k % APP_COUNT} title={thing.label ?? ["日历", "邮件", "提醒", "消息"][k % 4]} body={thing.body ?? ["5 分钟后开站会", "12 封未读", "有 3 条待办", "你被提到了"][k % 4]} badge={k % 5 === 0 ? String(3 + (k % 40)) : null} />;
    return <WindowBox x={0} y={0} w={size[0]} h={size[1]} title={thing.label ?? "未命名"} app={k % APP_COUNT} kind={(["note", "inbox", "browser", "sheet", "chat", "viewer", "code"] as WindowKind[])[k % 7]} seed={k} />;
  })();
  // 变形成格子：原样的元件缩小淡出，同时格子（里面是这类东西的小图）长出来
  const m = Math.min(1, Math.max(0, morph));
  const fit = (tile * 0.9) / Math.max(size[0], size[1]);
  const sc = s * lerp(1, fit, m);
  const ts = tile * s * lerp(Math.max(size[0], size[1]) / tile, 1, m);
  const em = m * m * (3 - 2 * m);
  return (
    <div style={{ position: "absolute", left: x, top: y, width: 0, height: 0, opacity: alpha, transform: `rotate(${rot}rad)` }}>
      {em < 1 ? <div style={{ position: "absolute", left: -size[0] / 2, top: -size[1] / 2, width: size[0], height: size[1], transform: `scale(${sc})`, transformOrigin: "50% 50%", opacity: 1 - em }}>{inner}</div> : null}
      {em > 0 ? <TileOf thing={thing} s={ts} alpha={em} /> : null}
    </div>
  );
};

/** 一件东西归位后的格子样子（中心在 0,0）：文件 → 小文件图标，照片 → 方形缩略图，通知 / 窗口 → 应用图标 */
export const TileOf: React.FC<{ thing: Thing; s: number; alpha?: number; lit?: number }> = ({ thing, s, alpha = 1, lit = 0 }) => {
  const k = thing.seed;
  const ext = EXTS[Math.floor(hash(k * 2.3) * EXTS.length) % EXTS.length];
  return (
    <Tile x={0} y={0} s={s} alpha={alpha} lit={lit}>
      {thing.kind === "file" ? <FileIcon x={s / 2} y={s / 2 + s * 0.06} s={s / 78} ext={ext} label={false} cheap={false} /> : null}
      {thing.kind === "photo" ? <Photo x={s * 0.07} y={s * 0.07} w={s * 0.86} h={s * 0.86} seed={k} cheap={false} r={s * 0.14} /> : null}
      {thing.kind === "notif" || thing.kind === "window" ? <AppIcon x={s * 0.22} y={s * 0.22} s={s * 0.56} k={k % APP_COUNT} /> : null}
    </Tile>
  );
};
