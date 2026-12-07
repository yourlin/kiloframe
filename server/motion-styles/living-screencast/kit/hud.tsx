// 信息层（HUD，屏幕坐标，不跟镜头）：只有章节胶囊、按键 HUD、毛玻璃字幕胶囊、▶▶ N× 快进标签四种，
// 外加两种"镜头语言"：聚光暗角、章节像素擦除转场。画面上不叠别的东西。
import React from "react";
import { Cam, toScreen } from "./camera";
import { Mascot } from "./Mascot";
import { EASE, clamp, envelope, hash, seg } from "./motion";
import { useStage } from "./Stage";
import { Box, FONT, Pt, WIPE } from "./theme";

const glass = (dark: boolean): React.CSSProperties => dark
  ? { color: "#EEEAE2", background: "rgba(30,29,27,.85)", boxShadow: "0 0 0 1px rgba(255,255,255,.08), 0 8px 28px rgba(0,0,0,.4)" }
  : { color: "#1F1E1C", background: "rgba(250,249,245,.9)", boxShadow: "0 0 0 1px rgba(0,0,0,.06), 0 8px 28px rgba(60,40,20,.12)" };

/** 章节胶囊（左上）：陶土色编号块 + 衬线章节名。op 用 envelope(t, 章节起点+0.6, 章节终点) */
export const ChapterPill: React.FC<{ no: string; name: string; op?: number }> = ({ no, name, op = 1 }) => {
  const { dark, W } = useStage();
  if (op <= 0) return null;
  const m = W < 1300 ? 40 : 56;
  return (
    <div style={{ position: "absolute", left: m, top: 48, display: "flex", alignItems: "center", gap: 14, fontFamily: FONT.serif, fontSize: 30, fontWeight: 450, padding: "10px 20px 10px 12px", borderRadius: 14, whiteSpace: "nowrap", opacity: op, backdropFilter: "blur(14px)", ...glass(dark) }}>
      <b style={{ fontFamily: FONT.ui, fontSize: 14, fontWeight: 700, color: "#fff", background: "#D97757", borderRadius: 7, padding: "5px 9px", letterSpacing: ".04em" }}>{no}</b>{name}
    </div>
  );
};

/**
 * 按键 HUD（左下，KeyCastr 式）：一排键帽 + 说明。t0 出现（0.3 秒回弹上浮 20），1.25 秒后 0.25 秒淡出；
 * press 里的时刻键帽按下 0.18 秒（下沉 2、变陶土色）。
 */
export const KeyCast: React.FC<{ t: number; t0: number; keys: string[]; label: string; press?: number[]; hold?: number }> = ({ t, t0, keys, label, press = [], hold = 1.5 }) => {
  const { W, H } = useStage();
  if (t < t0 || t >= t0 + hold) return null;
  const op = envelope(t, t0, t0 + hold, 0.15, 0.25), y = (1 - EASE.back(seg(t, t0, t0 + 0.3))) * 20;
  const dn = press.some((p) => t >= p && t < p + 0.18);
  const m = W < 1300 ? 40 : 56;
  return (
    <div style={{ position: "absolute", left: m, top: H - m - 58, display: "flex", alignItems: "center", gap: 8, fontSize: 17, fontWeight: 600, color: "#fff", background: "rgba(31,30,28,.88)", padding: "10px 14px", borderRadius: 14, opacity: op, transform: `translateY(${y}px)`, whiteSpace: "nowrap" }}>
      {keys.map((k, i) => <i key={i} style={{ fontStyle: "normal", minWidth: 38, height: 38, padding: "0 9px", borderRadius: 8, display: "grid", placeItems: "center", fontSize: 18, background: dn ? "#D97757" : "#3A3834", boxShadow: dn ? "inset 0 -1px 0 rgba(0,0,0,.4)" : "inset 0 -3px 0 rgba(0,0,0,.4)", transform: dn ? "translateY(2px)" : undefined }}>{k}</i>)}
      <span style={{ marginLeft: 6, color: "#D8D2C6", fontWeight: 500 }}>{label}</span>
    </div>
  );
};

/** 快进标签（右上，陶土底等宽字）："▶▶ 4×"，每 0.25 秒在 ▶▶ / ▷▷ 之间闪 */
export const TimelapseTag: React.FC<{ t: number; rate?: string; op?: number }> = ({ t, rate = "4×", op = 1 }) => {
  const { W } = useStage();
  if (op <= 0) return null;
  const m = W < 1300 ? 40 : 56;
  return <div style={{ position: "absolute", right: m, top: 48, fontFamily: FONT.mono, fontSize: 22, fontWeight: 700, color: "#fff", background: "#D97757", padding: "8px 14px", borderRadius: 10, letterSpacing: ".02em", opacity: op }}>{Math.floor(t * 4) % 2 ? "▶▶" : "▷▷"} {rate}</div>;
};

/** 聚光暗角：在一个世界坐标的盒子周围压暗（椭圆，中间 60% 透明、边缘 55% 暖黑）。配合推近使用 */
export const Spotlight: React.FC<{ box: Box; op: number; strength?: number }> = ({ box, op, strength = 0.55 }) => {
  const { cam, W, H } = useStage();
  if (op <= 0) return null;
  const c = toScreen({ x: box.x + box.w / 2, y: box.y + box.h / 2 }, cam, W, H), r = Math.max(box.w, box.h) * cam.z * 0.75 + 40;
  return <div style={{ position: "absolute", inset: 0, opacity: op, background: `radial-gradient(ellipse ${r * 1.6}px ${r}px at ${c.x}px ${c.y}px, transparent 60%, rgba(25,22,18,${strength}) 100%)` }} />;
};

/**
 * 章节像素擦除转场（0.85 秒，p 0→1）：60 单位的方块从左下扫到右上盖满，中间显示编号和章节名，
 * 一只奶油色小角色从左跑到右，然后同方向揭开。在 p≈0.45～0.55 全屏盖住时换机位（camTrack 里 d=0.1 的一步）。
 */
export const PixelWipe: React.FC<{ p: number; no: string; name: string; t: number }> = ({ p, no, name, t }) => {
  const { W, H } = useStage();
  if (p <= 0 || p >= 1) return null;
  const S = 60, cols = Math.ceil(W / S), rows = Math.ceil(H / S);
  const blocks: React.ReactNode[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const d = (c / cols) * 0.55 + ((rows - r) / rows) * 0.2 + hash(c * 13.1 + r * 7.7) * 0.12;
    const a = clamp((p / 0.42 - d) / 0.18), b = clamp(((p - 0.55) / 0.42 - d) / 0.18), k = a * (1 - b);
    if (k <= 0) continue;
    const sz = S * k;
    blocks.push(<b key={`${c}-${r}`} style={{ position: "absolute", display: "block", left: c * S + (S - sz) / 2, top: r * S + (S - sz) / 2, width: sz + 0.5, height: sz + 0.5, background: WIPE.blocks[Math.floor(hash(c * 3.7 + r * 11.3) * 3)] }} />);
  }
  const lo = clamp(Math.min((p - 0.3) / 0.12, (0.82 - p) / 0.1));
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      {blocks}
      {lo > 0 ? (
        <>
          <div style={{ position: "absolute", left: 0, right: 0, top: H / 2, transform: `translateY(calc(-50% + ${(1 - lo) * 16}px))`, textAlign: "center", color: WIPE.label, whiteSpace: "nowrap", opacity: lo }}>
            <div style={{ fontFamily: FONT.mono, fontSize: 30, fontWeight: 700, letterSpacing: ".2em", opacity: 0.8, marginBottom: 14 }}>{no}</div>
            <div style={{ fontFamily: FONT.serif, fontSize: W < 1300 ? 84 : 112, fontWeight: 400, letterSpacing: "-.02em", lineHeight: 1.1 }}>{name}</div>
          </div>
          <Mascot x={(300 / 1920) * W + p * (1320 / 1920) * W} y={H / 2 + 250} px={6} legs={Math.floor(t * 12) % 2 ? "walkA" : "walkB"} op={lo} color={WIPE.runner} shade={WIPE.runnerShade} shadow={0} />
        </>
      ) : null}
    </div>
  );
};

/** 截图闪白（0.3 秒，最亮 0.5） */
export const Flash: React.FC<{ t: number; at: number }> = ({ t, at }) => (t > at && t < at + 0.3 ? <div style={{ position: "absolute", inset: 0, background: "#fff", opacity: 0.5 * (1 - seg(t, at, at + 0.3)) }} /> : null);

/** 开场 / 收尾的象牙色淡入淡出（片头 0.5 秒 eo 淡开） */
export const Fade: React.FC<{ op: number; color?: string }> = ({ op, color = "#FAF9F5" }) => (op > 0 ? <div style={{ position: "absolute", inset: 0, background: color, opacity: op }} /> : null);

/** 把世界坐标的点换成屏幕坐标（HUD 跟元素对位时用） */
export const useScreenPoint = (p: Pt) => { const { cam, W, H } = useStage(); return toScreen(p, cam, W, H); };
export type { Cam };
