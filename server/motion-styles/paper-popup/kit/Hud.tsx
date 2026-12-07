// 2D 层（叠在 PopupStage 上面）：旁白字幕、角色气泡、章节吊牌、动作评价字、“！”、标题卡。尺寸按画面高度缩放（基准 1080）。
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { back, clamp, eo, lerp, mulberry, seg, ss, TAU } from './motion';
import { FONT, PP } from './theme';
import { SAFE, safeCenterX } from '../../slate/captions';

const useT = () => { const f = useCurrentFrame(); const { fps, width, height } = useVideoConfig(); return { t: f / fps, w: width, h: height, s: height / 1080, portrait: height > width }; };

/** 描边字：先描边后填色（SVG paint-order） */
const Outlined: React.FC<{ x: number; y: number; size: number; weight?: number; fill: string; stroke: string; sw: number; italic?: boolean; anchor?: 'middle' | 'start'; children: string; shadow?: boolean }> = ({ x, y, size, weight = 700, fill, stroke, sw, italic, anchor = 'middle', children, shadow }) => (
  <text x={x} y={y} textAnchor={anchor} dominantBaseline="middle" fontFamily={FONT} fontSize={size} fontWeight={weight} fontStyle={italic ? 'italic' : 'normal'}
    fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" paintOrder="stroke" style={shadow ? { filter: 'drop-shadow(0 0 8px rgba(0,0,0,.35))' } : undefined}>
    {children}
  </text>
);

export type Caption = { text: string; from: number; to: number; sub?: string };
/**
 * 旁白字幕：底部居中，奶白字 + 深棕粗描边 + 软阴影；sub 是第二语言（小一号，在下面）。
 * 字幕框常驻、只换字（不做逐句进出场）。from/to 是镜头内秒数（captionsOf() 的结果可以直接给）。
 */
export const PaperCaptions: React.FC<{ captions: Caption[] }> = ({ captions }) => {
  const { t, w, h, s, portrait } = useT();
  const cur = captions.find((c) => t >= c.from && t < c.to);
  const size = (portrait ? 46 : 44) * s;
  // Inside a short-video app's safe zone when one is set: narrower lines, centred in it, lifted above the bottom UI
  const maxW = Math.min(w * (portrait ? 0.84 : 0.8), SAFE.left + SAFE.right ? w - SAFE.left - SAFE.right - 24 * s : Infinity);
  const lines = cur ? wrap(cur.text, Math.floor(maxW / size)) : [];
  const yBase0 = h - (portrait ? 0.15 : 0.075) * h;
  const yBase = SAFE.bottom ? Math.min(yBase0, h - SAFE.bottom - 24 * s - (cur?.sub ? size * 0.36 : size * 0.5)) : yBase0;
  const cx = safeCenterX(w);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <svg width={w} height={h} style={{ position: 'absolute', left: 0, top: 0 }}>
        {lines.map((l, i) => (
          <Outlined key={i} x={cx} y={yBase - (lines.length - 1 - i) * size * 1.25 - (cur?.sub ? size * 0.95 : 0)} size={size} fill={PP.cream} stroke="rgba(28,18,12,.82)" sw={9 * s} shadow>{l}</Outlined>
        ))}
        {cur?.sub ? <Outlined x={cx} y={yBase} size={size * 0.72} weight={500} fill={PP.cream} stroke="rgba(28,18,12,.78)" sw={7 * s} shadow>{cur.sub}</Outlined> : null}
      </svg>
    </AbsoluteFill>
  );
};
/** 按字数折行（中文按字，英文按空格） */
function wrap(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const out: string[] = []; let cur = '';
  const parts = /\s/.test(text) && !/[一-鿿]/.test(text) ? text.split(/(\s+)/) : Array.from(text);
  for (const p of parts) { if ((cur + p).length > maxChars && cur.trim()) { out.push(cur.trim()); cur = p.trimStart(); } else cur += p; }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export type SpeechBubbleProps = {
  /** 说话人头顶的屏幕坐标（像素），用 projectStage(camera, w, h, [x, y + 身高, z]) 算 */
  at: [number, number];
  t0: number;
  t1: number;
  text: string;
  /** 第二行小字（第二语言或补充），打完字后淡入 */
  sub?: string;
  /** 每秒打几个字，默认 30（中文建议 14） */
  cps?: number;
};
/** 角色气泡：白卡墨线圆角，尾巴指向说话人；0.22 秒带过冲弹出，逐字打出，打完右下角红三角上下晃 */
export const SpeechBubble: React.FC<SpeechBubbleProps> = ({ at, t0, t1, text, sub, cps = 30 }) => {
  const { t, w, s } = useT();
  if (t < t0 - 0.05 || t > t1 + 0.25) return null;
  const kin = back(seg(t, t0, t0 + 0.22), 2.2), kout = 1 - ss(seg(t, t1, t1 + 0.2)), k = kin * kout;
  if (k <= 0) return null;
  const chars = Array.from(text), n = Math.floor(clamp((t - t0 - 0.12) * cps, 0, chars.length));
  const fs = 46 * s, cjk = /[一-鿿]/.test(text);
  const tw = Math.max(chars.length * fs * (cjk ? 1.0 : 0.55), 260 * s), bw = tw + 90 * s, bh = (sub ? 150 : 112) * s;
  const bx = clamp(at[0] - bw * 0.35, 40 * s, w - 40 * s - bw), by = Math.max(30 * s, at[1] - bh - 70 * s);
  const tx = clamp(at[0], bx + 50 * s, bx + bw - 50 * s), tipX = lerp(tx, at[0], 0.7), tipY = Math.min(at[1] - 16 * s, by + bh + 58 * s);
  const doneT = t0 + 0.12 + chars.length / cps, za = seg(t, doneT, doneT + 0.28);
  const yy = by + bh - 34 * s + Math.sin(t * 9) * 5 * s;
  const r = 44 * s;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <svg width="100%" height="100%" style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        <g transform={`translate(${tx} ${by + bh}) scale(${k}) translate(${-tx} ${-(by + bh)})`} opacity={clamp(kout * 1.5)}>
          <rect x={bx + 8 * s} y={by + 12 * s} width={bw} height={bh} rx={r} fill="rgba(40,25,15,.22)" />
          <path d={`M${tx - 26 * s},${by + bh - 2} L${tipX},${tipY} L${tx + 20 * s},${by + bh - 2} Z`} fill="#fffdf8" stroke={PP.ink} strokeWidth={6 * s} strokeLinejoin="round" />
          <rect x={bx} y={by} width={bw} height={bh} rx={r} fill="#fffdf8" stroke={PP.ink} strokeWidth={6 * s} />
          <rect x={tx - 22 * s} y={by + bh - 8 * s} width={40 * s} height={10 * s} fill="#fffdf8" />
          <text x={bx + 45 * s} y={by + (sub ? 68 : 70) * s} fontFamily={FONT} fontSize={fs} fontWeight={700} fill="#241814">{chars.slice(0, n).join('')}</text>
          {sub ? <text x={bx + 47 * s} y={by + 118 * s} fontFamily={FONT} fontSize={32 * s} fontWeight={500} fill="#7a5e4c" opacity={za}>{sub}</text> : null}
          {za > 0.5 ? <path d={`M${bx + bw - 52 * s},${yy} L${bx + bw - 30 * s},${yy} L${bx + bw - 41 * s},${yy + 13 * s} Z`} fill={PP.red} /> : null}
        </g>
      </svg>
    </AbsoluteFill>
  );
};

export type ChapterSignProps = { t0: number; t1: number; ribbon: string; title: string; sub?: string; y?: number };
/** 章节吊牌：两根绳吊着的纸板牌，红缎带写“第 N 章”，金黄大字 + 粗墨描边；0.7 秒带回弹落下、轻轻摆，t1 起 0.5 秒收上去 */
export const ChapterSign: React.FC<ChapterSignProps> = ({ t0, t1, ribbon, title, sub, y }) => {
  const { t, w, h, s, portrait } = useT();
  if (t < t0 || t > t1 + 0.6) return null;
  const kin = seg(t, t0, t0 + 0.7), kout = seg(t, t1, t1 + 0.5);
  const drop = (1 - back(kin, 1.4)) * -320 * s - ss(kout) * 420 * s;
  const sw = Math.sin((t - t0) * 3.2) * 0.03 * (1 - kin * 0.6) * (1 - kout);
  const fs = 84 * s, bw = Math.max(640 * s, Array.from(title).length * fs * 1.02 + 160 * s), cy = (y ?? (portrait ? 0.2 : 0.14)) * h;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <svg width={w} height={h} style={{ position: 'absolute', left: 0, top: 0 }}>
        <g transform={`translate(${w / 2} ${cy + drop}) rotate(${(sw * 180) / Math.PI})`}>
          <path d={`M${-bw * 0.36},${-40 * s} V${-400 * s} M${bw * 0.36},${-40 * s} V${-400 * s}`} stroke="#6b5a4a" strokeWidth={3 * s} />
          <rect x={-bw / 2 + 10 * s} y={-26 * s} width={bw} height={190 * s} rx={20 * s} fill="rgba(40,25,15,.25)" />
          <rect x={-bw / 2 - 10 * s} y={-52 * s} width={bw + 20 * s} height={214 * s} rx={26 * s} fill={PP.cream} />
          <rect x={-bw / 2} y={-40 * s} width={bw} height={190 * s} rx={20 * s} fill="#f4e6c8" stroke={PP.ink} strokeWidth={6 * s} />
          <path d={`M${-170 * s},${-70 * s} L${170 * s},${-70 * s} L${150 * s},${-32 * s} L${170 * s},${6 * s} L${-170 * s},${6 * s} L${-150 * s},${-32 * s} Z`} fill={PP.ribbon} stroke={PP.ink} strokeWidth={6 * s} strokeLinejoin="round" />
          <text x={0} y={-30 * s} textAnchor="middle" dominantBaseline="middle" fontFamily={FONT} fontWeight={900} fontSize={36 * s} fill="#fff4d6">{ribbon}</text>
          <Outlined x={0} y={58 * s} size={fs} weight={900} fill={PP.banner} stroke={PP.ink} sw={12 * s}>{title}</Outlined>
          {sub ? <text x={0} y={124 * s} textAnchor="middle" dominantBaseline="middle" fontFamily={FONT} fontWeight={500} fontSize={32 * s} fill="#6b4a36">{sub}</text> : null}
        </g>
      </svg>
    </AbsoluteFill>
  );
};

/** 动作评价字（像游戏评分）：斜体大字、渐变填充、白 + 墨双描边、10 条星芒；0.18 秒弹出，1.2 秒内上飘淡出。少用 */
export const ActionWord: React.FC<{ t0: number; text: string; at: [number, number]; colors?: [string, string] }> = ({ t0, text, at, colors = ['#fff27a', '#ff9a1f'] }) => {
  const { t, w, h, s } = useT();
  if (t < t0 || t > t0 + 1.2) return null;
  const k = back(seg(t, t0, t0 + 0.18), 2.5), fo = 1 - seg(t, t0 + 0.85, t0 + 1.2);
  const R = mulberry(Math.round(t0 * 10)), id = `aw${Math.round(t0 * 100)}`;
  const rays = Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * TAU + R() * 0.3, r0 = 90, r1 = 150 + R() * 60 * eo(seg(t, t0, t0 + 0.4)); return { a, r0, r1, c: i % 2 ? '#ffe35a' : '#ffffff' }; });
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <svg width={w} height={h} style={{ position: 'absolute', left: 0, top: 0 }}>
        <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={colors[0]} /><stop offset="1" stopColor={colors[1]} /></linearGradient></defs>
        <g transform={`translate(${at[0]} ${at[1] - 40 * s - seg(t, t0, t0 + 1.2) * 50 * s}) rotate(-7) scale(${k * s})`} opacity={fo}>
          {rays.map((r, i) => <line key={i} x1={Math.cos(r.a) * r.r0} y1={Math.sin(r.a) * r.r0 * 0.6} x2={Math.cos(r.a) * r.r1} y2={Math.sin(r.a) * r.r1 * 0.6} stroke={r.c} strokeWidth={8} strokeLinecap="round" />)}
          <Outlined x={0} y={0} size={120} weight={900} italic fill="none" stroke={PP.cream} sw={30}>{text}</Outlined>
          <Outlined x={0} y={0} size={120} weight={900} italic fill={`url(#${id})`} stroke={PP.ink} sw={12}>{text}</Outlined>
        </g>
      </svg>
    </AbsoluteFill>
  );
};

/** 吃惊的红色“！”：0.15 秒弹出，1.1 秒消失 */
export const Bang: React.FC<{ t0: number; at: [number, number] }> = ({ t0, at }) => {
  const { t, w, h, s } = useT();
  if (t < t0 || t > t0 + 1.1) return null;
  const k = back(seg(t, t0, t0 + 0.15), 3), fo = 1 - seg(t, t0 + 0.9, t0 + 1.1);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <svg width={w} height={h} style={{ position: 'absolute', left: 0, top: 0 }}>
        <g transform={`translate(${at[0] + 10 * s} ${at[1] - 70 * s}) scale(${k * s})`} opacity={fo}>
          <Outlined x={0} y={0} size={130} weight={900} fill="none" stroke={PP.cream} sw={26}>!</Outlined>
          <Outlined x={0} y={0} size={130} weight={900} fill="#ff4b3a" stroke={PP.ink} sw={10}>!</Outlined>
        </g>
      </svg>
    </AbsoluteFill>
  );
};

/** 标题卡（片头 / 片尾，叠在真实书桌镜头上）：金黄大标题 + 奶白副标题 + 稍后弹出的斜体小字 */
export const TitleCard: React.FC<{ t0: number; title: string; sub?: string; tag?: string; y?: number; fadeOutAt?: number }> = ({ t0, title, sub, tag, y = 0.16, fadeOutAt = 1e9 }) => {
  const { t, w, h, s } = useT();
  if (t < t0) return null;
  const k = seg(t, t0, t0 + 0.8), k2 = back(seg(t, t0 + 1.6, t0 + 2.0), 2.4), fo = 1 - seg(t, fadeOutAt, fadeOutAt + 0.6);
  const fs = Math.min(96 * s, (w * 0.86) / Math.max(1, Array.from(title).length));
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', opacity: fo }}>
      <svg width={w} height={h} style={{ position: 'absolute', left: 0, top: 0 }}>
        <g opacity={k} transform={`translate(0 ${(1 - eo(k)) * 30 * s})`}>
          <Outlined x={w / 2} y={y * h} size={fs} weight={900} fill="#ffd24a" stroke={PP.ink} sw={14 * s} shadow>{title}</Outlined>
          {sub ? <Outlined x={w / 2} y={y * h + 92 * s} size={50 * s} weight={700} fill={PP.cream} stroke="rgba(30,20,14,.8)" sw={9 * s}>{sub}</Outlined> : null}
        </g>
        {tag && k2 > 0 ? (
          <g transform={`translate(${w / 2} ${y * h + 180 * s}) scale(${k2}) rotate(-3)`}>
            <Outlined x={0} y={0} size={60 * s} weight={500} italic fill={PP.cream} stroke="rgba(30,20,14,.7)" sw={8 * s}>{tag}</Outlined>
          </g>
        ) : null}
      </svg>
    </AbsoluteFill>
  );
};
