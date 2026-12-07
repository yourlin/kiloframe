// 字幕：左下一条窄纸条（两端剪口、倾斜 -1°），热色钥匙孔小图标做项目符号。
// 纸条常驻：第一句出现时 0.18 秒从左边 60px 滑入，之后只换字。暗场用纸色条墨字，亮场用墨色条纸色字。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { measureText } from "@remotion/layout-utils";
import { FONT } from "./theme";
import { Piece, useSpy, useStage } from "./Stage";
import { circP, rough } from "./rough";
import { EASE, seg } from "./motion";
import { SAFE } from "../../slate/captions";

export type CaptionLine = { text: string; from: number; to: number };

export type SpyCaptionsProps = {
  /** 这一镜的分句（秒，相对镜头开头），直接用 captionsOf("NN") */
  captions: CaptionLine[];
  /** 纸条用墨色（亮底场景用 true；默认按当前底色自动判断） */
  dark?: boolean;
};

const lum = (hex: string) => {
  const m = hex.replace("#", "");
  if (m.length < 6) return 0.5;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const clean = (s: string) => s.trim().replace(/[。，、；,;.]+$/, "");

export const SpyCaptions: React.FC<SpyCaptionsProps> = ({ captions, dark }) => {
  const { inks, ground } = useSpy();
  const { W, H, u, portrait } = useStage();
  const t = useCurrentSeconds();
  if (!captions.length || t < captions[0].from) return null;
  let cur = captions[0];
  for (const c of captions) if (t >= c.from) cur = c;
  const isDark = dark ?? lum(ground) > 0.6;
  const text = clean(cur.text);
  // Left edge and width kept inside a short-video safe zone when one is set
  const left = Math.max(96 * u, SAFE.left ? SAFE.left + 24 * u : 0);
  const maxW = Math.min(W - 192 * u - 118 * u, SAFE.left + SAFE.right ? W - left - SAFE.right - 24 * u - 118 * u : Infinity);
  let size = 44 * u;
  const w0 = measureText({ text, fontFamily: FONT, fontSize: size, fontWeight: "700", letterSpacing: "0.5px" }).width;
  if (w0 > maxW) size = Math.max(30 * u, (size * maxW) / w0);
  const tw = measureText({ text, fontFamily: FONT, fontSize: size, fontWeight: "700", letterSpacing: "0.5px" }).width;
  const h = 70 * u, w = tw + 118 * u;
  const slide = EASE.out(seg(t, captions[0].from, captions[0].from + 0.18));
  const x = left - (1 - slide) * 60 * u, y = Math.min(portrait ? H - 260 * u : H - 122 * u, SAFE.bottom ? H - SAFE.bottom - 24 * u - h / 2 : Infinity);
  const strip = rough([[0, -h / 2], [w, -h / 2 + 2], [w - 16 * u, h / 2], [-10 * u, h / 2 - 1]], 777, 1.1, 10);
  const ks = 0.28 * u;
  return (
    <g transform={`translate(${x} ${y}) rotate(-1)`} opacity={slide}>
      <Piece poly={strip} fill={isDark ? inks.ink : inks.paper} gap={0} />
      <g transform={`translate(${40 * u} ${-12 * u}) scale(${ks})`}>
        <Piece poly={circP(0, 0, 31, 24)} fill={inks.hot} gap={0} shadow={false} />
        <Piece poly={[[-12.5, 20], [12.5, 20], [23, 118], [-23, 118]]} fill={inks.hot} gap={0} shadow={false} />
      </g>
      <text x={78 * u} y={3 * u} dominantBaseline="middle" fontFamily={FONT} fontWeight={700} fontSize={size} letterSpacing="0.5px" fill={isDark ? inks.paper : inks.ink}>
        {text}
      </text>
    </g>
  );
};

const useCurrentSeconds = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  return f / fps;
};
