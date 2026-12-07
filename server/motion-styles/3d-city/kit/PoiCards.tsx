// POI 卡片：俯视沙盘用，锚点在世界坐标上投影，卡片自动挑一个不挡住其他锚点、不挤在一起的屏幕位置弹出。
// 卡片的"该弹到哪一帧"由调用者决定（appearFrame），这里只管投影、避让、弹出动效——保持和具体旁白节奏无关。
import React, { useMemo } from "react";
import { PAL, rgba, useAccent, useStage } from "./theme";
import { back, clamp, eo, seg } from "./motion";
import { CameraState, V3, project3D } from "./three/camera";

export type Poi = {
  id: string;
  name: string;
  tag?: string;
  distance?: string;
  rating?: number; // 0~5
  desc?: string;
  /** 卡片相对锚点的偏移（像素），不传就自动挑一个不重叠的位置 */
  offset?: [number, number];
};
export type PoiAnchor = { poi: Poi; point: V3; appearFrame: number };

const CARD_W = 300, CARD_H = 132, MARGIN = 36;
const CANDIDATES: [number, number][] = [
  [-CARD_W - 64, -CARD_H / 2], [64, -CARD_H / 2], [64, -CARD_H - 50], [-CARD_W - 64, -CARD_H - 50],
  [64, 50], [-CARD_W - 64, 50], [-CARD_W / 2, -CARD_H - 76], [-CARD_W / 2, 76],
];
type Rect = { x: number; y: number; w: number; h: number };
const hits = (a: Rect, b: Rect, pad: number) => a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;

const Stars: React.FC<{ rating: number }> = ({ rating }) => (
  <div style={{ display: "flex", gap: 2, alignItems: "center" }}>
    {[0, 1, 2, 3, 4].map((i) => {
      const fill = clamp(rating - i);
      return (
        <svg key={i} width="11" height="11" viewBox="0 0 24 24">
          <defs><linearGradient id={`pc-star-${i}-${Math.round(fill * 100)}`}><stop offset={`${fill * 100}%`} stopColor={PAL.windowWarm} /><stop offset={`${fill * 100}%`} stopColor="rgba(255,255,255,.18)" /></linearGradient></defs>
          <path d="M12 2.5l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.7 5.9 21.1l1.4-6.8L2.2 9.6l6.9-.8z" fill={`url(#pc-star-${i}-${Math.round(fill * 100)})`} />
        </svg>
      );
    })}
  </div>
);

export type PoiCardProps = { poi: Poi; anchor: { x: number; y: number }; offset: [number, number]; frame: number; fps: number; appearFrame: number; W: number; H: number };
/** 单张 POI 卡：锚点脉冲圆点 + 折线引线 + 玻璃卡（标签 + 名字 + 距离 + 评分 + 一句话），spring 式弹出。 */
export const PoiCard: React.FC<PoiCardProps> = ({ poi, anchor, offset, frame, fps, appearFrame, W, H }) => {
  const acc = useAccent();
  const local = frame - appearFrame;
  if (local < 0) return null;
  const t = local / fps;
  const s = back(seg(t, 0, 0.42), 1.5);
  const fade = eo(seg(t, 0, 0.3));
  const line = eo(seg(t, 0.08, 0.6));
  const cx = Math.min(W - MARGIN - CARD_W, Math.max(MARGIN, anchor.x + offset[0]));
  const cy = Math.min(H - 120 - CARD_H, Math.max(MARGIN, anchor.y + offset[1]));
  const tx = Math.max(cx + 14, Math.min(cx + CARD_W - 14, anchor.x));
  const ty = anchor.y < cy ? cy : anchor.y > cy + CARD_H ? cy + CARD_H : anchor.y;
  const ex = anchor.x + (tx - anchor.x) * line, ey = anchor.y + (ty - anchor.y) * line;
  const pulse = 0.5 + 0.5 * Math.sin(t * 4);
  const tiltDir = offset[0] < 0 ? 1 : -1;
  return (
    <>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        <circle cx={anchor.x} cy={anchor.y} r={9 + pulse * 8} fill="none" stroke={rgba(acc, 0.55)} strokeWidth={1.4} opacity={(1 - pulse) * fade} />
        <circle cx={anchor.x} cy={anchor.y} r={5} fill={acc} opacity={fade} style={{ filter: `drop-shadow(0 0 6px ${acc})` }} />
        <line x1={anchor.x} y1={anchor.y} x2={ex} y2={ey} stroke={rgba(acc, 0.8)} strokeWidth={1.5} opacity={fade} />
      </svg>
      <div style={{ position: "absolute", left: cx, top: cy, width: CARD_W, perspective: 800, opacity: fade }}>
        <div style={{
          transform: `scale(${0.75 + 0.25 * s}) rotateY(${(1 - s) * 8 * tiltDir}deg) translateY(${(1 - s) * 18}px)`,
          transformOrigin: offset[0] < 0 ? "100% 60%" : "0% 60%",
          background: PAL.glass, backdropFilter: "blur(14px)", border: `1px solid ${PAL.glassBorder}`, borderRadius: 14,
          boxShadow: "0 16px 44px rgba(0,0,0,.5)", padding: 14, fontFamily: '"Noto Sans CJK SC", sans-serif', color: PAL.text,
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            {poi.tag ? <span style={{ fontSize: 10.5, fontWeight: 600, letterSpacing: 0.5, textTransform: "uppercase", color: PAL.route, background: rgba(PAL.route, 0.14), padding: "2px 7px", borderRadius: 999 }}>{poi.tag}</span> : <span />}
            {poi.distance ? <span style={{ fontSize: 11.5, fontWeight: 600, color: PAL.dim }}>{poi.distance}</span> : null}
          </div>
          <div style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{poi.name}</div>
          {poi.rating != null ? (
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 5 }}>
              <Stars rating={poi.rating} />
              <span style={{ fontSize: 11.5, fontWeight: 700, color: PAL.windowWarm }}>{poi.rating.toFixed(1)}</span>
            </div>
          ) : null}
          {poi.desc ? <div style={{ fontSize: 11, lineHeight: 1.4, color: PAL.dim, marginTop: 6, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{poi.desc}</div> : null}
        </div>
      </div>
    </>
  );
};

export type PoiCardsProps = {
  anchors: PoiAnchor[];
  /** 当前帧的相机（画锚点、连线用） */
  camera: CameraState;
  /** 给定帧算相机（选不重叠偏移时要重新投影早前已出现的卡，默认用同一个 camera，相机不动的镜头可以不传） */
  cameraAt?: (frame: number) => CameraState;
  frame: number;
  fps: number;
};
/** POI 卡片层：按世界坐标锚点投影到屏幕，自动挑一个不挡住别的锚点、不和已有卡重叠的偏移。放在 DOM 层最上。 */
export const PoiCards: React.FC<PoiCardsProps> = ({ anchors, camera, cameraAt, frame, fps }) => {
  const { W, H } = useStage();
  const camFn = cameraAt ?? (() => camera);
  const offsets = useMemo(() => {
    const chosen: [number, number][] = [];
    anchors.forEach((a, i) => {
      const evalFrame = a.appearFrame + Math.round(fps * 0.5);
      const cm = camFn(evalFrame);
      const screenAt = (p: V3) => { const r = project3D(p, cm, W, H); return { x: r.x, y: r.y }; };
      const projAll = anchors.map((b) => screenAt(b.point));
      const placed: Rect[] = chosen.map((o, j) => ({ x: projAll[j].x + o[0], y: projAll[j].y + o[1], w: CARD_W, h: CARD_H }));
      const anchor = projAll[i];
      const options: [number, number][] = [...(a.poi.offset ? [a.poi.offset] : []), ...CANDIDATES];
      let pick = options[0];
      for (const off of options) {
        const r: Rect = { x: anchor.x + off[0], y: anchor.y + off[1], w: CARD_W, h: CARD_H };
        const onScreen = r.x > MARGIN && r.y > MARGIN && r.x + r.w < W - MARGIN && r.y + r.h < H - 110;
        const overlaps = placed.some((q) => hits(r, q, 20));
        const coversAnchor = projAll.some((o, j) => j !== i && o.x > r.x - 26 && o.x < r.x + r.w + 26 && o.y > r.y - 26 && o.y < r.y + r.h + 26);
        if (onScreen && !overlaps && !coversAnchor) { pick = off; break; }
      }
      chosen.push(pick);
    });
    return chosen;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchors, W, H, fps]);

  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {anchors.map((a, i) => {
        const p = project3D(a.point, camera, W, H);
        if (!p.visible && frame < a.appearFrame) return null;
        return <PoiCard key={a.poi.id} poi={a.poi} anchor={{ x: p.x, y: p.y }} offset={offsets[i]} frame={frame} fps={fps} appearFrame={a.appearFrame} W={W} H={H} />;
      })}
    </div>
  );
};
