// 装饰艺术组件库 · 装饰风人物（简化版）：约 7 头身、上宽下窄的流线身体、塔玛拉式块面明暗、杏仁眼、一笔鼻、喷枪 + 亮侧金边。
import React from "react";
import { C, mix } from "./theme";
import { Pt } from "./geom";
import { Airbrush, GLine } from "./Gold";

export type DecoFigureProps = {
  /** 脚底中心 */
  x: number;
  y: number;
  /** 身高 px（情绪高点至少占画面高 1/3） */
  s: number;
  /** 制服 / 衣服颜色（主角用唯一的强调色，默认酒红） */
  coat?: string;
  trousers?: string;
  skin?: string;
  hair?: string;
  /** 帽子：pillbox 圆筒帽（金帽圈）| cloche 钟形帽 | none */
  hat?: "pillbox" | "cloche" | "none";
  /** 左右手臂角度（弧度，0 = 垂下，正 = 向外抬） */
  armL?: number;
  armR?: number;
  /** 走路相位（0..1 一个循环，null = 站定）；角色动作请先用 onTwos() 量化成一拍二 */
  walk?: number | null;
  /** 身体前倾（弧度） */
  lean?: number;
  /** 0 = 正面，1 = 转到侧面（身体变窄） */
  turn?: number;
  /** 朝向：1 朝右，-1 朝左（只影响侧转时的方向和高光） */
  facing?: 1 | -1;
  /** 表情：calm 平静 | surprise 惊讶（眼睁大、小 o 嘴）| smile 微笑 | closed 闭眼 | back 背影（只见后脑） */
  face?: "calm" | "surprise" | "smile" | "closed" | "back";
  /** 手里拿的东西：letter 象牙信封 | none */
  hold?: "letter" | "none";
  /** 一排 V 形金扣 */
  buttons?: boolean;
};

/** 装饰风人物。比例：头 = 身高/7，肩宽 2.2 头，腰 1.2 头 */
export const DecoFigure: React.FC<DecoFigureProps> = ({
  x, y, s, coat = C.burg, trousers = "#1a1a2e", skin = C.skin, hair = "#0a0a0a", hat = "pillbox", armL = 0.12, armR = 0.12, walk = null, lean = 0, turn = 0, facing = 1, face = "calm", hold = "none", buttons = true,
}) => {
  const h = s / 7;
  const sq = 1 - 0.45 * turn;
  const X = (u: number) => u * h * sq;
  const Y = (v: number) => -v * h;
  const ph = walk == null ? 0 : Math.sin(walk * Math.PI * 2);
  const bob = walk == null ? 0 : Math.abs(Math.cos(walk * Math.PI * 2)) * 0.08;
  const leg = (sd: -1 | 1): Pt[] => {
    const sw = sd * ph * 0.35;
    const hx = X(sd * 0.36),
      fx = X(sd * 0.32) + Math.sin(sw) * h * 3.3;
    return [
      [hx - X(0.36), Y(3.4)],
      [hx + X(0.36), Y(3.4)],
      [fx + X(0.16), Y(0.05)],
      [fx - X(0.2), Y(0.05)],
    ];
  };
  const arm = (sd: -1 | 1, ang: number) => {
    const sx = X(sd * 1.02),
      sy = Y(5.55);
    const a = ang + (walk == null ? 0 : -sd * ph * 0.3);
    const L = h * 2.7;
    const ex = sx + Math.sin(a) * L * sd,
      ey = sy + Math.cos(a) * L;
    const nx = Math.cos(a) * sd,
      ny = -Math.sin(a);
    const pts: Pt[] = [
      [sx - nx * h * 0.22, sy - ny * h * 0.22],
      [sx + nx * h * 0.22, sy + ny * h * 0.22],
      [ex + nx * h * 0.12, ey + ny * h * 0.12],
      [ex - nx * h * 0.12, ey - ny * h * 0.12],
    ];
    return { pts, ex, ey };
  };
  const aL = arm(-1, armL),
    aR = arm(1, armR);
  const torso: Pt[] = [
    [X(-1.12), Y(5.7)],
    [X(1.12), Y(5.7)],
    [X(0.62), Y(3.8)],
    [X(0.72), Y(3.3)],
    [X(-0.72), Y(3.3)],
    [X(-0.62), Y(3.8)],
  ];
  const hx = X(0.06 * facing * turn),
    hy = Y(6.45);
  const hw = h * 0.4 * (1 - 0.15 * turn),
    hh = h * 0.52;
  // 圆润的头形（上半椭圆，下半收向下巴），从中线硬边分成亮暗两块
  const headL: Pt[] = Array.from({ length: 13 }, (_, i) => {
    const a = -Math.PI / 2 - (i / 12) * Math.PI;
    const k = Math.sin(a) > 0 ? 1 - 0.18 * Math.sin(a) : 1;
    return [hx + Math.cos(a) * hw * k, hy + Math.sin(a) * hh] as Pt;
  });
  const headR: Pt[] = headL.map(([a, b]) => [2 * hx - a, b] as Pt);
  const eyeY = hy - hh * 0.05,
    ew = hw * 0.32,
    open = face === "surprise" ? 0.75 : face === "closed" ? 0.05 : 0.45;
  const eye = (cx: number): Pt[] => [[cx - ew, eyeY], [cx, eyeY - ew * open * 1.6], [cx + ew, eyeY], [cx, eyeY + ew * open * 0.8], [cx - ew, eyeY]];
  const tilt = facing * -0.18;
  return (
    <g transform={`translate(${x} ${y - bob * h}) rotate(${(lean * 180) / Math.PI})`}>
      <Airbrush pts={leg(-1)} base={trousers} rim={1} />
      <Airbrush pts={leg(1)} base={trousers} rim={1} />
      <Airbrush pts={aL.pts} base={mix(coat, "#000000", 0.15)} rim={1.2} />
      <Airbrush pts={torso} base={coat} rim={1.6} />
      {buttons && face !== "back" &&
        [0, 1, 2, 3].map((i) =>
          [-1, 1].map((sd) => <circle key={i + "" + sd} cx={X(sd * (0.42 - i * 0.09))} cy={Y(5.35 - i * 0.42)} r={h * 0.055} fill={C.gold2} />),
        )}
      <GLine pts={[[X(-0.72), Y(3.62)], [X(0.72), Y(3.62)]]} w={Math.max(1.2, h * 0.06)} />
      <Airbrush pts={aR.pts} base={coat} rim={1.2} />
      <circle cx={aL.ex} cy={aL.ey} r={h * 0.17} fill={C.ivory} />
      <circle cx={aR.ex} cy={aR.ey} r={h * 0.17} fill={C.ivory} />
      {hold === "letter" && (
        <g transform={`translate(${aR.ex} ${aR.ey}) rotate(-12)`}>
          <rect x={-h * 0.2} y={-h * 0.5} width={h * 0.75} height={h * 0.5} fill={C.ivory} />
          <path d={`M${-h * 0.2} ${-h * 0.5}L${h * 0.17} ${-h * 0.22}L${h * 0.55} ${-h * 0.5}`} fill="none" stroke={C.ivoryD} strokeWidth={1.2} />
          <circle cx={h * 0.17} cy={-h * 0.22} r={h * 0.07} fill={C.burg} />
        </g>
      )}
      <rect x={-h * 0.14} y={Y(6.0)} width={h * 0.28} height={h * 0.32} fill={mix(skin, "#000000", 0.25)} />
      <path d={`M${headL.map((p) => p.join(" ")).join("L")}Z`} fill={C.skinL} />
      <path d={`M${headR.map((p) => p.join(" ")).join("L")}Z`} fill={C.skinD} />
      <path d={`M${hx - hw * 1.02} ${hy - hh * 0.05}Q${hx - hw} ${hy - hh * 1.15} ${hx + hw * 0.2} ${hy - hh * 1.02}Q${hx + hw * 1.1} ${hy - hh * 0.9} ${hx + hw * 1.02} ${hy - hh * 0.1}Q${hx + hw * 0.5} ${hy - hh * 0.62} ${hx - hw * 1.02} ${hy - hh * 0.05}Z`} fill={hair} />
      {face === "back" ? (
        <path d={`M${[...headL, ...headR.slice().reverse()].map((p) => p.join(" ")).join("L")}Z`} fill={hair} />
      ) : (
        <>
      <ellipse cx={hx - hw * 1.0} cy={hy + hh * 0.05} rx={hw * 0.13} ry={hh * 0.2} fill={C.skin} />
      <ellipse cx={hx + hw * 1.0} cy={hy + hh * 0.05} rx={hw * 0.13} ry={hh * 0.2} fill={C.skinD} />
      <ellipse cx={hx - hw * 0.5} cy={hy + hh * 0.42} rx={hw * 0.2} ry={hh * 0.1} fill={C.burgL} opacity={0.12} />
      {[-1, 1].map((sd) => {
        const ex = hx + sd * hw * 0.42;
        const ol = eye(ex);
        const brow = face === "surprise" ? 0.5 : 0.36;
        return (
          <g key={sd}>
            {face === "closed" ? (
              <path d={`M${ex - ew} ${eyeY}Q${ex} ${eyeY + ew * 0.5} ${ex + ew} ${eyeY}`} fill="none" stroke="#1a0e08" strokeWidth={Math.max(1.2, h * 0.035)} />
            ) : (
              <>
                <path d={`M${ol.map((p) => p.join(" ")).join("L")}Z`} fill="#f6efe2" stroke="#1a0e08" strokeWidth={Math.max(1, h * 0.018)} />
                <circle cx={ex} cy={eyeY} r={ew * (face === "surprise" ? 0.32 : 0.42)} fill="#1a0e08" />
                <circle cx={ex - ew * 0.12} cy={eyeY - ew * 0.12} r={ew * 0.1} fill="#ffffff" />
              </>
            )}
            <path d={`M${ex - ew * 1.1} ${eyeY - hh * (brow - 0.06)}Q${ex} ${eyeY - hh * (brow + 0.06)} ${ex + ew * 1.1} ${eyeY - hh * (brow - 0.06)}`} fill="none" stroke={hair} strokeWidth={Math.max(1.2, h * 0.028)} strokeLinecap="round" />
          </g>
        );
      })}
      <path d={`M${hx + hw * 0.05} ${eyeY + hh * 0.08}L${hx - hw * 0.1} ${hy + hh * 0.38}Q${hx} ${hy + hh * 0.45} ${hx + hw * 0.12} ${hy + hh * 0.38}`} fill="none" stroke="#8a5238" strokeWidth={Math.max(1.2, h * 0.04)} />
      {face === "surprise" ? (
        <ellipse cx={hx} cy={hy + hh * 0.64} rx={hw * 0.15} ry={hh * 0.13} fill="#7a2a35" />
      ) : (
        <path d={`M${hx - hw * 0.22} ${hy + hh * 0.6}Q${hx} ${hy + hh * (face === "smile" ? 0.78 : 0.66)} ${hx + hw * 0.22} ${hy + hh * 0.6}`} fill="none" stroke="#7a2a35" strokeWidth={Math.max(1.2, h * 0.04)} />
      )}
        </>
      )}
      {hat === "pillbox" && (
        <g>
          <g transform={`translate(${hx + hw * 0.22} ${hy - hh * 0.78}) rotate(${(tilt * 180) / Math.PI})`}>
          <rect x={-hw * 0.62} y={-hh * 0.62} width={hw * 1.24} height={hh * 0.62} fill={mix(coat, "#c0304a", 0.4)} />
          <rect x={hw * 0.1} y={-hh * 0.62} width={hw * 0.52} height={hh * 0.62} fill={coat} />
          <ellipse cx={0} cy={-hh * 0.62} rx={hw * 0.62} ry={hh * 0.12} fill={mix(coat, "#e04a62", 0.5)} />
          <rect x={-hw * 0.62} y={-hh * 0.14} width={hw * 1.24} height={hh * 0.14} fill={C.gold1} />
          </g>
        </g>
      )}
      {hat === "cloche" && (
        <path d={`M${hx - hw * 1.15} ${hy - hh * 0.1}Q${hx - hw * 1.1} ${hy - hh * 1.35} ${hx} ${hy - hh * 1.3}Q${hx + hw * 1.1} ${hy - hh * 1.35} ${hx + hw * 1.15} ${hy - hh * 0.1}Z`} fill={coat} stroke={C.gold1} strokeWidth={Math.max(1, h * 0.04)} />
      )}
    </g>
  );
};
