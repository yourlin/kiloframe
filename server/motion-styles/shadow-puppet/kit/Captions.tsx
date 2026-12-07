// 字幕：说书人题板。黑漆窄木牌（.93 不透明、细金线内框、投影），左边一枚朱红"说"字印，奶油色字。
// 题板整镜常驻在底部，换句只换字：新句 0.22 秒从下方 18 像素滑上来。
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig, Easing } from 'remotion';
import { measureText } from '@remotion/layout-utils';
import { FONT, STAGE } from './theme';
import { unitK } from './motion';
import { SAFE, safeCenterX } from '../../slate/captions';

export type CaptionLine = { text: string; from: number; to: number };
export type PlacardCaptionsProps = {
  /** 这一镜的字幕分句（秒，相对镜头开头），直接传 captionsOf("NN") */
  lines: CaptionLine[];
  /** 印章里的字（默认"说"） */
  seal?: string;
};

const clean = (s: string) => s.trim().replace(/[。，、；,;]+$/, '');

export const PlacardCaptions: React.FC<PlacardCaptionsProps> = ({ lines, seal = '说' }) => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const k = unitK(W, H);
  const t = frame / fps;
  let idx = -1;
  lines.forEach((l, i) => { if (t >= l.from) idx = i; });
  const cur = idx >= 0 ? lines[idx] : null;
  // 最后一句停留 ≥ max(1.8 秒, 说话时长 + 0.6 秒)
  const hold = cur && idx === lines.length - 1 ? Math.max(cur.from + 1.8, cur.to + 0.6) : Infinity;
  const text = cur && t < hold ? clean(cur.text) : '';
  const fs0 = 46 * k, sealS = 46 * k, padL = 22 * k, padR = 36 * k, gap = 20 * k, boxH = 70 * k;
  const maxW = Math.min(W * (W < H ? 0.9 : 0.78), SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 * k : Infinity);
  // 题板宽度按全镜最长的一句定，整镜不变
  const longest = Math.max(...lines.map((l) => measureText({ text: clean(l.text), fontFamily: FONT.cjk, fontSize: fs0, fontWeight: '600' }).width), 6 * fs0);
  const boardW = Math.min(maxW, padL + sealS + gap + longest + padR);
  const avail = boardW - padL - sealS - gap - padR;
  const tw = text ? measureText({ text, fontFamily: FONT.cjk, fontSize: fs0, fontWeight: '600' }).width : 0;
  const fs = tw > avail ? Math.max(30 * k, (fs0 * avail) / tw) : fs0;
  const wrap = tw > avail && (fs0 * avail) / tw < 30 * k;
  const h = wrap ? boxH * 1.6 : boxH;
  const start = cur ? cur.from * fps : 0;
  const slide = interpolate(frame, [start, start + 0.22 * fps], [18 * k, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const op = interpolate(frame, [start, start + 0.2 * fps], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  // Above a short-video app's bottom UI when a safe zone is set
  const bottom = Math.max((W < H ? 220 : 58) * k, SAFE.bottom ? SAFE.bottom + 24 * k : 0);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div style={{
        position: 'absolute', left: safeCenterX(W) - boardW / 2, bottom, width: boardW, height: h, borderRadius: 6 * k,
        background: `linear-gradient(180deg, ${STAGE.placardTop}, ${STAGE.placardMid} 50%, ${STAGE.placardBot})`,
        boxShadow: `0 ${4 * k}px ${18 * k}px rgba(0,0,0,.55)`, overflow: 'hidden',
      }}>
        <div style={{ position: 'absolute', inset: 6 * k, border: `${1.5 * k}px solid ${STAGE.placardLine}`, borderRadius: 3 * k }} />
        <div style={{
          position: 'absolute', left: padL, top: (h - sealS) / 2, width: sealS, height: sealS, borderRadius: 4 * k, background: STAGE.seal,
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: FONT.cjk, fontWeight: 900, fontSize: 30 * k, color: STAGE.sealText,
        }}>
          <div style={{ position: 'absolute', inset: 3.5 * k, border: `${1.2 * k}px solid rgba(255,220,190,.55)`, borderRadius: 2 * k }} />
          {seal}
        </div>
        <div style={{
          position: 'absolute', left: padL + sealS + gap, right: padR, top: 0, bottom: 0, display: 'flex', alignItems: 'center',
          fontFamily: FONT.cjk, fontWeight: 600, fontSize: fs, lineHeight: 1.25, color: STAGE.cream, letterSpacing: 1 * k,
          whiteSpace: wrap ? 'normal' : 'nowrap', transform: `translateY(${slide}px)`, opacity: op,
        }}>{text}</div>
      </div>
    </AbsoluteFill>
  );
};
