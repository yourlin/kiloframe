// "这是一本书"：翻页、拉出到桌上的书。
import React from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import { clamp, lerp } from "./noise";
import { EASE } from "./motion";
import { K, PAPER } from "./theme";

export type PageTurnProps = {
  /** 翻页进度 0..1（内部做 inOut 缓动），一般 0.9~1.2 秒 */
  progress: number;
  /** 正在翻走的这一页（一个 CrayonPage，id 和下一页不同） */
  front: React.ReactNode;
  /** 下一页 */
  back: React.ReactNode;
  /** 翻页方向：从右往左（默认，绕左边书脊）或从左往右 */
  dir?: "left" | "right";
};

/** 翻页：当前页绕书脊转过去，背面是空白纸，下一页上有翻页的影子 */
export const PageTurn: React.FC<PageTurnProps> = ({ progress, front, back, dir = "left" }) => {
  const { width: W } = useVideoConfig();
  const e = EASE.inOut(clamp(progress));
  const sgn = dir === "left" ? -1 : 1;
  const ang = 180 * e * sgn;
  const origin = dir === "left" ? "left center" : "right center";
  const shade = Math.sin(e * Math.PI);
  if (e <= 0) return <AbsoluteFill>{front}</AbsoluteFill>;
  if (e >= 1) return <AbsoluteFill>{back}</AbsoluteFill>;
  return (
    <AbsoluteFill style={{ background: "#3b2a1e" }}>
      <AbsoluteFill>{back}</AbsoluteFill>
      {/* 翻起的页投在下一页上的影子 */}
      <AbsoluteFill
        style={{
          background: `linear-gradient(${dir === "left" ? 90 : 270}deg, rgba(60,40,20,${0.35 * shade}) 0%, rgba(60,40,20,0) ${lerp(10, 60, e)}%)`,
          mixBlendMode: "multiply",
        }}
      />
      <AbsoluteFill style={{ transform: `perspective(${W * 1.6}px) rotateY(${ang}deg)`, transformOrigin: origin, backfaceVisibility: "hidden" }}>
        {front}
        <AbsoluteFill style={{ background: `linear-gradient(${dir === "left" ? 270 : 90}deg, rgba(80,55,30,${0.25 * e}) 0%, rgba(80,55,30,0) 50%)` }} />
      </AbsoluteFill>
      {/* 页的背面：空白纸 */}
      <AbsoluteFill
        style={{
          transform: `perspective(${W * 1.6}px) rotateY(${ang - 180 * sgn}deg)`,
          transformOrigin: origin,
          backfaceVisibility: "hidden",
          background: `linear-gradient(${dir === "left" ? 90 : 270}deg, #e6dcc8, ${PAPER} 40%)`,
        }}
      />
    </AbsoluteFill>
  );
};

export type BookOnDeskProps = {
  /** 拉出进度 0..1（0 = 这一页铺满画面，1 = 桌上一本打开的书） */
  zoom: number;
  /** 右页（一个 CrayonPage） */
  children: React.ReactNode;
  /** 左页，默认空白纸 */
  left?: React.ReactNode;
  /** 桌面颜色 */
  desk?: string;
  /** 书旁边的蜡笔，默认 5 支 */
  crayons?: string[];
};

/** 拉出到桌上的书：页面缩小成书的右页，左边是另一页，桌上散着几支蜡笔。
 *  桌面的暗角和台灯光从 0 渐入（避免页面和桌面两层暗角叠在一起） */
export const BookOnDesk: React.FC<BookOnDeskProps> = ({ zoom, children, left, desk = "#a8754b", crayons = [K.red, K.yellow, K.sky, K.green, K.violet] }) => {
  const { width: W, height: H } = useVideoConfig();
  const z = EASE.inOut(clamp(zoom));
  const sc = lerp(1, H > W ? 0.44 : 0.4, z);
  const pw = W * sc, ph = H * sc;
  const cx = lerp(W / 2, W / 2 + pw / 2, z), cy = lerp(H / 2, H * 0.47, z);
  const page = (node: React.ReactNode, x: number, curl: number) => (
    <div style={{ position: "absolute", left: x - W / 2, top: cy - H / 2, width: W, height: H, transform: `scale(${sc}) rotateZ(${curl}deg)`, transformOrigin: "center", overflow: "hidden", boxShadow: `0 ${30 * z}px ${60 * z}px rgba(40,20,5,${0.45 * z})` }}>
      {node}
    </div>
  );
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <AbsoluteFill style={{ background: desk, opacity: z }}>
        {/* 木纹 */}
        <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
          <filter id="cb-wood">
            <feTurbulence type="fractalNoise" baseFrequency="0.004 0.09" numOctaves={3} seed={4} />
            <feColorMatrix type="matrix" values="0 0 0 0 0.25  0 0 0 0 0.13  0 0 0 0 0.05  0.9 0 0 0 -0.2" />
          </filter>
          <rect width={W} height={H} filter="url(#cb-wood)" opacity={0.6} />
          {crayons.map((c, i) => {
            const port = H > W;
            const spots: [number, number, number][] = port
              ? [[0.1, 0.8, -6], [0.3, 0.84, 4], [0.5, 0.8, -3], [0.66, 0.85, 8], [0.12, 0.13, 12]]
              : [[0.04, 0.78, -18], [0.07, 0.88, -8], [0.81, 0.76, 14], [0.84, 0.86, 4], [0.8, 0.12, -10]];
            const [fx, fy, rot] = spots[i % spots.length];
            const L = Math.min(W, H) * 0.26, th = Math.min(W, H) * 0.036;
            return (
              <g key={i} transform={`translate(${W * fx} ${H * fy}) rotate(${rot})`}>
                <rect x={6} y={8} width={L} height={th} rx={th / 2} fill="rgba(30,15,5,0.35)" />
                <rect x={0} y={0} width={L} height={th} rx={th / 2} fill={c} />
                {/* 包装纸：两道深色细线 + 一圈浅色 */}
                <rect x={L * 0.12} y={0} width={L * 0.62} height={th} fill="#000" opacity={0.12} />
                <rect x={L * 0.12} y={0} width={L * 0.02} height={th} fill="#000" opacity={0.25} />
                <rect x={L * 0.72} y={0} width={L * 0.02} height={th} fill="#000" opacity={0.25} />
                <rect x={0} y={th * 0.12} width={L} height={th * 0.16} fill="#fff" opacity={0.18} />
                <path d={`M${L - 2} ${th * 0.08} L${L + th * 0.9} ${th * 0.4} L${L + th * 0.9} ${th * 0.6} L${L - 2} ${th * 0.92} Z`} fill={c} />
              </g>
            );
          })}
        </svg>
      </AbsoluteFill>
      {/* 书页的厚度：下面几层纸边 */}
      {z > 0
        ? [4, 3, 2, 1].map((k) => (
            <div key={k} style={{ position: "absolute", left: cx - pw * 1.5 - k * 2, top: cy - ph / 2 + k * 3.5 * z, width: pw * 2 + k * 4, height: ph, background: k % 2 ? "#e2d6bf" : "#d4c6aa", opacity: z, borderRadius: 3 }} />
          ))
        : null}
      {z > 0 ? page(left ?? <AbsoluteFill style={{ background: PAPER }} />, cx - pw, 0) : null}
      {page(children, cx, 0)}
      {/* 书脊的影子 */}
      {z > 0 ? (
        <div style={{ position: "absolute", left: cx - pw / 2 - pw * 0.06, top: cy - ph / 2, width: pw * 0.12, height: ph, background: "linear-gradient(90deg, rgba(60,35,15,0) 0%, rgba(60,35,15,0.28) 50%, rgba(60,35,15,0) 100%)", opacity: z }} />
      ) : null}
      {/* 台灯暖光和桌面暗角，从 0 渐入 */}
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 45% 40%, rgba(255,220,160,0.18) 0%, rgba(0,0,0,0) 45%, rgba(30,15,5,0.45) 100%)", opacity: z, mixBlendMode: "multiply" }} />
    </AbsoluteFill>
  );
};
