// 道具：全部平涂 + 藏青描边。局部坐标是 1080p 像素，组件内部再乘 u；x、y 是画面上的位置。
import React from "react";
import { random } from "remotion";
import { C, LW } from "./theme";
import { E, clamp, pop, seg, useBox, useT } from "./motion";
import { halftonePath } from "./Halftone";
import { roleAttrs } from "./fonts";
import { Txt } from "./Type";

export type Place = { x: number; y: number; s?: number; rot?: number; opacity?: number };
/** 位置包装：translate(x y) rotate(rot) scale(s × u) */
export const At: React.FC<Place & { children?: React.ReactNode; boil?: boolean; sx?: number; sy?: number }> = ({ x, y, s = 1, rot = 0, opacity, children, boil, sx = 1, sy = 1 }) => {
  const { u } = useBox();
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rot.toFixed(2)}) scale(${(s * u * sx).toFixed(4)} ${(s * u * sy).toFixed(4)})`} opacity={opacity} filter={boil ? "url(#hd-boil)" : undefined}>
      {children}
    </g>
  );
};

/** 爱心路径（中心在原点，宽约 100 × s） */
export const heartPath = (s = 1) =>
  `M0 ${30 * s}C${-40 * s} 0 ${-50 * s} ${-30 * s} ${-25 * s} ${-45 * s}C${-10 * s} ${-52 * s} 0 ${-40 * s} 0 ${-30 * s}C0 ${-40 * s} ${10 * s} ${-52 * s} ${25 * s} ${-45 * s}C${50 * s} ${-30 * s} ${40 * s} 0 0 ${30 * s}Z`;
export const Heart: React.FC<Place & { fill?: string }> = ({ fill = C.pink, ...p }) => (
  // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
  <At {...p}><path d={heartPath(1)} fill={fill} stroke={C.navy} strokeWidth={5} /></At>
);

/** 爆炸星：24 角，明黄 + 藏青描边，中间一个拟声字（红） */
export const Starburst: React.FC<Place & { text?: string; fill?: string; textColor?: string; points?: number }> = ({ text = "啪！", fill = C.yellow, textColor = C.red, points = 24, ...p }) => {
  let d = "";
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2;
    const r = i % 2 ? 120 : 190;
    d += `${i ? "L" : "M"}${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
  }
  return (
    // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
    <At {...p}>
      <path d={d + "Z"} fill={fill} stroke={C.navy} strokeWidth={LW.outline} strokeLinejoin="round" />
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <text x={8} y={42} textAnchor="middle" {...roleAttrs("cute", 120, textColor)}>{text}</text>
    </At>
  );
};

/** 对话气泡：奶油底、6px 藏青描边、圆角，尾巴朝左下 */
export const Bubble: React.FC<Place & { w?: number; h?: number; text?: string; size?: number; role?: "cute" | "sans"; tail?: "left" | "right"; children?: React.ReactNode; shadow?: boolean }> = ({
  w = 220, h = 130, text, size = 76, role = "cute", tail = "left", children, shadow, ...p
}) => {
  const k = tail === "left" ? 1 : -1;
  const tx = -w * 0.3 * k;
  return (
    // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
    <At {...p}>
      <path d={`M ${tx} ${h / 2 - 10} L ${tx - 50 * k} ${h / 2 + 50} L ${tx + 40 * k} ${h / 2 - 2} Z`} fill={C.cream} stroke={C.navy} strokeWidth={6} strokeLinejoin="round" />
      {shadow ? <rect x={-w / 2 + 12} y={-h / 2 + 12} width={w} height={h} rx={30} fill={C.navy} /> : null}
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={30} fill={C.cream} stroke={C.navy} strokeWidth={6} />
      <rect x={tx - 34} y={h / 2 - 12} width={68} height={18} fill={C.cream} />
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      {text ? <text x={0} y={size * 0.36} textAnchor="middle" {...roleAttrs(role, size, C.navy)}>{text}</text> : null}
      {children}
    </At>
  );
};

/** 彩纸：at 秒从 (x, y) 炸开，五色小长方形翻面下落 */
export const Confetti: React.FC<{ x: number; y: number; at: number; n?: number; seed?: string; colors?: string[] }> = ({ x, y, at, n = 70, seed = "conf", colors = [C.yellow, C.pink, C.cream, C.blue, C.mint] }) => {
  const t = useT();
  const { u } = useBox();
  const tt = t - at;
  if (tt < 0) return null;
  return (
    <g>
      {Array.from({ length: n }, (_, i) => {
        const r = (k: string) => random(`${seed}-${i}-${k}`);
        const x0 = x + (r("x") - 0.5) * 300 * u;
        const vx = (r("vx") - 0.5) * 2200 * u;
        const vy = (-900 - r("vy") * 900) * u;
        const vr = (r("vr") - 0.5) * 1400;
        const px = x0 + vx * tt * 0.6;
        const py = y + vy * tt + 0.5 * 2200 * u * tt * tt;
        return (
          <rect key={i} x={-9 * u} y={-5 * u} width={18 * u} height={10 * u} fill={colors[i % colors.length]}
            transform={`translate(${px.toFixed(1)} ${py.toFixed(1)}) rotate(${(vr * tt).toFixed(1)}) scale(1 ${Math.cos(tt * 12 + vr).toFixed(3)})`} />
        );
      })}
    </g>
  );
};

/** 放射光：28 条交替楔形，每秒转 12°（宣判、揭晓） */
export const Rays: React.FC<{ x: number; y: number; a?: string; b?: string; n?: number; spin?: number; opacity?: number }> = ({ x, y, a = C.night2, b = "#222B55", n = 28, spin = 12, opacity = 1 }) => {
  const t = useT();
  const { u } = useBox();
  const L = 2400 * u;
  const r0 = 60 * u;
  return (
    <g transform={`translate(${x} ${y}) rotate(${t * spin})`} opacity={opacity}>
      {Array.from({ length: n }, (_, i) => {
        const g = (i / n) * Math.PI * 2;
        return <path key={i} d={`M ${Math.cos(g - 0.05) * r0} ${Math.sin(g - 0.05) * r0} L ${Math.cos(g) * L} ${Math.sin(g) * L} L ${Math.cos(g + 0.05) * r0} ${Math.sin(g + 0.05) * r0} Z`} fill={i % 2 ? a : b} />;
      })}
    </g>
  );
};

/** 夜空星点：n 颗奶油色小点在上部 frac 高度内闪烁 */
export const Stars: React.FC<{ n?: number; frac?: number; seed?: string; color?: string }> = ({ n = 70, frac = 0.58, seed = "stars", color = C.cream }) => {
  const t = useT();
  const { W, H, u } = useBox();
  return (
    <g>
      {Array.from({ length: n }, (_, i) => {
        const r = (k: string) => random(`${seed}-${i}-${k}`);
        return <circle key={i} cx={r("x") * W} cy={r("y") * H * frac} r={(1.5 + r("r") * 3.2) * u} fill={color} opacity={0.35 + 0.65 * Math.abs(Math.sin(t * (1 + r("s") * 3) + r("p") * 6))} />;
      })}
    </g>
  );
};

/** 月亮：明黄圆 + 橙色网点阴影（半径 150） */
export const Moon: React.FC<Place> = (p) => {
  const d = halftonePath(-160, -160, 320, 320, 16, 30, (x, y) => (Math.hypot(x + 60, y + 40) < 150 && Math.hypot(x, y) < 150 ? 0.2 + 0.6 * clamp((x + 150) / 300) : 0), 0.6);
  return (
    // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
    <At {...p}>
      <circle r={150} fill={C.yellow} />
      <path d={d} fill={C.orange} />
    </At>
  );
};

/** 爪印 / 脚印（藏青，0.85） */
export const PawPrint: React.FC<Place & { fill?: string }> = ({ fill = C.navy, ...p }) => (
  // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
  <At {...p}>
    <g fill={fill} opacity={0.85}>
      <ellipse cx={0} cy={6} rx={15} ry={12} />
      {[[-15, -12], [-5, -19], [6, -19], [16, -12]].map(([x, y], i) => <ellipse key={i} cx={x} cy={y} rx={5.5} ry={7} />)}
    </g>
  </At>
);

/** 便利贴：明黄 190×160，大字 + 一行红色拟声 */
export const StickyNote: React.FC<Place & { big: string; small?: string }> = ({ big, small, ...p }) => (
  // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
  <At {...p}>
    <rect x={-95} y={-80} width={190} height={160} fill={C.yellow} stroke={C.navy} strokeWidth={5} />
    <Txt x={0} y={-6} size={52} role="display" anchor="middle">{big}</Txt>
    {small ? <Txt x={0} y={52} size={38} role="cute" anchor="middle" fill={C.red}>{small}</Txt> : null}
  </At>
);

/** 文件夹：后片（深黄）+ 前片（明黄）+ 奶油标签两行 */
export const Folder: React.FC<Place & { label?: string; sub?: string }> = ({ label, sub, ...p }) => (
  // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
  <At {...p}>
    <path d="M -470 -200 L -170 -200 L -130 -240 L 60 -240 L 100 -200 L 470 -200 L 470 230 L -470 230 Z" fill={C.folder} stroke={C.navy} strokeWidth={LW.outline} strokeLinejoin="round" />
    <rect x={-470} y={-160} width={940} height={390} fill={C.yellow} stroke={C.navy} strokeWidth={LW.outline} />
    {label || sub ? <rect x={-390} y={30} width={520} height={110} fill={C.cream} stroke={C.navy} strokeWidth={5} /> : null}
    {label ? <Txt x={-370} y={78} size={34} role="mono">{label}</Txt> : null}
    {sub ? <Txt x={-370} y={122} size={32}>{sub}</Txt> : null}
  </At>
);

/** 证据卡：相纸 300×340，彩色图区里放图标（children，局部原点在图区中心），底部标签，红图钉；灰色偏移影 */
export const EvidenceCard: React.FC<Place & { label: string; tint?: string; children?: React.ReactNode }> = ({ label, tint = C.yellow, children, ...p }) => (
  // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
  <At {...p}>
    <rect x={-140} y={-170} width={300} height={340} rx={8} fill={C.navy} opacity={0.25} />
    <rect x={-150} y={-180} width={300} height={340} rx={8} fill="#FFFDF7" stroke={C.navy} strokeWidth={6} />
    <rect x={-120} y={-150} width={240} height={200} fill={tint} opacity={0.9} />
    <g transform="translate(0 -50)">{children}</g>
    <Txt x={0} y={120} size={38} anchor="middle">{label}</Txt>
    <circle cx={0} cy={-180} r={16} fill={C.red} stroke={C.navy} strokeWidth={5} />
  </At>
);

/** 身高尺：横线每 92px（粗细交替，0.45 不透明），左右刻度数字，右上 cm。铺满 x0～x1 */
export const HeightChart: React.FC<{ x0: number; x1: number; y0: number; rows?: number; top?: number; color?: string }> = ({ x0, x1, y0, rows = 9, top = 80, color = C.navy }) => {
  const { u } = useBox();
  const gap = 92 * u;
  return (
    <g>
      {Array.from({ length: rows }, (_, i) => {
        const y = y0 + i * gap;
        return (
          <g key={i}>
            <line x1={x0} x2={x1} y1={y} y2={y} stroke={color} strokeWidth={(i % 2 ? 2 : 4) * u} opacity={0.45} />
            {i % 2 === 0 ? (
              <>
                <Txt x={x0 - 40 * u} y={y + 9 * u} size={26 * u} role="mono" anchor="end" fill={color} opacity={0.7}>{`${top - i * 10}`}</Txt>
                <Txt x={x1 + 40 * u} y={y + 9 * u} size={26 * u} role="mono" fill={color} opacity={0.7}>{`${top - i * 10}`}</Txt>
              </>
            ) : null}
          </g>
        );
      })}
      <Txt x={x1 + 40 * u} y={y0 - 25 * u} size={22 * u} role="mono" fill={color} opacity={0.6}>cm</Txt>
    </g>
  );
};

/** 号牌：藏青 500×168，三行（名字 / 案号 / 罪名，第三行可以分段上色） */
export const NamePlate: React.FC<Place & { name: string; no?: string; line3?: [string, string?][] }> = ({ name, no, line3, ...p }) => (
  // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
  <At {...p}>
    <rect x={-250} y={-84} width={500} height={168} rx={10} fill={C.navy} />
    <Txt x={0} y={-18} size={56} role="mono" anchor="middle" fill={C.cream}>{name}</Txt>
    {no ? <Txt x={0} y={26} size={28} role="mono" anchor="middle" fill={C.cream} opacity={0.85}>{no}</Txt> : null}
    {line3 ? <Txt x={0} y={66} size={32} anchor="middle" fill={C.cream} parts={line3} /> : null}
  </At>
);

/** 涂黑条：盖在一行字上，lift 秒起 0.25 秒向右收走（揭开）；不给 lift 就一直盖着。printAt 秒前从左往右印上 */
export const Redaction: React.FC<{ x: number; y: number; w: number; h: number; printAt?: number; lift?: number; color?: string }> = ({ x, y, w, h, printAt = 0, lift, color = C.navy }) => {
  const t = useT();
  const pin = E.out(seg(t, printAt, printAt + 0.18));
  const pout = lift !== undefined ? E.in(seg(t, lift, lift + 0.25)) : 0;
  const x0 = x + w * pout;
  const x1 = x + w * pin;
  if (x1 - x0 <= 0) return null;
  return <rect x={x0} y={y} width={x1 - x0} height={h} fill={color} filter="url(#hd-ink)" />;
};

/** 速度线：在 (x, y) 后方 4 条奶油色线，dir 1 = 朝右跑 */
export const SpeedLines: React.FC<{ x: number; y: number; dir?: number; opacity?: number; color?: string }> = ({ x, y, dir = 1, opacity = 0.8, color = C.cream }) => {
  const { u } = useBox();
  return (
    <g stroke={color} strokeWidth={8 * u} strokeLinecap="round" opacity={opacity}>
      {[0, 1, 2, 3].map((i) => {
        const yy = y + (-60 + i * 40) * u;
        const len = (180 + 120 * ((i * 37) % 3)) * u;
        return <line key={i} x1={x - dir * (220 + i * 20) * u} x2={x - dir * (220 * u + len)} y1={yy} y2={yy} />;
      })}
    </g>
  );
};

/** 电子钟：深底圆角框 + 粉色大字，冒号 1 Hz 闪 */
export const DigitalClock: React.FC<Place & { time: string }> = ({ time, ...p }) => {
  const t = useT();
  return (
    // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
    <At {...p}>
      <rect x={-170} y={-80} width={340} height={160} rx={22} fill="#0F142C" stroke={C.cream} strokeWidth={6} />
      <Txt x={0} y={40} size={110} role="mono" anchor="middle" fill={C.pink}>{Math.floor(t * 2) % 2 ? time.replace(":", " ") : time}</Txt>
    </At>
  );
};

/** 窗口（文档、网页、报表）：藏青粗边框、蓝标题栏、三个圆点、文件名；children 画在内容区（局部原点在内容区左上） */
export const DocWindow: React.FC<Place & { w?: number; h?: number; title?: string; lines?: number[]; children?: React.ReactNode }> = ({ w = 860, h = 500, title, lines = [620, 540, 380], children, ...p }) => (
  // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
  <At {...p}>
    <rect x={0} y={0} width={w} height={h} rx={26} fill={C.navy} />
    <rect x={30} y={30} width={w - 60} height={h - 60} rx={10} fill={C.cream} />
    <rect x={30} y={30} width={w - 60} height={46} rx={10} fill={C.blue} />
    {[C.pink, C.yellow, C.mint].map((c, i) => <circle key={i} cx={60 + i * 28} cy={53} r={8} fill={c} />)}
    {title ? <Txt x={w / 2} y={62} size={24} role="mono" anchor="middle" fill={C.cream}>{title}</Txt> : null}
    {lines.map((lw, i) => <rect key={i} x={70} y={100 + i * 32} width={lw} height={14} rx={8} fill={C.navy} opacity={0.18} />)}
    <g transform="translate(70 100)">{children}</g>
  </At>
);

/** 一组东西随时间迸发飞散（爱心、星星）：返回第 i 个的位置和透明度 */
export const burstAt = (t: number, at: number, i: number, seed: string, cx: number, cy: number, u = 1) => {
  const tt = t - at;
  const r = (k: string) => random(`${seed}-${i}-${k}`);
  const a = -Math.PI / 2 + (r("a") - 0.5) * 2.6;
  const sp = (500 + r("s") * 600) * u;
  const d = sp * (1 - Math.exp(-Math.max(0, tt) * 3));
  return {
    show: tt >= 0,
    x: cx + Math.cos(a) * d,
    y: cy + Math.sin(a) * d + tt * tt * 120 * u,
    s: pop(t, at, 0.3) * (0.9 + r("k") * 0.6),
    rot: (r("r") - 0.5) * 60,
    o: 1 - seg(tt, 1.0, 1.5),
    pick: r("c"),
  };
};
