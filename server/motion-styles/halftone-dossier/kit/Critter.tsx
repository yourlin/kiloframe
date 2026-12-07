// 粗描边卡通角色：7px 藏青描边、平涂、浅色肚皮、亮眼睛（藏青椭圆 + 两颗奶油高光），线条经过 hd-boil 每 0.1 秒抖一下。
// 一个头（CritterHead + Face 接口）配四种身体：坐（正面）、跑（侧面）、趴、蜷睡。默认是橘猫配色，换 colors 就是别的动物。
// 局部坐标 1080p 像素；用 Props 的 <At> 放到画面上（At 会乘 u）。文字、网点、HUD 不要套 boil。
import React from "react";
import { C, LW } from "./theme";

export type CritterColors = { fur: string; stripe: string; belly: string; inner: string; ink: string; eyeHi: string };
export const CAT: CritterColors = { fur: C.orange, stripe: C.ored, belly: C.cream, inner: C.pink, ink: C.navy, eyeHi: C.cream };

/** 表情：open 睁眼 0..1（< 0.18 画成闭眼弧线）；look 瞳孔偏移；mouthOpen 张嘴叫；ear 耳朵转角；happy 眯成笑眼弧；stripes 额头条纹 */
export type Face = { open?: number; lookX?: number; lookY?: number; mouthOpen?: boolean; earL?: number; earR?: number; happy?: boolean; stripes?: boolean; whiskers?: boolean };

const S = (c: CritterColors) => ({ stroke: c.ink, strokeWidth: LW.outline, strokeLinejoin: "round" as const, strokeLinecap: "round" as const });

/** 头：原点在脸中心，宽约 260、高约 270（含耳朵） */
export const CritterHead: React.FC<{ face?: Face; colors?: CritterColors }> = ({ face = {}, colors = CAT }) => {
  const { open = 1, lookX = 0, lookY = 0, mouthOpen = false, earL = 0, earR = 0, happy = false, stripes = true, whiskers = true } = face;
  const c = colors;
  const ear = (sx: number, rot: number, px: number) => (
    <g transform={`rotate(${rot} ${px} -60)`}>
      <g transform={`scale(${sx} 1)`}>
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        <path d="M -118 -24 C -126 -86 -116 -140 -100 -154 C -80 -144 -50 -118 -26 -96 Z" fill={c.fur} {...S(c)} />
        <path d="M -102 -60 C -106 -94 -102 -118 -95 -128 C -84 -120 -68 -106 -56 -98 Z" fill={c.inner} />
      </g>
    </g>
  );
  const o = happy ? 0 : open;
  const eye = (x: number) => (
    <g transform={`translate(${x} 8)`}>
      {o > 0.18 ? (
        <g transform={`scale(1 ${Math.max(o, 0.18).toFixed(3)})`}>
          <g transform={`translate(${lookX} ${lookY})`}>
            <ellipse rx={18} ry={23} fill={c.ink} />
            <circle cx={6} cy={-9} r={7.5} fill={c.eyeHi} />
            <circle cx={-6} cy={9} r={3.2} fill={c.eyeHi} />
          </g>
        </g>
      ) : (
        <path d={happy ? "M -20 4 Q 0 -14 20 4" : "M -20 -2 Q 0 14 20 -2"} fill="none" stroke={c.ink} strokeWidth={7} strokeLinecap="round" />
      )}
    </g>
  );
  const st = { stroke: c.stripe, strokeLinecap: "round" as const, fill: "none" };
  return (
    <g>
      {ear(1, earL, -70)}
      {ear(-1, -earR, 70)}
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <path d="M -130 22 C -130 -60 -72 -104 0 -104 C 72 -104 130 -60 130 22 C 130 86 72 114 0 114 C -72 114 -130 86 -130 22 Z" fill={c.fur} {...S(c)} />
      {stripes ? (
        <>
          {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
          <path d="M -24 -100 Q -20 -84 -15 -70 M 0 -102 L 0 -64 M 24 -100 Q 20 -84 15 -70" {...st} strokeWidth={10} />
          {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
          <path d="M -127 6 L -104 12 M -124 34 L -103 34 M 127 6 L 104 12 M 124 34 L 103 34" {...st} strokeWidth={8} />
        </>
      ) : null}
      <ellipse cx={-84} cy={44} rx={21} ry={11} fill={c.inner} opacity={0.8} />
      <ellipse cx={84} cy={44} rx={21} ry={11} fill={c.inner} opacity={0.8} />
      {eye(-48)}
      {eye(48)}
      <path d="M -10 30 L 10 30 L 0 41 Z" fill={c.inner} stroke={c.ink} strokeWidth={3.5} strokeLinejoin="round" />
      {mouthOpen ? (
        <g>
          <path d="M -17 46 Q 0 88 17 46 Z" fill={c.ink} stroke={c.ink} strokeWidth={4} strokeLinejoin="round" />
          <ellipse cx={0} cy={66} rx={8} ry={6} fill={c.inner} />
        </g>
      ) : (
        <path d="M -21 47 Q -10 60 0 47 Q 10 60 21 47" fill="none" stroke={c.ink} strokeWidth={5.5} strokeLinecap="round" />
      )}
      {whiskers ? <path d="M -102 30 L -154 20 M -102 45 L -156 50 M 102 30 L 154 20 M 102 45 L 156 50" stroke={c.ink} strokeWidth={4} strokeLinecap="round" /> : null}
    </g>
  );
};

/** 尾巴：描边粗线 + 条纹虚线。d 是路径，sway 摆动角（度），pivot 是根部 */
export const Tail: React.FC<{ d: string; width?: number; colors?: CritterColors; x?: number; y?: number; sway?: number }> = ({ d, width = 34, colors = CAT, x = 0, y = 0, sway = 0 }) => (
  <g transform={`translate(${x} ${y}) rotate(${sway})`}>
    <path d={d} fill="none" stroke={colors.ink} strokeWidth={width + LW.outline * 2} strokeLinecap="round" />
    <path d={d} fill="none" stroke={colors.fur} strokeWidth={width} strokeLinecap="round" />
    <path d={d} fill="none" stroke={colors.stripe} strokeWidth={width} strokeLinecap="butt" strokeDasharray="10 34" strokeDashoffset={-20} />
  </g>
);

export type BodyProps = { face?: Face; colors?: CritterColors; /** 尾巴摆角 */ tail?: number; /** 头的歪斜（度）和上下浮动 */ headTilt?: number; headBob?: number; boil?: boolean };

/** 正面坐姿：原点在脸中心，身体向下到 y≈304（爪子） */
export const CritterSit: React.FC<BodyProps> = ({ face, colors = CAT, tail = 0, headTilt = 0, headBob = 0, boil = true }) => (
  <g filter={boil ? "url(#hd-boil)" : undefined}>
    <Tail d="M 0 0 C 90 0 150 -50 132 -150" x={90} y={285} sway={tail} colors={colors} />
    {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
    <path d="M -96 70 C -146 150 -146 284 -84 304 L 84 304 C 146 284 146 150 96 70 Z" fill={colors.fur} {...S(colors)} />
    <path d="M -52 112 C -74 172 -64 262 0 272 C 64 262 74 172 52 112 Z" fill={colors.belly} />
    <path d="M -134 178 L -106 184 M -140 222 L -110 226 M 134 178 L 106 184 M 140 222 L 110 226" stroke={colors.stripe} strokeWidth={9} strokeLinecap="round" />
    {[-46, 46].map((x) => (
      <g key={x}>
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        <ellipse cx={x} cy={300} rx={36} ry={23} fill={colors.belly} {...S(colors)} />
        <path d={`M ${x - 10} 290 L ${x - 10} 304 M ${x + 10} 290 L ${x + 10} 304`} stroke={colors.ink} strokeWidth={4} strokeLinecap="round" />
      </g>
    ))}
    <g transform={`translate(0 ${headBob}) rotate(${headTilt})`}>
      <CritterHead face={face} colors={colors} />
    </g>
  </g>
);

/** 侧面跑姿（朝右，原点在身体中心）。t 秒驱动跑步循环：四条胶囊腿 ±amp°，speed rad/s */
export const CritterRun: React.FC<BodyProps & { t: number; speed?: number; amp?: number }> = ({ face, colors = CAT, t, speed = 30, amp = 50, boil = true }) => {
  const legs: [number, number][] = [[-96, 1], [-56, 0], [66, 1], [106, 0]];
  return (
    <g filter={boil ? "url(#hd-boil)" : undefined}>
      <Tail d="M 0 0 C -60 -6 -110 -40 -128 -96" width={30} x={-140} y={-10} sway={Math.sin(t * speed * 0.5) * 12} colors={colors} />
      {legs.map(([x, back], i) => (
        <g key={i} transform={`translate(${x} 40) rotate(${(Math.sin(t * speed + (back ? 0 : Math.PI)) * amp).toFixed(2)})`}>
          {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
          <rect x={-17} y={-6} width={34} height={80} rx={17} fill={back ? colors.stripe : colors.fur} {...S(colors)} />
          {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
          <ellipse cx={0} cy={70} rx={21} ry={14} fill={colors.belly} {...S(colors)} />
        </g>
      ))}
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <ellipse rx={158} ry={74} fill={colors.fur} {...S(colors)} />
      <path d="M -70 -70 Q -60 -40 -66 -18 M -20 -74 Q -12 -44 -18 -20 M 30 -72 Q 36 -44 30 -22" stroke={colors.stripe} strokeWidth={11} strokeLinecap="round" fill="none" />
      <path d="M -90 30 Q 0 70 90 30 Q 60 66 0 70 Q -60 66 -90 30 Z" fill={colors.belly} />
      <g transform="translate(150 -52) scale(0.78)">
        <CritterHead face={{ lookX: 6, earL: -20, earR: -20, ...face }} colors={colors} />
      </g>
    </g>
  );
};

/** 趴姿（面包状）：原点在身体底部中心 */
export const CritterLoaf: React.FC<BodyProps> = ({ face, colors = CAT, tail = 0, boil = true }) => (
  <g filter={boil ? "url(#hd-boil)" : undefined}>
    <g transform={`rotate(${tail} 196 -30)`}>
      <Tail d="M 196 -30 C 240 10 180 40 60 36" width={30} colors={colors} />
    </g>
    {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
    <path d="M -214 0 C -224 -110 -150 -176 0 -176 C 150 -176 224 -110 214 0 Z" fill={colors.fur} {...S(colors)} />
    <path d="M -20 -172 Q -6 -140 -14 -112 M 40 -172 Q 52 -140 44 -112 M 100 -160 Q 108 -132 98 -106" stroke={colors.stripe} strokeWidth={12} strokeLinecap="round" fill="none" />
    {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
    {[-120, -40].map((x) => <ellipse key={x} cx={x} cy={-4} rx={38} ry={20} fill={colors.belly} {...S(colors)} />)}
    <g transform="translate(-110 -150) scale(0.86)">
      <CritterHead face={face} colors={colors} />
    </g>
  </g>
);

/** 蜷睡：原点在身体中心，默认笑眼 */
export const CritterCurl: React.FC<BodyProps> = ({ face, colors = CAT, boil = true }) => (
  <g filter={boil ? "url(#hd-boil)" : undefined}>
    {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
    <path d="M -190 40 C -200 -80 -110 -140 10 -140 C 140 -140 210 -70 200 40 C 196 100 120 120 0 120 C -120 120 -186 100 -190 40 Z" fill={colors.fur} {...S(colors)} />
    <path d="M 20 -136 Q 34 -104 24 -76 M 80 -128 Q 96 -98 84 -70 M 136 -104 Q 150 -78 136 -52 M 170 -60 Q 180 -36 166 -16" stroke={colors.stripe} strokeWidth={12} strokeLinecap="round" fill="none" />
    <g transform="translate(-80 10) scale(0.82) rotate(-12)">
      <CritterHead face={{ happy: true, ...face }} colors={colors} />
    </g>
    <Tail d="M 196 50 C 190 130 20 150 -110 112" width={34} colors={colors} />
  </g>
);

/** 爪子（趴在东西上、按着号牌）：奶油椭圆 + 两道趾缝 */
export const Paw: React.FC<{ x: number; y: number; colors?: CritterColors; pads?: boolean }> = ({ x, y, colors = CAT, pads }) => (
  <g transform={`translate(${x} ${y})`}>
    {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
    <ellipse rx={36} ry={24} fill={colors.belly} {...S(colors)} />
    {pads ? (
      <>
        <ellipse cx={-6} cy={4} rx={11} ry={9} fill={colors.inner} />
        {[[-22, -10], [-6, -16], [10, -13]].map(([a, b], i) => <circle key={i} cx={a} cy={b} r={5} fill={colors.inner} />)}
      </>
    ) : (
      <path d="M -10 -10 L -10 6 M 10 -10 L 10 6" stroke={colors.ink} strokeWidth={4} strokeLinecap="round" />
    )}
  </g>
);
