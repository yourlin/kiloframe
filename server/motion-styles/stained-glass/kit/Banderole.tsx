// 字幕：羊皮纸飘带（两端卷起、中间微微下垂、上下各一道细红线），常驻在画面下部。
// 一镜开头从中间展开（0.33 秒），之后整镜常驻、只换字；字在飘带展开到 75% 以后才出现。
import React, { useMemo } from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { measureText } from '@remotion/layout-utils';
import { ss, seg, clamp } from './lib';
import { SAFE, safeCenterX } from '../../slate/captions';

export type CaptionLine = { text: string; from: number; to: number };
export type BanderoleProps = {
  /** 这一镜的分句（秒，相对镜头开头）。做片时用 captionsOf("NN") 直接传进来 */
  lines: CaptionLine[];
  /** 飘带从第几秒开始展开，默认 0 */
  openAt?: number;
};

export const SUB_FONT = '"Noto Sans CJK SC", sans-serif';
const clean = (s: string) => s.trim().replace(/[。，、；,;]+$/, '');

export const Banderole: React.FC<BanderoleProps> = ({ lines, openAt = 0 }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  const u = Math.min(width, height) / 1080;
  const portrait = height > width;
  const fs = Math.round((portrait ? 46 : 44) * u);
  const maxW = Math.min(width * (portrait ? 0.84 : 0.78), SAFE.left + SAFE.right ? width - SAFE.left - SAFE.right - 24 * u : Infinity);
  const tw = useMemo(() => {
    let m = 0;
    for (const l of lines) m = Math.max(m, measureText({ text: clean(l.text), fontFamily: SUB_FONT, fontSize: fs, fontWeight: '500', letterSpacing: '2px' }).width);
    return Math.min(m, maxW - 150 * u);
  }, [lines, fs, maxW, u]);
  // 当前句：最后一句停留 ≥ max(1.8 s, 说话时长 + 0.6 s)
  let cur: CaptionLine | null = null;
  lines.forEach((l, i) => {
    const end = i < lines.length - 1 ? lines[i + 1].from : Math.max(l.from + 1.8, l.to + 0.6);
    if (t >= l.from && t < end) cur = l;
  });
  const k = ss(seg(t, openAt - 0.05, openAt + 0.28));
  if (k <= 0 || !lines.length) return null;
  const H = 64 * u, W = (tw + 150 * u) * (0.25 + 0.75 * k), cx = safeCenterX(width), sag = 7 * u;
  // Above a short-video app's bottom UI when a safe zone is set (ribbon ends reach H / 2 + 10u below the centre line)
  const cy = Math.min(portrait ? height * 0.86 : height * (968 / 1080), SAFE.bottom ? height - SAFE.bottom - 24 * u - H / 2 - 10 * u : Infinity);
  const x0 = cx - W / 2, x1 = cx + W / 2;
  const end = (x: number, dir: number) => (
    <g>
      <path d={`M${x},${cy - H / 2 + 6 * u} L${x + dir * 34 * u},${cy - H / 2 + 14 * u} L${x + dir * 20 * u},${cy} L${x + dir * 34 * u},${cy + H / 2 + 10 * u} L${x},${cy + H / 2 + 2 * u} Z`} fill="#b39a6c" />
      <ellipse cx={x + dir * 2 * u} cy={cy + 4 * u} rx={6 * u} ry={H / 2 - 2 * u} fill="#8c7348" />
    </g>
  );
  const body = `M${x0},${cy - H / 2} Q${cx},${cy - H / 2 + sag} ${x1},${cy - H / 2} L${x1},${cy + H / 2} Q${cx},${cy + H / 2 + sag} ${x0},${cy + H / 2} Z`;
  const rule = (dy: number) => `M${x0 + 10 * u},${cy + dy} Q${cx},${cy + dy + sag} ${x1 - 10 * u},${cy + dy}`;
  const textA = clamp((k - 0.75) / 0.25);
  const c = cur as CaptionLine | null;
  const lineA = c ? clamp((t - c.from) / 0.12) : 0;
  return (
    <AbsoluteFill style={{ opacity: clamp(k * 1.4) }}>
      <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }}>
        <defs>
          <linearGradient id="sg-parch" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f3e6c6" />
            <stop offset="0.5" stopColor="#ecdcb6" />
            <stop offset="1" stopColor="#d9c497" />
          </linearGradient>
          <filter id="sg-shadow" x="-10%" y="-60%" width="120%" height="220%">
            <feDropShadow dx="0" dy={4 * u} stdDeviation={7 * u} floodColor="#000" floodOpacity="0.45" />
          </filter>
        </defs>
        {end(x0 + 4 * u, -1)}
        {end(x1 - 4 * u, 1)}
        <path d={body} fill="url(#sg-parch)" filter="url(#sg-shadow)" />
        <path d={body} fill="none" stroke="rgba(110,80,40,.55)" strokeWidth={1.5 * u} />
        <path d={rule(-H / 2 + 7 * u) + ' ' + rule(H / 2 - 6 * u)} fill="none" stroke="rgba(140,40,30,.5)" strokeWidth={1.2 * u} />
      </svg>
      {c ? (
        <div style={{ position: 'absolute', left: x0 + 8 * u, width: W - 16 * u, top: cy - H / 2, height: H + sag, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', paddingTop: 5 * u, boxSizing: 'border-box' }}>
          <div style={{ fontFamily: SUB_FONT, fontWeight: 500, fontSize: fs, letterSpacing: 2, color: '#3a2412', whiteSpace: 'nowrap', opacity: textA * lineA }}>{clean(c.text)}</div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
