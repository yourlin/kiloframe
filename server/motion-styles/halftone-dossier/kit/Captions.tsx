// 字幕条：藏青圆角药丸 + 粉色偏移影（正片叠底），奶油字，关键词用【】标出、印成明黄。
// CaptionBar：一张卡一条（弹入一次，停到这一镜结束）；DossierCaptions：有旁白时的字幕，框常驻、只换字。
import React from "react";
import { C } from "./theme";
import { E, lerp, seg, useBox, useT } from "./motion";
import { roleAttrs, textWidth } from "./fonts";
import { SAFE, safeCenterX } from "../../slate/captions";

/** "每天测试【17 次】重力" → [["每天测试 "], ["17 次", 高亮色], ["重力"]] */
export const markParts = (s: string, hi: string = C.yellow): [string, string?][] => {
  const out: [string, string?][] = [];
  s.split(/(【[^】]*】)/).forEach((p) => {
    if (!p) return;
    if (p.startsWith("【")) out.push([p.slice(1, -1), hi]);
    else out.push([p]);
  });
  return out;
};
const plain = (s: string) => s.replace(/[【】]/g, "");
/** Safe zone (pixels): widest pill allowed, and the pill centre y lifted above the bottom UI */
const safeW = (W: number, u: number) => (SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 * u : Infinity);
const safeY = (y: number, H: number, u: number, size: number) => (SAFE.bottom ? Math.min(y, H - SAFE.bottom - 24 * u - (size * 1.7) / 2) : y);

const Pill: React.FC<{ text: string; w: number; size: number; hi: string; shadow: string; ink: string; textColor: string }> = ({ text, w, size, hi, shadow, ink, textColor }) => {
  const { u } = useBox();
  const padX = 34 * (size / 46);
  const hgt = size * 1.7;
  const tw = textWidth(plain(text), size, 900);
  return (
    <g>
      <rect x={-w / 2 - padX + 8 * u} y={-hgt / 2 + 8 * u} width={w + padX * 2} height={hgt} rx={14 * u} fill={shadow} style={{ mixBlendMode: "multiply" }} />
      <rect x={-w / 2 - padX} y={-hgt / 2} width={w + padX * 2} height={hgt} rx={14 * u} fill={ink} />
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <text x={-tw / 2} y={size * 0.36} {...roleAttrs("sans", size, textColor)}>
        {markParts(text, hi).map(([s, c], i) => (
          <tspan key={i} fill={c ?? textColor}>{s}</tspan>
        ))}
      </text>
    </g>
  );
};

export type CaptionBarProps = {
  /** 一句话，关键词用【】括起来 */
  text: string;
  /** 弹入的秒数（一般在标题出齐后约 1 秒） */
  at: number;
  x?: number;
  y?: number;
  size?: number;
  /** 关键词颜色：C.yellow（默认）或 C.pink */
  hi?: string;
  /** 偏移影颜色，默认 C.pink */
  shadow?: string;
  /** 深底场景反色时用：ink = C.cream, textColor = C.navy */
  ink?: string;
  textColor?: string;
};

/** 一张卡的字幕条：0.4 秒弹入（+40px 升起、0.8→1 回弹、从 −1.8° 摆到 −0.6°） */
export const CaptionBar: React.FC<CaptionBarProps> = ({ text, at, x, y, size, hi = C.yellow, shadow = C.pink, ink = C.navy, textColor = C.cream }) => {
  const t = useT();
  const B = useBox();
  if (t < at) return null;
  let sz = size ?? 46 * B.u;
  const p = seg(t, at, at + 0.4);
  let w = textWidth(plain(text), sz, 900);
  const cap = safeW(B.W, B.u);
  if (w + 68 * (sz / 46) > cap) { sz = (sz * cap) / (w + 68 * (sz / 46)); w = textWidth(plain(text), sz, 900); }
  return (
    <g opacity={seg(t, at, at + 0.12)} transform={`translate(${x ?? safeCenterX(B.W)} ${safeY(y ?? B.captionY, B.H, B.u, sz) + 40 * B.u * (1 - E.out(p))}) rotate(${-1.2 * (1 - p) - 0.6}) scale(${lerp(0.8, 1, E.back(p))})`}>
      <Pill text={text} w={w} size={sz} hi={hi} shadow={shadow} ink={ink} textColor={textColor} />
    </g>
  );
};

export type CaptionLine = { text: string; from: number; to: number };

/** 有旁白时的字幕：第一句出现时弹入一次，之后框常驻、只换字；框宽取所有句子里最长的。最后一句停留 ≥ max(1.8 s, 说话 + 0.6 s) */
export const DossierCaptions: React.FC<{ captions: CaptionLine[]; size?: number; hi?: string; y?: number; dark?: boolean }> = ({ captions, size, hi = C.yellow, y, dark }) => {
  const t = useT();
  const B = useBox();
  if (!captions.length) return null;
  const sz = size ?? 46 * B.u;
  const first = captions[0].from;
  if (t < first) return null;
  let cur = captions[0];
  for (const c of captions) if (t >= c.from) cur = c;
  const last = captions[captions.length - 1];
  const holdTo = Math.max(last.from + 1.8, last.to + 0.6);
  const maxW = Math.min(B.W * 0.86, safeW(B.W, B.u) - 68 * (sz / 46), Math.max(...captions.map((c) => textWidth(plain(c.text), sz, 900))));
  let fsz = sz;
  const cw = textWidth(plain(cur.text), sz, 900);
  if (cw > maxW) fsz = (sz * maxW) / cw;
  const p = seg(t, first, first + 0.4);
  const show = cur !== last || t < holdTo;
  return (
    <g transform={`translate(${safeCenterX(B.W)} ${safeY(y ?? B.captionY, B.H, B.u, sz) + 40 * B.u * (1 - E.out(p))}) rotate(-0.6) scale(${lerp(0.8, 1, E.back(p))})`} opacity={seg(t, first, first + 0.12)}>
      <Pill text={show ? cur.text : ""} w={maxW} size={fsz} hi={hi} shadow={C.pink} ink={dark ? C.cream : C.navy} textColor={dark ? C.navy : C.cream} />
    </g>
  );
};
