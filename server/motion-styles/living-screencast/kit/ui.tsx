// 重绘的界面：桌面、应用窗口和常用部件。全部是矢量（HTML/SVG），怎么放大都清晰。
// 所有部件都用世界坐标的盒子 box 定位（{x, y, w, h}，1080p 下的像素）；颜色从 usePalette() 取，亮暗主题自动跟随。
// 每个部件旁边配了算位置的函数（xxxBox），像素角色、光标、聚光都用它们找元素，不要手写坐标。
import React from "react";
import { Box, FONT, inset } from "./theme";
import { usePalette } from "./Stage";
import { useShot } from "./motion";

const abs = (b: Box): React.CSSProperties => ({ position: "absolute", left: b.x, top: b.y, width: b.w, height: b.h });

// ───────── 桌面
/** 桌面壁纸（三团暖色径向渐变，铺得比画面大很多，推拉时不露边）+ 半透明菜单栏 */
export const Desktop: React.FC<{ W?: number; H?: number; app?: string; menu?: string[]; clock?: string }> = ({ W: w0, H: h0, app = "应用", menu = ["文件", "编辑", "显示", "窗口", "帮助"], clock = "周五 9:41" }) => {
  const P = usePalette();
  const shot = useShot();
  const W = w0 ?? shot.W, H = h0 ?? shot.H;
  const sx = W / 1920, sy = H / 1080;
  return (
    <>
      <div style={{ position: "absolute", left: -1200, top: -900, width: W + 2400, height: H + 1800, background: [
        `radial-gradient(${900 * sx}px ${620 * sy}px at ${1550 * sx}px ${1100 * sy}px, ${P.w1} 0, transparent 70%)`,
        `radial-gradient(${1000 * sx}px ${700 * sy}px at ${(2850 - 1200) * sx + 1200}px ${(1780 - 900) * sy + 900}px, ${P.w2} 0, transparent 70%)`,
        `radial-gradient(${700 * sx}px ${500 * sy}px at ${(2540 - 1200) * sx + 1200}px ${(1000 - 900) * sy + 900}px, ${P.w3} 0, transparent 70%)`, P.w0].join(",") }} />
      <div style={{ position: "absolute", left: -1200, top: 0, width: W + 2400, height: 30, background: P.menubar }} />
      <div style={{ position: "absolute", left: 0, top: 0, width: W, height: 30, display: "flex", alignItems: "center", gap: 22, padding: "0 20px", fontSize: 13.5, fontWeight: 500, color: P.ink2, whiteSpace: "nowrap" }}>
        <b style={{ fontWeight: 700, color: P.ink }}>{app}</b>{menu.map((m) => <span key={m}>{m}</span>)}
        <span style={{ marginLeft: "auto" }}>{clock}</span>
      </div>
    </>
  );
};

/** 红黄绿三个窗口按钮 */
export const Lights: React.FC<{ size?: number }> = ({ size = 12 }) => (
  <div style={{ display: "flex", gap: size * 0.67 }}>{["#EC6A5E", "#F4BF4F", "#61C554"].map((c) => <i key={c} style={{ width: size, height: size, borderRadius: "50%", background: c, display: "block" }} />)}</div>
);

/** 窗口布局：给出窗口盒子，算出标题栏、侧栏、主区、右侧面板的盒子 */
export function appLayout(win: Box, o: { sidebar?: number; pane?: number; titleH?: number } = {}) {
  const th = o.titleH ?? 46, sw = o.sidebar ?? 262, pw = o.pane ?? 0;
  const body = { x: win.x, y: win.y + th, w: win.w, h: win.h - th };
  const sidebar = { x: body.x, y: body.y, w: sw, h: body.h };
  const main = { x: body.x + sw, y: body.y, w: body.w - sw - pw, h: body.h };
  const pane = { x: main.x + main.w, y: body.y, w: pw, h: body.h };
  return { title: { x: win.x, y: win.y, w: win.w, h: th }, body, sidebar, main, pane };
}

/** 竖屏窗口布局：不要侧栏，主区在上、面板在下（paneH 是面板高度） */
export function appLayoutV(win: Box, o: { paneH?: number; titleH?: number } = {}) {
  const th = o.titleH ?? 46, ph = o.paneH ?? 0;
  const body = { x: win.x, y: win.y + th, w: win.w, h: win.h - th };
  const main = { x: body.x, y: body.y, w: body.w, h: body.h - ph };
  const pane = { x: body.x, y: main.y + main.h, w: body.w, h: ph };
  return { title: { x: win.x, y: win.y, w: win.w, h: th }, body, sidebar: { x: body.x, y: body.y, w: 0, h: body.h }, main, pane };
}

/**
 * 应用窗口：圆角 14、双层软阴影，标题栏有三个按钮和居中的分段切换。
 * children 用世界坐标定位，会被窗口裁切。opacity / scale 给开窗动画用（scale 以窗口中心为原点）。
 */
export const AppWindow: React.FC<{ box: Box; tabs?: string[]; active?: number; opacity?: number; scale?: number; titleH?: number; children?: React.ReactNode }> = ({ box, tabs, active = 0, opacity = 1, scale = 1, titleH = 46, children }) => {
  const P = usePalette();
  return (
    <div style={{ ...abs(box), background: P.ivory, borderRadius: 14, overflow: "hidden", opacity, transform: `scale(${scale})`, boxShadow: `0 0 0 1px rgba(0,0,0,.09), 0 30px 80px ${P.shadow}, 0 8px 24px ${P.shadow}` }}>
      <div style={{ position: "absolute", left: -box.x, top: -box.y }}>{children}</div>
      <div style={{ position: "absolute", left: 0, top: 0, right: 0, height: titleH, display: "flex", alignItems: "center", padding: "0 16px", borderBottom: `1px solid ${P.line}`, background: P.side }}>
        <Lights />
        {tabs ? (
          <div style={{ position: "absolute", left: "50%", top: (titleH - 30) / 2, transform: "translateX(-50%)", display: "flex", background: P.oat, borderRadius: 9, padding: 3, fontSize: 13.5, fontWeight: 500, color: P.mute, whiteSpace: "nowrap" }}>
            {tabs.map((x, i) => <span key={x} style={{ padding: "4px 18px", borderRadius: 7, ...(i === active ? { background: P.field, color: P.ink, boxShadow: "0 1px 2px rgba(0,0,0,.08)" } : {}) }}>{x}</span>)}
          </div>
        ) : null}
      </div>
    </div>
  );
};

/** 面板底色块（侧栏、主区、右侧面板的背景和分隔线） */
export const Panel: React.FC<{ box: Box; tone?: "side" | "ivory" | "panel"; borderLeft?: boolean; borderRight?: boolean; blur?: number; children?: React.ReactNode }> = ({ box, tone = "ivory", borderLeft, borderRight, blur = 0, children }) => {
  const P = usePalette();
  return (
    <div style={{ ...abs(box), background: P[tone], borderLeft: borderLeft ? `1px solid ${P.line}` : undefined, borderRight: borderRight ? `1px solid ${P.line}` : undefined, filter: blur > 0.05 ? `blur(${blur}px)` : undefined }}>
      <div style={{ position: "absolute", left: -box.x, top: -box.y }}>{children}</div>
    </div>
  );
};

// ───────── 侧栏
export type SessionItem = { name: string; on?: boolean; run?: boolean; p?: number };
/** 侧栏：新建按钮 + 分组标题 + 会话列表 + 底部项目名。行高 34 */
export const Sidebar: React.FC<{ box: Box; newLabel?: string; kb?: string; newHot?: boolean; section?: string; items: SessionItem[]; footer?: string }> = ({ box, newLabel = "新建会话", kb = "⌘N", newHot, section = "会话", items, footer }) => {
  const P = usePalette();
  return (
    <div style={{ ...abs(box), background: P.side, borderRight: `1px solid ${P.line}`, padding: "14px 12px", display: "flex", flexDirection: "column", gap: 4, fontSize: 14, color: P.ink2 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 9, padding: "9px 11px", borderRadius: 9, fontWeight: 600, background: newHot ? P.sel : undefined }}>
        <span style={{ fontSize: 18, color: P.clay }}>＋</span>{newLabel}<span style={{ marginLeft: "auto", fontSize: 12, color: P.mute, fontWeight: 500 }}>{kb}</span>
      </div>
      <div style={{ fontSize: 12, color: P.mute, fontWeight: 600, padding: "14px 11px 6px", letterSpacing: ".02em" }}>{section}</div>
      {items.map((s, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 9, padding: "0 11px", height: 34 * (s.p ?? 1), opacity: s.p ?? 1, borderRadius: 9, whiteSpace: "nowrap", overflow: "hidden", ...(s.on ? { background: P.sel, color: P.ink, fontWeight: 500 } : {}) }}>
          <span style={{ width: 8, height: 8, borderRadius: 2, flex: "none", background: s.run ? P.clay : P.faint, boxShadow: s.run ? `0 0 0 3px ${P.clayT}` : undefined }} />{s.name}
        </div>
      ))}
      {footer ? <div style={{ marginTop: "auto", borderTop: `1px solid ${P.line}`, padding: "12px 11px 2px", fontSize: 13, color: P.mute }}>{footer}</div> : null}
    </div>
  );
};
/** 侧栏第 i 个会话行的盒子 */
export const sessionBox = (sidebar: Box, i: number): Box => ({ x: sidebar.x + 12, y: sidebar.y + 14 + 42 + 4 + 38 + 4 + i * 38, w: sidebar.w - 24, h: 34 });

/** 面板顶上的标签条（高 46）：文件 / 计划 / 改动 / 预览…… */
export const TabStrip: React.FC<{ box: Box; tabs: string[]; active: number; title?: string }> = ({ box, tabs, active, title }) => {
  const P = usePalette();
  return (
    <div style={{ ...abs({ ...box, h: 46 }), borderBottom: `1px solid ${P.line}`, display: "flex", alignItems: "center", gap: 4, padding: "0 10px", fontSize: 13.5, background: P.side, whiteSpace: "nowrap" }}>
      {title ? <b style={{ fontWeight: 600, fontSize: 14, color: P.ink, padding: "0 8px" }}>{title}</b> : null}
      {tabs.map((x, i) => <span key={x} style={{ padding: "6px 12px", borderRadius: 7, color: i === active ? P.ink : P.mute, fontWeight: 500, background: i === active ? P.oat : undefined }}>{x}</span>)}
    </div>
  );
};

// ───────── 对话
/** 用户消息气泡（靠右，oat 底，圆角 16） */
export const Bubble: React.FC<{ box: Box; children: React.ReactNode; opacity?: number; dy?: number }> = ({ box, children, opacity = 1, dy = 0 }) => {
  const P = usePalette();
  return <div style={{ ...abs(box), top: box.y + dy, background: P.oat, borderRadius: 16, padding: "11px 16px", fontSize: 16, lineHeight: 1.55, color: P.ink, opacity, overflow: "hidden" }}>{children}</div>;
};
/** 提到的文件（@ 文件名）：陶土色小标签 */
export const Mention: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const P = usePalette();
  return <span style={{ color: P.clay2, background: P.clayT, borderRadius: 5, padding: "0 4px", fontWeight: 500 }}>{children}</span>;
};
/** 助手的回复：p 0～1 逐词出现（中文按字） */
export const ReplyText: React.FC<{ box: Box; text: string; p?: number }> = ({ box, text, p = 1 }) => {
  const P = usePalette();
  const parts = /\s/.test(text) ? text.split(/(\s+)/) : Array.from(text);
  const n = Math.round(parts.length * Math.min(1, p));
  return <div style={{ ...abs(box), fontSize: 16, lineHeight: 1.55, color: P.ink2 }}>{parts.map((x, i) => <span key={i} style={{ opacity: i < n ? 1 : 0 }}>{x}</span>)}</div>;
};

export const Spinner: React.FC<{ angle: number; size?: number }> = ({ angle, size = 14 }) => {
  const P = usePalette();
  return <svg width={size} height={size} viewBox="0 0 14 14" style={{ transform: `rotate(${angle}deg)` }}><circle cx={7} cy={7} r={5} fill="none" stroke={P.line2} strokeWidth={2} /><path d="M7 2a5 5 0 0 1 5 5" fill="none" stroke={P.clay} strokeWidth={2} strokeLinecap="round" /></svg>;
};
export const Tick: React.FC<{ size?: number }> = ({ size = 14 }) => {
  const P = usePalette();
  return <svg width={size} height={size} viewBox="0 0 14 14"><circle cx={7} cy={7} r={6} fill={P.addI} /><path d="M4 7.2l2 2 4-4.2" fill="none" stroke="#fff" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" /></svg>;
};
const ICONS: Record<string, string> = {
  read: "M2 1.5h5l3 3v6H2z", search: "M5 1.7a3.3 3.3 0 1 0 0 6.6a3.3 3.3 0 1 0 0-6.6M7.5 7.5 11 11", edit: "M2 10l1-3 5.5-5.5 2 2L5 9z",
  run: "M3 2l7 4-7 4z", shot: "M1.5 3h9v7h-9z", pr: "M3 4v4M9 8V5.5A2 2 0 0 0 7 3.5H5.5",
};
/** 工具调用行（高 26）：图标 / 转圈 / 绿勾 + 动词 + 等宽参数 */
export const ToolRow: React.FC<{ x: number; y: number; icon?: keyof typeof ICONS; verb: string; arg: string; state?: "idle" | "spin" | "done"; t?: number; extra?: React.ReactNode; opacity?: number }> = ({ x, y, icon = "read", verb, arg, state = "idle", t = 0, extra, opacity = 1 }) => {
  const P = usePalette();
  return (
    <div style={{ position: "absolute", left: x, top: y, height: 26, display: "flex", alignItems: "center", gap: 10, fontSize: 14, color: P.mute, whiteSpace: "nowrap", opacity }}>
      <span style={{ width: 18, height: 18, borderRadius: 5, background: P.oat, display: "grid", placeItems: "center" }}>
        {state === "done" ? <Tick /> : state === "spin" ? <Spinner angle={t * 360} /> : <svg width={12} height={12} viewBox="0 0 12 12"><path d={ICONS[icon]} fill={icon === "run" ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.3} /></svg>}
      </span>
      <b style={{ color: P.ink2, fontWeight: 600 }}>{verb}</b><code style={{ fontFamily: FONT.mono, fontSize: 13, color: P.ink2 }}>{arg}</code>{extra}
    </div>
  );
};
/** 改动统计条：n 个文件 +a −d 查看 ›（高约 40）。hot 时外圈陶土色光环 */
export const StatChip: React.FC<{ x: number; y: number; files: number; add: number; del: number; label?: string; hot?: boolean; opacity?: number; scale?: number }> = ({ x, y, files, add, del, label = "查看 ›", hot, opacity = 1, scale = 1 }) => {
  const P = usePalette();
  return (
    <div style={{ position: "absolute", left: x, top: y, display: "inline-flex", alignItems: "center", gap: 10, border: `1px solid ${P.line2}`, background: P.field, borderRadius: 10, padding: "8px 14px", fontSize: 14.5, fontWeight: 600, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", color: P.ink, opacity, transform: `scale(${scale})`, transformOrigin: "0 50%", boxShadow: hot ? `0 0 0 3px ${P.clayT}` : "0 1px 2px rgba(0,0,0,.04)" }}>
      {files} 个文件 <span style={{ color: P.addI }}>+{add}</span><span style={{ color: P.delI }}>−{del}</span><span style={{ color: P.mute, fontWeight: 500 }}>{label}</span>
    </div>
  );
};

// ───────── 输入框
export type PromptBoxProps = {
  box: Box;
  /** 已输入的内容（可以夹 <Mention>） */
  text?: React.ReactNode;
  placeholder?: string;
  caret?: boolean;
  focus?: boolean;
  /** 模式胶囊：文字和色调（plan 蓝紫、accent 陶土、默认中性） */
  mode?: string; modeTone?: "plain" | "plan" | "accent";
  model?: string;
  sendDim?: boolean;
};
/** 底部输入框（圆角 18，聚焦时陶土色描边 + 光环）：文字区、＋、模式胶囊、模型胶囊、发送键 */
export const PromptBox: React.FC<PromptBoxProps> = ({ box, text, placeholder = "描述一个任务，或输入 / 调出命令", caret, focus, mode = "手动", modeTone = "plain", model = "模型 ▾", sendDim }) => {
  const P = usePalette();
  const tone = modeTone === "plan" ? { background: P.plan, borderColor: P.planB, color: P.planI } : modeTone === "accent" ? { background: P.clayT, borderColor: P.clay, color: P.clay2 } : {};
  const pill: React.CSSProperties = { border: `1px solid ${P.line2}`, borderRadius: 8, padding: "4px 10px", fontWeight: 500, color: P.ink2, background: P.field, whiteSpace: "nowrap" };
  return (
    <div style={{ ...abs(box), border: `1px solid ${focus ? P.clay : P.line2}`, background: P.field, borderRadius: 18, boxShadow: focus ? `0 0 0 3px ${P.clayT}, 0 2px 10px ${P.shadow}` : `0 2px 10px ${P.shadow}`, padding: "16px 18px 12px", display: "flex", flexDirection: "column" }}>
      <div style={{ fontSize: 17, lineHeight: 1.5, flex: 1, color: P.ink, whiteSpace: "pre-wrap" }}>
        {text ? text : <span style={{ color: P.faint }}>{placeholder}</span>}
        {caret ? <span style={{ display: "inline-block", width: 2, height: 21, background: P.clay, verticalAlign: -4, marginLeft: 1 }} /> : null}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13.5, color: P.mute }}>
        <span style={{ width: 30, height: 30, borderRadius: 8, border: `1px solid ${P.line2}`, display: "grid", placeItems: "center", fontSize: 18 }}>＋</span>
        <span style={{ ...pill, ...tone }}>{mode} ▾</span><span style={pill}>{model}</span>
        <span style={{ marginLeft: "auto", width: 34, height: 34, borderRadius: 10, background: P.clay, display: "grid", placeItems: "center", opacity: sendDim ? 0.35 : 1 }}>
          <svg width={16} height={16} viewBox="0 0 16 16"><path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" stroke="#fff" strokeWidth={2} fill="none" strokeLinecap="round" /></svg>
        </span>
      </div>
    </div>
  );
};
/** 输入框里的点：发送键、模式胶囊、文字末尾（光标、角色瞄准用） */
export const promptParts = (box: Box) => ({
  send: { x: box.x + box.w - 18 - 34, y: box.y + box.h - 12 - 34, w: 34, h: 34 },
  mode: { x: box.x + 18 + 40, y: box.y + box.h - 12 - 32, w: 96, h: 30 },
  text: { x: box.x + 18, y: box.y + 16, w: box.w - 36, h: 26 },
});

// ───────── 弹出菜单
export type MenuItem = { label: string; sub?: string; kb?: string; icon?: string };
/** 弹出菜单（圆角 12，阴影 0 12 36）。p 0→1 出场：透明度 ×1.5、缩放 0.92→1，原点 originX/Y */
export const Popover: React.FC<{ box: Box; items: MenuItem[]; hl?: number; check?: number; p?: number; origin?: string; accent?: number }> = ({ box, items, hl = -1, check = -1, p = 1, origin = "20% 100%", accent = -1 }) => {
  const P = usePalette();
  if (p <= 0) return null;
  return (
    <div style={{ ...abs(box), height: undefined, background: P.field, border: `1px solid ${P.line2}`, borderRadius: 12, boxShadow: `0 12px 36px ${P.shadow}`, padding: 6, fontSize: 14.5, opacity: Math.min(1, p * 1.5), transform: `scale(${0.92 + 0.08 * Math.min(1, p)})`, transformOrigin: origin, color: P.ink }}>
      {items.map((it, i) => (
        <div key={i} style={{ padding: "9px 12px", borderRadius: 8, display: "flex", gap: 12, alignItems: "center", whiteSpace: "nowrap", height: 52, background: i === hl ? P.oat : undefined }}>
          {it.icon ? <span style={{ fontFamily: FONT.mono, color: i === hl ? P.clay2 : P.mute }}>{it.icon}</span> : null}
          <div style={i === accent ? { color: P.planI, fontWeight: 600 } : undefined}>{it.label}{it.sub ? <small style={{ display: "block", color: P.mute, fontSize: 12.5, fontWeight: 400 }}>{it.sub}</small> : null}</div>
          {i === check ? <span style={{ marginLeft: "auto", color: P.mute, fontSize: 12 }}>✓</span> : it.kb ? <span style={{ marginLeft: "auto", color: P.mute, fontSize: 12 }}>{it.kb}</span> : null}
        </div>
      ))}
    </div>
  );
};
/** 菜单第 i 项的盒子 / 整个菜单的高度 */
export const menuItemBox = (box: Box, i: number): Box => ({ x: box.x + 7, y: box.y + 7 + i * 52, w: box.w - 14, h: 52 });
export const menuHeight = (n: number) => 14 + n * 52;

// ───────── 文件树
export type FileRow = { name: string; depth?: number; folder?: boolean; lit?: boolean; read?: boolean };
/** 文件树（等宽字，行高 34）。lit 行陶土色高亮，read 行右侧标"已读" */
export const FileTree: React.FC<{ box: Box; rows: FileRow[]; readLabel?: string }> = ({ box, rows, readLabel = "已读" }) => {
  const P = usePalette();
  return (
    <div style={{ ...abs(box), padding: "14px 10px", fontSize: 14.5, fontFamily: FONT.mono, color: P.ink2 }}>
      {rows.map((r, i) => (
        <div key={i} style={{ padding: `0 10px 0 ${10 + (r.depth ?? 0) * 18}px`, height: 34, display: "flex", alignItems: "center", borderRadius: 6, whiteSpace: "pre", ...(r.lit ? { background: P.clayT, color: P.clay2 } : {}) }}>
          {r.folder ? "▾ " : ""}{r.name}{r.read ? <span style={{ marginLeft: "auto", fontFamily: FONT.ui, fontSize: 12, fontWeight: 600, color: P.clay2 }}>{readLabel}</span> : null}
        </div>
      ))}
    </div>
  );
};
/** 文件树第 i 行的盒子（文字区：按名字长度估宽度） */
export const fileRowBox = (box: Box, i: number, row?: FileRow): Box => {
  const x = box.x + 10 + 10 + (row?.depth ?? 0) * 18;
  return { x, y: box.y + 14 + i * 34, w: row ? Math.max(40, (row.name.length + (row.folder ? 2 : 0)) * 8.7) : box.w - 40, h: 34 };
};

// ───────── 计划卡
/** 计划面板：衬线标题、徽标 + 虚线说明、编号清单。progress[i] 0～1 是第 i 条写出的进度（宽度展开） */
export const PlanCard: React.FC<{ box: Box; title: string; badge?: string; note?: string; items: React.ReactNode[]; progress?: number[]; metaOpacity?: number }> = ({ box, title, badge = "计划模式", note = "没有改动任何文件", items, progress, metaOpacity = 1 }) => {
  const P = usePalette();
  return (
    <div style={{ ...abs(box), padding: "26px 30px", fontSize: 15.5, lineHeight: 1.6, whiteSpace: "nowrap", color: P.ink }}>
      <div style={{ fontFamily: FONT.serif, fontWeight: 500, fontSize: 28, marginBottom: 6 }}>{title}</div>
      <div style={{ fontSize: 13, color: P.mute, marginBottom: 20, display: "flex", gap: 10, alignItems: "center", opacity: metaOpacity }}>
        <span style={{ borderRadius: 6, padding: "2px 8px", fontWeight: 600, fontSize: 12.5, background: P.plan, color: P.planI }}>{badge}</span>
        <span style={{ borderRadius: 6, padding: "2px 8px", border: `1px dashed ${P.line2}` }}>{note}</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {items.map((x, i) => {
          const p = progress ? progress[i] ?? 0 : 1;
          return (
            <div key={i} style={{ display: "flex", gap: 12, alignItems: "center", height: 26, opacity: p > 0 ? 1 : 0 }}>
              <span style={{ flex: "none", width: 24, height: 24, borderRadius: 6, background: P.oat, display: "grid", placeItems: "center", fontSize: 13, fontWeight: 600, color: P.ink2 }}>{i + 1}</span>
              <div style={{ overflow: "hidden", maxWidth: p >= 1 ? 9999 : 20 + p * 520 }}>{x}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
/** 计划卡里的点：徽标后面的说明框、第 i 条文字（宽 w 由调用方给，默认 400） */
export const planParts = (box: Box, noteW = 140) => ({
  note: { x: box.x + 30 + 82, y: box.y + 26 + 45 + 6, w: noteW, h: 24 } as Box,
  item: (i: number, w = 400): Box => ({ x: box.x + 30 + 36, y: box.y + 26 + 45 + 6 + 24 + 20 + i * 40, w, h: 26 }),
});

// ───────── 代码 / diff
const KW = /\b(export|const|let|function|return|import|from|if|else|await|async)\b/g;
/** 极简语法着色：关键字紫、字符串绿、函数蓝 */
export const CodeText: React.FC<{ text: string; fns?: string[] }> = ({ text, fns = [] }) => {
  const P = usePalette();
  const re = new RegExp(`(${KW.source})|('[^']*'|"[^"]*")|\\b(${fns.length ? fns.join("|") : "\\u0000"})\\b`, "g");
  const out: React.ReactNode[] = []; let last = 0; let m: RegExpExecArray | null; let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(<span key={k++} style={{ color: m[1] ? P.kk : m[3] ? P.ks : P.kf }}>{m[0]}</span>);
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return <>{out}</>;
};
export type DiffLine = { sg?: "+" | "-" | " "; text: string; no?: number; sel?: boolean; hov?: boolean; caret?: boolean };
/** diff 视图（等宽，行高 27）：新增绿底、删除红底删除线，sel 行左边陶土色竖条，hov 行描边。左侧可带文件列表 */
export const DiffView: React.FC<{ box: Box; lines: DiffLine[]; files?: { name: string; add: number; del: number }[]; fns?: string[]; after?: { index: number; node: React.ReactNode } }> = ({ box, lines, files, fns, after }) => {
  const P = usePalette();
  const fw = files ? 210 : 0;
  return (
    <div style={{ ...abs(box), display: "flex", color: P.ink }}>
      {files ? (
        <div style={{ width: fw, flex: "none", borderRight: `1px solid ${P.line}`, padding: "12px 8px", fontSize: 13.5, background: P.ivory }}>
          {files.map((f, i) => <div key={i} style={{ padding: "7px 10px", borderRadius: 7, display: "flex", gap: 6, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", ...(i === 0 ? { background: P.oat, fontWeight: 600 } : {}) }}>{f.name}<span style={{ color: P.addI, marginLeft: "auto", fontWeight: 600 }}>+{f.add}</span>{f.del ? <span style={{ color: P.delI, fontWeight: 600 }}>−{f.del}</span> : null}</div>)}
        </div>
      ) : null}
      <div style={{ flex: 1, fontFamily: FONT.mono, fontSize: 14.5, lineHeight: "27px", paddingTop: 12, minWidth: 0 }}>
        {lines.map((l, i) => {
          const bg = l.sg === "+" ? P.add : l.sg === "-" ? P.del : undefined, sc = l.sg === "+" ? P.addI : l.sg === "-" ? P.delI : P.faint;
          return (
            <React.Fragment key={i}>
              <div style={{ display: "flex", whiteSpace: "pre", paddingRight: 12, height: 27, overflow: "hidden", background: bg, boxShadow: l.sel ? `inset 3px 0 0 ${P.clay}` : undefined, outline: l.hov ? `1px solid ${P.line2}` : undefined, outlineOffset: -1 }}>
                <span style={{ width: 48, textAlign: "right", paddingRight: 14, color: sc, flex: "none" }}>{l.no ?? i + 1}</span>
                <span style={{ width: 18, flex: "none", color: sc }}>{l.sg && l.sg !== " " ? l.sg : ""}</span>
                <span style={l.sg === "-" ? { textDecoration: "line-through", textDecorationColor: P.delI, opacity: 0.75 } : undefined}><CodeText text={l.text} fns={fns} />{l.caret ? <span style={{ display: "inline-block", width: 2, height: 17, background: P.clay, verticalAlign: -3 }} /> : null}</span>
              </div>
              {after && after.index === i ? after.node : null}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
/** diff 第 i 行的盒子（不含插入的评论框；有评论框时，其后的行往下加评论框高度） */
export const diffLineBox = (box: Box, i: number, o: { files?: boolean; textW?: number } = {}): Box => ({ x: box.x + (o.files ? 210 : 0) + 66, y: box.y + 12 + i * 27, w: o.textW ?? 420, h: 27 });

/** 行内评论框（插在 diff 行之后）：谁写的 + 文字 + ⌘↵ 提示。h 0～1 是展开进度（高 118） */
export const CommentBox: React.FC<{ who: string; text: React.ReactNode; h?: number; sent?: boolean; caret?: boolean; hint?: string }> = ({ who, text, h = 1, sent, caret, hint = "提交" }) => {
  const P = usePalette();
  if (h <= 0) return null;
  const kbd: React.CSSProperties = { border: `1px solid ${P.line2}`, borderBottomWidth: 2, borderRadius: 5, padding: "0 5px", fontSize: 12, background: P.ivory };
  return (
    <div style={{ margin: "6px 16px 6px 66px", border: `1px solid ${sent ? P.clay : P.line2}`, borderRadius: 12, background: sent ? P.clayT : P.field, boxShadow: `0 6px 20px ${P.shadow}`, fontFamily: FONT.ui, fontSize: 15, lineHeight: 1.5, padding: "12px 14px", overflow: "hidden", height: h * 118, opacity: Math.min(1, h * 2), color: P.ink }}>
      <div style={{ fontSize: 12.5, color: P.mute, marginBottom: 4, whiteSpace: "nowrap" }}>{who}</div>
      {text}{caret ? <span style={{ display: "inline-block", width: 2, height: 18, background: P.clay, verticalAlign: -3 }} /> : null}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8, fontSize: 12.5, color: P.mute }}><span style={kbd}>⌘</span><span style={kbd}>↵</span> {hint}</div>
    </div>
  );
};

// ───────── 预览里的被测应用
/** 地址栏（高 32）：转圈 + 地址 + 底部加载进度条 */
export const UrlBar: React.FC<{ box: Box; url: string; load?: number }> = ({ box, url, load = 1 }) => {
  const P = usePalette();
  return (
    <div style={{ ...abs(box), borderRadius: 8, background: P.oat, display: "flex", alignItems: "center", padding: "0 12px", fontSize: 13.5, color: P.ink2, gap: 8, overflow: "hidden" }}>
      <span>⟳</span>{url}<span style={{ position: "absolute", left: 0, bottom: 0, height: 2, background: P.clay, width: `${Math.min(1, load) * 100}%`, opacity: load >= 1 ? 0 : 1 }} />
    </div>
  );
};
/** 骨架屏（预览加载中）：三块灰条呼吸 */
export const Skeleton: React.FC<{ box: Box; t: number; opacity?: number }> = ({ box, t, opacity = 1 }) => {
  const P = usePalette();
  return (
    <div style={{ ...abs(box), background: P.panel, display: "flex", flexDirection: "column", alignItems: "center", gap: 22, paddingTop: box.h * 0.2, opacity }}>
      <i style={{ display: "block", width: 360, height: 120, borderRadius: 10, background: P.oat, opacity: 0.5 + 0.5 * Math.sin(t * 9) }} />
      <i style={{ display: "block", width: 200, height: 18, borderRadius: 10, background: P.oat }} />
      <i style={{ display: "block", width: 260, height: 48, borderRadius: 10, background: P.oat }} />
    </div>
  );
};
/**
 * 被测小应用：番茄钟式的大数字页面（高反差衬线大数字 + 灰色说明 + 两个按钮），右上角是主题开关（太阳 / 月亮）。
 * 颜色取当前主题的 appBg / appInk / appSoft，揭开暗色时这一页也一起变。
 */
export const TimerApp: React.FC<{ box: Box; name?: string; time?: string; sub?: string; buttons?: [string, string]; icon?: "sun" | "moon"; opacity?: number; bigSize?: number }> = ({ box, name = "番茄钟", time = "25:00", sub = "专注 · 第 1 轮 / 共 4 轮", buttons = ["开始", "重置"], icon = "moon", opacity = 1, bigSize = 150 }) => {
  const P = usePalette();
  return (
    <div style={{ ...abs(box), background: P.appBg, color: P.appInk, display: "flex", flexDirection: "column", alignItems: "center", opacity, overflow: "hidden" }}>
      <div style={{ alignSelf: "stretch", height: 64, display: "flex", alignItems: "center", padding: "0 28px", gap: 10, fontWeight: 700, fontSize: 19, flex: "none" }}>
        <span style={{ width: 22, height: 22, borderRadius: "50%", background: "#E0543A", position: "relative" }}><span style={{ position: "absolute", left: 8, top: -4, width: 7, height: 6, background: "#4E8A3E", borderRadius: "3px 3px 1px 1px" }} /></span>{name}
        <span style={{ marginLeft: "auto", width: 40, height: 40, borderRadius: 12, display: "grid", placeItems: "center", background: P.appSoft }}>
          {icon === "sun"
            ? <svg width={20} height={20} viewBox="0 0 20 20"><circle cx={10} cy={10} r={4} fill="#F2C14E" /><g stroke="#F2C14E" strokeWidth={2} strokeLinecap="round"><path d="M10 1.5v2M10 16.5v2M1.5 10h2M16.5 10h2M4 4l1.4 1.4M14.6 14.6 16 16M4 16l1.4-1.4M14.6 5.4 16 4" /></g></svg>
            : <svg width={20} height={20} viewBox="0 0 20 20"><path d="M15.5 12.5A7 7 0 0 1 7.5 4.5a7 7 0 1 0 8 8z" fill="currentColor" /></svg>}
        </span>
      </div>
      <div style={{ marginTop: box.h * 0.1, fontFamily: FONT.serif, fontSize: bigSize, fontWeight: 300, letterSpacing: "-.02em", fontVariantNumeric: "tabular-nums", lineHeight: 1.1 }}>{time}</div>
      <div style={{ fontSize: 16, marginTop: 4, opacity: 0.6 }}>{sub}</div>
      <div style={{ display: "flex", gap: 14, marginTop: 46 }}>
        <span style={{ padding: "14px 34px", borderRadius: 14, fontWeight: 600, fontSize: 17, background: "#E0543A", color: "#fff" }}>{buttons[0]}</span>
        <span style={{ padding: "14px 34px", borderRadius: 14, fontWeight: 600, fontSize: 17, background: P.appSoft }}>{buttons[1]}</span>
      </div>
    </div>
  );
};
/** 被测应用右上角主题开关的盒子 */
export const timerToggleBox = (box: Box): Box => ({ x: box.x + box.w - 28 - 40, y: box.y + 12, w: 40, h: 40 });

// ───────── 终端
/** 深色终端小窗（圆角 12）：标题栏 + 等宽文字行。lines 可以夹带 <span> 着色 */
export const Terminal: React.FC<{ box: Box; title?: string; lines: React.ReactNode[]; fontSize?: number; opacity?: number; caret?: boolean }> = ({ box, title = "zsh", lines, fontSize = 19, opacity = 1, caret }) => (
  <div style={{ ...abs(box), background: "#1F1D1A", borderRadius: 12, overflow: "hidden", opacity, boxShadow: "0 0 0 1px rgba(0,0,0,.2), 0 30px 80px rgba(60,40,20,.3)" }}>
    <div style={{ height: 34, display: "flex", alignItems: "center", padding: "0 12px", background: "#2A2724", color: "#8A857A", fontSize: 12.5, fontWeight: 500, position: "relative" }}>
      <Lights /><span style={{ position: "absolute", left: "50%", transform: "translateX(-50%)" }}>{title}</span>
    </div>
    <div style={{ fontFamily: FONT.mono, color: "#E8E2D6", fontSize, lineHeight: `${fontSize * 1.58}px`, padding: "18px 22px", whiteSpace: "pre" }}>
      {lines.map((l, i) => <div key={i}>{l}{caret && i === lines.length - 1 ? <span style={{ display: "inline-block", width: fontSize * 0.53, height: fontSize * 1.16, background: "#E8E2D6", verticalAlign: -4 }} /> : null}</div>)}
    </div>
  </div>
);
export const TERM = { ok: "#8BC48A", dim: "#8A857A", accent: "#D97757" };

// ───────── 通用列表（账单、任务、搜索结果、清单……）
export type ListItem = { cells: React.ReactNode[]; lit?: boolean; dim?: boolean; op?: number; badge?: React.ReactNode };
/**
 * 通用列表：每行一个圆角卡片（行高 rowH，默认 52，间距 gap 10），cells 按 cols 的比例分栏，最后一栏右对齐（数字用等宽表格数字）。
 * lit 行陶土色描边 + 浅陶土底；dim 行变淡。行的位置用 listRowBox()，角色站在 listStandPoint()（行上沿、两栏文字之间的空隙上方）。
 */
export const ListRows: React.FC<{ box: Box; items: ListItem[]; cols?: number[]; rowH?: number; gap?: number; fontSize?: number }> = ({ box, items, cols, rowH = 52, gap = 10, fontSize = 17 }) => {
  const P = usePalette();
  const c = cols ?? items[0]?.cells.map(() => 1) ?? [1];
  const tot = c.reduce((a, b) => a + b, 0);
  return <>{items.map((it, i) => (
    <div key={i} style={{ position: "absolute", left: box.x, top: box.y + i * (rowH + gap), width: box.w, height: rowH, display: "flex", alignItems: "center", padding: "0 20px", borderRadius: 10, border: `1px solid ${it.lit ? P.clay : P.line}`, background: it.lit ? P.clayT : P.field, boxShadow: it.lit ? `0 0 0 3px ${P.clayT}` : undefined, fontSize, color: it.lit ? P.clay2 : P.ink, opacity: (it.op ?? 1) * (it.dim ? 0.45 : 1), whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
      {it.cells.map((cell, j) => <div key={j} style={{ flex: c[j] / tot, textAlign: j === it.cells.length - 1 && j > 0 ? "right" : "left", color: j > 0 && j < it.cells.length - 1 ? P.mute : undefined, overflow: "hidden" }}>{cell}</div>)}
      {it.badge ? <span style={{ marginLeft: 12 }}>{it.badge}</span> : null}
    </div>
  ))}</>;
};
export const listRowBox = (box: Box, i: number, rowH = 52, gap = 10): Box => ({ x: box.x, y: box.y + i * (rowH + gap), w: box.w, h: rowH });
/** 角色在第 i 行上的站点：行上沿，横向 fx（默认 0.42；角色身体会盖住上一行的这个位置，fx 要选上一行没有字的地方） */
export const listStandPoint = (box: Box, i: number, fx = 0.42, rowH = 52, gap = 10) => { const b = listRowBox(box, i, rowH, gap); return { x: b.x + b.w * fx, y: b.y }; };

// ───────── 小部件
/** 底部状态栏（高 44）：一排检查圆点 + 文字 + 右侧开关 */
export const ChecksBar: React.FC<{ box: Box; n: number; total?: number; label: string; done?: boolean; right?: React.ReactNode }> = ({ box, n, total = 6, label, done, right }) => {
  const P = usePalette();
  return (
    <div style={{ ...abs({ ...box, h: 44 }), display: "flex", alignItems: "center", gap: 12, padding: "0 16px", borderTop: `1px solid ${P.line}`, background: P.side, fontSize: 13.5, color: P.ink2, whiteSpace: "nowrap" }}>
      <span style={{ display: "flex", gap: 6 }}>{Array.from({ length: total }, (_, i) => <i key={i} style={{ display: "block", width: 16, height: 16, borderRadius: "50%", border: `2px solid ${i < n ? P.addI : P.line2}`, background: i < n ? P.addI : undefined }} />)}</span>
      <span style={done ? { color: P.addI, fontWeight: 600 } : undefined}>{label}</span><span style={{ marginLeft: "auto" }}>{right}</span>
    </div>
  );
};
/** 开关（30×18） */
export const Toggle: React.FC<{ on: boolean; x?: number; y?: number }> = ({ on, x, y }) => {
  const P = usePalette();
  return <span style={{ display: "inline-block", position: x !== undefined ? "absolute" : "relative", left: x, top: y, width: 30, height: 18, borderRadius: 9, background: on ? P.clay : P.line2, verticalAlign: "middle" }}><i style={{ position: "absolute", top: 2, left: on ? 14 : 2, width: 14, height: 14, borderRadius: "50%", background: "#fff" }} /></span>;
};
/** 界面里的通知 / 提示条（深底白字，圆角 10） */
export const Toast: React.FC<{ x: number; y: number; text: React.ReactNode; opacity?: number }> = ({ x, y, text, opacity = 1 }) => (
  <div style={{ position: "absolute", left: x, top: y, background: "#1F1E1C", color: "#fff", borderRadius: 10, padding: "9px 15px", fontSize: 15, fontWeight: 600, boxShadow: "0 8px 20px rgba(0,0,0,.25)", whiteSpace: "nowrap", opacity }}>{text}</div>
);
/** 圆角胶囊（中性 / 计划 / 陶土） */
export const Pill: React.FC<{ children: React.ReactNode; tone?: "plain" | "plan" | "accent" }> = ({ children, tone = "plain" }) => {
  const P = usePalette();
  const c = tone === "plan" ? { background: P.plan, borderColor: P.planB, color: P.planI } : tone === "accent" ? { background: P.clayT, borderColor: P.clay, color: P.clay2 } : { background: P.field, borderColor: P.line2, color: P.ink2 };
  return <span style={{ border: "1px solid", borderRadius: 8, padding: "4px 10px", fontWeight: 500, fontSize: 13.5, whiteSpace: "nowrap", ...c }}>{children}</span>;
};
export { inset };
