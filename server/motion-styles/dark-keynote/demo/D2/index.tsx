// 示范 D2（讲解 · 问题到解决）：插入镜头里标签页越分越细、数字一路涨 → 画面收进一个点 → 光标蓄力按下，
// 一圈波纹扫过，所有文件、照片、通知沿各自同向的弧线飞进自己那几行格子（带流向色光尾）。
import React from "react";
import {
  KeynoteShot, StageBg, Grid, Vignette, Panel, AppIcon, Caret, Trail, ThingView, Thing, Tile, Skeleton,
  useShotTime, useStage, snapGrid, assignInOrder, flyPose, flyTrail, flyDur, caretPose, crtOff,
  FLOW, PAL, seg, eo, ei, ss, lerp, hash, monoStyle,
} from "../../kit/dark-keynote";

const PRESS = 3.5;

export default function D2() {
  const T = useShotTime();
  const { W, H, u } = useStage();
  const t = T.t;

  // —— 网格世界（吸附前的混乱 + 吸附后的格子）——
  const TILE = 60 * u, GAP = 14 * u;
  const surf = { x: W * 0.165, y: H * 0.16, w: W * 0.9, h: H * 0.9 };
  const caret = { x: W * 0.24, y: H * 0.28 };
  const world = React.useMemo(() => {
    const groups: { kind: Thing["kind"]; rows: number; y0: number }[] = [
      { kind: "file", rows: 5, y0: H * 0.28 },
      { kind: "photo", rows: 3, y0: H * 0.71 },
      { kind: "notif", rows: 1, y0: H * 0.71 + 3 * (TILE + GAP) },
    ];
    const cols = 17, x0 = W * 0.275 - TILE / 2;
    const items: { th: Thing; from: { x: number; y: number; rot: number; s: number }; to: { x: number; y: number }; g: number; empty: boolean }[] = [];
    groups.forEach((g, gi) => {
      const slots = snapGrid(cols, g.rows, TILE, GAP, x0, g.y0 - TILE / 2);
      const n = slots.length;
      const from = Array.from({ length: n }, (_, i) => ({ x: W * (0.2 + hash(i * 3.3 + gi * 50) * 0.75), y: H * (0.18 + hash(i * 7.1 + gi * 90) * 0.75), rot: (hash(i * 1.9 + gi) - 0.5) * 0.7, s: 0.85 }));
      const asg = assignInOrder(from, slots);
      from.forEach((f, i) => items.push({ th: { kind: g.kind, seed: gi * 300 + i + 3 }, from: f, to: slots[asg[i]], g: gi, empty: g.kind === "file" && hash(i * 4.7) < 0.09 }));
    });
    return items;
  }, [W, H, TILE, GAP]);

  const ringR = Math.max(0, t - PRESS) * 2600 * u; // 波纹 2600 px/s
  const cp = caretPose(t, { blinkFrom: 4.4, solid: [[0, 2.9]], press: PRESS });

  // 网格世界整体：按下后轻推 ×1.06 → ×1.12
  const push = 1.06 + 0.06 * eo(seg(t, PRESS, 6));
  const worldLayer = (
    <div style={{ position: "absolute", inset: 0, transform: `scale(${push})`, transformOrigin: `${caret.x}px ${caret.y}px` }}>
      <Panel x={surf.x} y={surf.y} w={surf.w} h={surf.h} r={26 * u} fill="#11141B" />
      {world.map((it, i) => {
        const d = Math.hypot(it.from.x - caret.x, it.from.y - caret.y);
        const t0 = PRESS + d / (2600 * u);
        const p = seg(t, t0, t0 + flyDur(d / u));
        const bend = [-0.16, 0.16, 0.22][it.g]; // 同一类往同一边弯，路径不交叉
        const q = flyPose(it.from, { ...it.to, rot: 0, s: 1 }, p, { bend });
        const lit = ss(seg(ringR, Math.hypot(it.to.x - caret.x, it.to.y - caret.y) - 40 * u, Math.hypot(it.to.x - caret.x, it.to.y - caret.y) + 200 * u));
        return (
          <React.Fragment key={i}>
            {t >= PRESS ? <Tile x={it.to.x} y={it.to.y} s={TILE} lit={lit * (1 - ss(seg(t, t0 + 0.5, t0 + 1.2)))} alpha={0.6 * lit} /> : null}
            {p > 0 && p < 1 ? <Trail pts={flyTrail(it.from, it.to, p, { bend })} color={FLOW[it.g]} width={4 * u} alpha={0.8} /> : null}
            {it.empty && p >= 1 ? (
              <Tile x={it.to.x} y={it.to.y} s={TILE}><Skeleton s={TILE} /></Tile>
            ) : (
              <ThingView thing={it.th} x={q.x} y={q.y} rot={q.rot} s={q.s * u} morph={q.morph} tile={TILE / u} />
            )}
          </React.Fragment>
        );
      })}
      <Caret x={caret.x} y={caret.y} h={44 * u} sx={cp.sx} sy={cp.sy} on={cp.on} />
    </div>
  );

  // —— 插入镜头：标签页越分越细，大数字跟着涨（0 ~ 2.6 秒），然后收进光标那一点 ——
  const lt = t;
  const tabs = Math.floor(lerp(60, 150, eo(seg(lt, 0.1, 2.6)) * 0.72 + seg(lt, 0.1, 2.6) * 0.28));
  const collapse = seg(t, 2.6, 2.6 + 0.3);
  const ins = (
    <div style={{ position: "absolute", inset: 0, transform: `scale(${1 + lt * 0.04})`, transformOrigin: "50% 50%" }}>
      <StageBg lift={1.2} cool={0.6} />
      <Grid scale={1.4} alpha={0.8} />
      <Panel x={90 * u} y={250 * u} w={W - 180 * u} h={600 * u} r={32 * u} fill={PAL.surf}>
        {Array.from({ length: tabs }, (_, i) => {
          const tw = (W - 240 * u) / tabs;
          return (
            <div key={i} style={{ position: "absolute", left: 30 * u + i * tw, top: 40 * u, width: Math.max(1, tw - 3 * u), height: 110 * u, borderRadius: Math.min(12 * u, tw / 3), background: i === tabs - 1 ? PAL.surf3 : "rgba(255,255,255,0.08)" }}>
              {tw > 20 * u ? <AppIcon x={4} y={40 * u} s={Math.min(30 * u, tw - 8)} k={i} /> : null}
            </div>
          );
        })}
        <div style={{ position: "absolute", left: 60 * u, top: 190 * u, width: W - 300 * u, height: 70 * u, borderRadius: 35 * u, background: "rgba(255,255,255,0.06)" }} />
        <div style={{ position: "absolute", left: 80 * u, top: 360 * u, display: "flex", alignItems: "baseline", gap: 30 * u, whiteSpace: "nowrap" }}>
          <span style={{ fontSize: 150 * u, fontWeight: 600, letterSpacing: -0.045 * 150 * u, color: PAL.text, fontVariantNumeric: "tabular-nums" }}>{tabs}</span>
          <span style={{ fontSize: 60 * u, fontWeight: 500, color: PAL.dim }}>个标签页开着</span>
        </div>
      </Panel>
      <div style={{ position: "absolute", left: 120 * u, top: 200 * u, ...monoStyle(16 * u, 600, 0.3), color: PAL.mute }}>浏览器 · 第 3 周</div>
      <Vignette a={0.5} />
    </div>
  );
  const crt = crtOff(collapse);

  return (
    <KeynoteShot>
      <StageBg lift={0.9} cool={0.8} />
      <Grid alpha={0.9} />
      {t >= 2.6 ? worldLayer : null}
      {collapse < 1 ? (
        <div style={{ position: "absolute", inset: 0, transformOrigin: `${caret.x}px ${caret.y}px`, transform: `translate(${lerp(0, 0, collapse)}px,0) ${crt.transform}`, filter: crt.filter, opacity: crt.opacity }}>{ins}</div>
      ) : null}
      <Vignette a={0.55} />
    </KeynoteShot>
  );
}
