// 镜头语法：电视推进/缩回的时间曲线、老虎机滚轮、翻牌拼贴、按钮特写、白闪、即时回放、抽帧。
import React from "react";
import { Freeze, useCurrentFrame, useVideoConfig } from "remotion";
import { P } from "./theme";
import { Box, Layer, useDesign } from "./Shot";
import { Outlined, Line } from "./toon";
import { Podium, useStageLayout } from "./Stage";
import { WhiteGlove } from "./Characters";
import { clamp, ei, eo, lerp, seg, TAU } from "./motion";

/** 舞台段的电视机位：开头从电视里缩回（inDur 秒，缓出），结尾推进电视（outDur 秒，缓入）。返回 TVCam / HomeStage 的 cam */
export const stageCam = (t: number, dur: number, o: { inDur?: number; outDur?: number; fromTV?: boolean; toTV?: boolean } = {}) => {
  const tin = o.inDur ?? 0.33, tout = o.outDur ?? 0.25;
  if (o.fromTV !== false && t < tin) return 1 - eo(t / tin);
  if (o.toTV !== false && t > dur - tout) return ei((t - (dur - tout)) / tout);
  return 0;
};

/** 抽帧：children 里的 useCurrentFrame() 按 fps 档位走（8 / 12 / 24）。只包角色，不包镜头运动和转场 */
export const Stepped: React.FC<{ fps: number; children?: React.ReactNode }> = ({ fps, children }) => {
  const f = useCurrentFrame();
  const { fps: vf } = useVideoConfig();
  const k = vf / fps;
  return <Freeze frame={Math.floor(f / k + 1e-6) * k}>{children}</Freeze>;
};

/** 白闪：level 0..1，最多 60%（100% 白会被看成空白帧） */
export const Flash: React.FC<{ level: number; color?: string }> = ({ level, color = "#fff" }) => {
  const { W, H } = useDesign();
  if (level <= 0) return null;
  return <Layer><rect width={W} height={H} fill={color} opacity={Math.min(0.6, level)} /></Layer>;
};

// ───────── 即时回放 ─────────
export type ReplayOpts = { at: number; len: number; freeze?: number; speed?: number };
/** 回放时钟：at = 失败那一刻（秒），len = 回放占用的时长。先定格 3 帧，再以 0.5 倍速重放失败前的一段，正好回到 at，之后接着走（时间扣掉 len） */
export const replayClock = (t: number, o: ReplayOpts, fps = 30) => {
  const fr = o.freeze ?? 3 / fps, sp = o.speed ?? 0.5, back = (o.len - fr) * sp;
  if (t < o.at) return { time: t, inReplay: false, u: 0 };
  if (t < o.at + fr) return { time: o.at, inReplay: true, u: 0 };
  if (t < o.at + o.len) return { time: o.at - back + (t - o.at - fr) * sp, inReplay: true, u: (t - o.at) / o.len };
  return { time: t - o.len, inReplay: false, u: 1 };
};
/** 即时回放外框：按回放时钟定格/慢放 children，1.4 倍推近、上下黑边，caption 用该媒介自己的字体画（传一个 SVG 节点） */
export const InstantReplay: React.FC<{ opts: ReplayOpts; children?: React.ReactNode; caption?: React.ReactNode; focus?: [number, number] }> = ({ opts, children, caption, focus }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { W, H } = useDesign();
  const t = f / fps, c = replayClock(t, opts, fps);
  const z = c.inReplay ? lerp(1, 1.4, eo(seg(t, opts.at, opts.at + 0.2))) : 1;
  const [fx, fy] = focus ?? [W / 2, H / 2];
  const bar = c.inReplay ? H * 0.11 * eo(seg(t, opts.at, opts.at + 0.1)) : 0;
  return (
    <Box>
      <div style={{ position: "absolute", inset: 0, transformOrigin: `${fx}px ${fy}px`, transform: `scale(${z})` }}>
        <Freeze frame={Math.round(c.time * fps)}>{children}</Freeze>
      </div>
      {c.inReplay && <Layer><rect width={W} height={bar} fill="#000" /><rect y={H - bar} width={W} height={bar} fill="#000" />{caption}</Layer>}
    </Box>
  );
};

// ───────── 老虎机滚轮（加速 / 换轮）─────────
export const SpeedTile: React.FC<{ k: number; x0: number; w: number; label: string; color: string; size?: number }> = ({ k, x0, w, label, color, size }) => {
  const { H } = useDesign();
  const cx = x0 + w / 2, cy = H / 2;
  let d = "";
  for (let i = 0; i < 16; i += 2) { const a0 = (i / 16) * TAU, a1 = ((i + 1) / 16) * TAU; d += `M${cx} ${cy}L${cx + Math.cos(a0) * 1800} ${cy + Math.sin(a0) * 1800}L${cx + Math.cos(a1) * 1800} ${cy + Math.sin(a1) * 1800}Z`; }
  const sz = size ?? (label.length > 2 ? 170 : 230) * Math.min(1, w / 640);
  return (
    <g>
      <clipPath id={`mg-reel${k}`}><rect x={x0} y={0} width={w} height={H} /></clipPath>
      <g clipPath={`url(#mg-reel${k})`}>
        <rect x={x0} y={0} width={w} height={H} fill={color} />
        <path d={d} fill="rgba(255,255,255,.18)" />
        <Outlined text={label} x={cx} y={cy + sz * 0.3} size={sz} lw={22} fill={P.white} shadow={P.ink} sd={[10, 14]} />
      </g>
    </g>
  );
};
/**
 * 老虎机：画面裂成三列，滚过之前几关的画面（带拖影），一拍停一列，停在 labels 上（回弹）。
 * items = 全画布节点（常用 <Freeze frame> 包住前几关的镜头）；stops = 三列各自停下的秒数；t = 镜头内秒数
 */
export const SlotReels: React.FC<{ t: number; items: React.ReactNode[]; stops: [number, number, number]; labels?: [string, string, string]; colors?: [string, string, string] }> = ({ t, items, stops, labels = ["SPEED", "UP", "!"], colors = [P.gold, P.mag, P.cyan] }) => {
  const { W, H } = useDesign();
  const w = W / 3;
  return (
    <Box>
      {[0, 1, 2].map((k) => {
        const x0 = k * w, stop = stops[k];
        if (t >= stop) {
          const b2 = t - stop, bounce = Math.sin(b2 * 30) * 60 * Math.exp(-b2 * 12);
          return <Layer key={k} style={{ transform: `translateY(${bounce}px)` }}><SpeedTile k={k} x0={x0} w={w} label={labels[k]} color={colors[k]} /></Layer>;
        }
        const spin = Math.min(t, stop), v0 = 5200 * (H / 1080);
        const pos = v0 * (spin - (0.5 * spin * spin) / (stop * 1.6)) + k * 400;
        const n = items.length + 1, total = n * H;
        const off = ((pos % total) + total) % total, idx = Math.floor(off / H), fy = -(off - idx * H);
        const cell = (ii: number, yy: number, key: string, alpha = 1) => (
          <div key={key} style={{ position: "absolute", left: 0, top: yy, width: W, height: H, opacity: alpha }}>
            {ii === items.length ? <Layer><SpeedTile k={k + 3 * (key.length)} x0={x0} w={w} label={labels[k]} color={colors[k]} /></Layer> : items[ii]}
          </div>
        );
        return (
          <div key={k} style={{ position: "absolute", left: 0, top: 0, width: W, height: H, clipPath: `inset(0 ${W - x0 - w}px 0 ${x0}px)` }}>
            {cell(idx % n, fy, "a")}{cell((idx + 1) % n, fy + H, "b")}
            {cell(idx % n, fy - 90, "aa", 0.35)}
          </div>
        );
      })}
      <Layer>
        <defs><linearGradient id="mg-reelshade" x1={0} y1={0} x2={0} y2={1}><stop offset={0} stopColor="rgba(20,6,50,.55)" /><stop offset={0.2} stopColor="rgba(20,6,50,0)" /><stop offset={0.8} stopColor="rgba(20,6,50,0)" /><stop offset={1} stopColor="rgba(20,6,50,.55)" /></linearGradient></defs>
        {[0, w, 2 * w, W].map((x) => <rect key={x} x={x - 12} y={0} width={24} height={H} fill={P.ink} />)}
        {[w, 2 * w].map((x) => <path key={x} d={`M${x} 0V${H}`} stroke={P.gold} strokeWidth={8} />)}
        <rect width={W} height={H} fill="url(#mg-reelshade)" />
      </Layer>
    </Box>
  );
};

// ───────── 翻牌拼贴（Boss 关 / 回顾）─────────
/**
 * 前几关的最后一帧排成 cols×rows 的牌，按 tIn 依次翻进来（0.08 秒），再按 tOut 翻面（0.12 秒），背面拼成 back 画面。
 * tiles[k] = 第 k 块牌正面的全画布节点（缩小放进牌里，带金边）；没有就画 label 卡（红底白字）
 */
export const TileFlip: React.FC<{ t: number; cols?: number; rows?: number; tiles: (React.ReactNode | null)[]; tIn: number[]; tOut: number[]; back: React.ReactNode; label?: string }> = ({ t, cols = 4, rows = 2, tiles, tIn, tOut, back, label = "BOSS" }) => {
  const { W, H } = useDesign();
  const tw = W / cols, th = H / rows;
  return (
    <Box style={{ background: P.dark }}>
      {Array.from({ length: cols * rows }, (_, k) => {
        const c = k % cols, r = Math.floor(k / cols), x = c * tw, y = r * th;
        if (t < tIn[k]) return null;
        let sx = eo(seg(t, tIn[k], tIn[k] + 0.08)), face = 0;
        if (t >= tOut[k]) { const u = seg(t, tOut[k], tOut[k] + 0.12); sx = Math.abs(Math.cos(u * Math.PI)); face = u >= 0.5 ? 1 : 0; }
        const node = tiles[k];
        return (
          <div key={k} style={{ position: "absolute", left: x, top: y, width: tw, height: th, overflow: "hidden", transform: `scaleX(${Math.max(0.02, sx)})` }}>
            {face ? (
              <div style={{ position: "absolute", left: -x, top: -y, width: W, height: H }}>{back}</div>
            ) : node ? (
              <div style={{ position: "absolute", left: 10, top: 10, width: tw - 20, height: th - 20, overflow: "hidden", outline: `8px solid ${P.gold}`, outlineOffset: -4 }}>
                <div style={{ width: W, height: H, transform: `scale(${(tw - 20) / W}, ${(th - 20) / H})`, transformOrigin: "0 0" }}>{node}</div>
              </div>
            ) : (
              <Layer><rect x={10} y={10} width={tw - 20} height={th - 20} fill={P.red} /><Outlined text={label} x={tw / 2} y={th / 2 + 40} size={Math.min(120, tw * 0.25)} lw={16} /></Layer>
            )}
          </div>
        );
      })}
    </Box>
  );
};

// ───────── 按钮特写（开局那一拍）─────────
/** 大红按钮极近特写：放射速度线，白手套从上方砸下（hit 秒时按下），60% 白闪 + 横幅字 */
export const ButtonInsert: React.FC<{ t: number; hit?: number; text?: string }> = ({ t, hit = 0.25, text = "SMASH!" }) => {
  const { W, H, portrait } = useDesign();
  const L = useStageLayout();
  const ps = L.podium.s, bx = L.podium.x, by = L.podium.y - 300 * ps, z = (3.2 / ps) * (portrait ? 0.72 : 1);
  const cx = W / 2, cy = H * (portrait ? 0.6 : 0.59);
  const gy = t < hit ? lerp(-300, cy - 310, ei(t / hit)) : cy - 310;
  const lines = Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * TAU; return <path key={i} d={`M${cx + Math.cos(a) * 700} ${H * 0.52 + Math.sin(a) * 700}L${cx + Math.cos(a) * 1500} ${H * 0.52 + Math.sin(a) * 1500}`} />; });
  return (
    <Box style={{ background: P.deep }}>
      <Layer>
        <rect width={W} height={H} fill={P.deep} />
        <g transform={`translate(${cx} ${cy}) scale(${z}) translate(${-bx} ${-by})`}><Podium press={t >= hit ? 1 : 0} /></g>
        <g stroke={P.gold} strokeWidth={8} opacity={0.5}>{lines}</g>
        <rect x={cx - 60} y={-40} width={120} height={gy + 40 - 60} fill={P.mag} stroke={P.ink} strokeWidth={8} />
        <WhiteGlove x={cx} y={gy} a={Math.PI} s={3.4} />
        {t >= hit && <rect width={W} height={H} fill="#fff" opacity={0.6 * Math.max(0, 1 - (t - hit) / 0.2)} />}
        {t >= hit && <Outlined text={text} x={cx} y={H * (portrait ? 0.15 : 0.2)} size={(/[　-鿿]/.test(text) ? 190 : 160) * Math.min(1, W / 1300)} lw={18} fill={P.gold} shadow={P.mag} sd={[8, 12]} />}
      </Layer>
    </Box>
  );
};
