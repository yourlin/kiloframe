// 角色：一种身体造型给全体演员用（豆豆），靠体色 + 肚兜 + 一个头饰 + 名牌区分。
// 另有双子（两个半身豆豆）、人类、方头机器人。原点都在脚底中心，豆豆 1 倍时宽 160、身高 172。
import React from "react";
import { GRID, beatSq, dropY, heyAt, hitSq, hopY, lerp, nearestIn, useT, type Grid } from "./beat";
import { NameTag, heartPath } from "./ui";
import { GText } from "./text";
import { BODY, FONT, K, SO, type BodyName } from "./theme";

/** 头饰：天线小球、问号、闪电、月牙、爱心、云、嫩芽、画笔、贝雷帽、船长帽、毛绒耳朵、喷水 */
export type HeadMark =
  | "ball"
  | "q"
  | "bolt"
  | "moon"
  | "heart"
  | "cloud"
  | "sprout"
  | "brush"
  | "beret"
  | "captain"
  | "ears"
  | "spout"
  | "none";
/** 脸上的配件：面罩、胡子、彩点 */
export type FaceAcc = "mask" | "mustache" | "speckles" | null;

export type BeanPose = {
  /** 举手 0～1（0 = 垂手，1 = 双手高举喊） */
  hey?: number;
  /** 张嘴 */
  open?: boolean;
  /** 纵向挤压（hitSq / beatSq 的结果，1 = 不挤） */
  sq?: number;
  /** 身体倾斜（度） */
  lean?: number;
  /** 表情：x = 晕，up = 笑眯眼 */
  face?: "x" | "up" | null;
  blink?: boolean;
  /** 单独指定左右手角度（度，18 = 垂下，158 = 举起） */
  armL?: number;
  armR?: number;
};

export type BeanProps = BeanPose & {
  /** 体色预设名，或直接给颜色 */
  body?: BodyName;
  color?: string;
  belly?: string | null;
  head?: HeadMark;
  /** 天线小球的颜色（head = ball 时） */
  ball?: string;
  acc?: FaceAcc;
  /** 眼睛颜色：深色身体用白眼 */
  eyeFill?: string;
  /** 名牌（不给就没有） */
  name?: string;
  tagColor?: string;
  x?: number;
  y?: number;
  scale?: number;
};

/** 豆豆角色。所有状态由 props 决定（姿势按 t 算好再传进来） */
export const Bean: React.FC<BeanProps> = ({
  body = "mint",
  color,
  belly,
  head = "ball",
  ball = K.white,
  acc = null,
  eyeFill = K.ol,
  name,
  tagColor = K.ol,
  x = 0,
  y = 0,
  scale = 1,
  hey = 0,
  open = false,
  sq = 1,
  lean = 0,
  face = null,
  blink = false,
  armL,
  armR,
}) => {
  const col = color ?? BODY[body].color;
  const bel = belly === undefined ? (color ? null : BODY[body].belly) : belly;
  const aL = armL ?? lerp(18, 158, hey);
  const aR = armR ?? lerp(18, 158, hey);
  const lc = eyeFill === K.ol ? K.ol : K.white;
  const arm = (side: number, ang: number) => (
    <g transform={`translate(${side * 72} -98) rotate(${side < 0 ? ang : -ang})`}>
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <rect x={-14} y={-4} width={28} height={70} rx={14} fill={col} {...SO} />
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <circle cx={0} cy={70} r={17} fill={K.white} {...SO} strokeWidth={6} />
    </g>
  );
  const antennaStem = <line x1={0} y1={-172} x2={0} y2={-206} stroke={K.ol} strokeWidth={7} />;
  let top: React.ReactNode = null;
  if (head === "ears")
    top = (
      <>
        {[-22, 0, 22].map((cx, i) => (
          // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
          <circle key={i} cx={cx} cy={i === 1 ? -176 : -168} r={i === 1 ? 22 : 20} fill={K.white} {...SO} strokeWidth={6} />
        ))}
      </>
    );
  else if (head === "spout")
    top = (
      <path
        d="M 0 -172 C -6 -196 -30 -206 -40 -196 M 0 -172 C 6 -196 30 -206 40 -196 M 0 -172 L 0 -206"
        fill="none"
        stroke={K.sky}
        strokeWidth={10}
        strokeLinecap="round"
      />
    );
  else if (head === "beret")
    top = (
      <>
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        <ellipse cx={12} cy={-168} rx={74} ry={24} fill="#2B2F77" {...SO} transform="rotate(-12 12 -168)" />
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        <circle cx={16} cy={-196} r={9} fill="#2B2F77" {...SO} strokeWidth={5} />
      </>
    );
  else if (head === "captain")
    top = (
      <>
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        <path d="M -60 -150 C -60 -210 60 -210 60 -150 Z" fill={K.white} {...SO} />
        <path d="M -78 -150 L 78 -150 L 70 -134 L -70 -134 Z" fill={K.ol} />
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        <circle cx={0} cy={-176} r={10} fill={K.yellow} {...SO} strokeWidth={4} />
      </>
    );
  else if (head === "ball")
    top = (
      <>
        <line x1={0} y1={-172} x2={0} y2={-214} stroke={K.ol} strokeWidth={7} />
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        <circle cx={0} cy={-220} r={15} fill={ball} {...SO} strokeWidth={6} />
      </>
    );
  else if (head !== "none") {
    const mark: Record<string, React.ReactNode> = {
      q: <GText text="?" y={18} size={56} fill={K.yellow} sw={7} family={FONT.round} />,
      // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
      bolt: <path d="M 6 -26 L -14 4 L 0 4 L -6 28 L 16 -4 L 2 -4 Z" fill={K.yellow} {...SO} strokeWidth={5} />,
      // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
      moon: <path d="M 8 -22 A 22 22 0 1 0 8 22 A 16 16 0 1 1 8 -22 Z" fill={K.yellow} {...SO} strokeWidth={5} />,
      // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
      heart: <path d={heartPath(0.55)} fill={K.red} {...SO} strokeWidth={5} />,
      cloud: (
        <path
          d="M -26 10 C -40 10 -40 -10 -24 -10 C -24 -26 0 -30 6 -16 C 20 -24 34 -10 26 4 C 36 10 30 20 20 18 L -24 18 Z"
          fill={K.white}
          // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
          {...SO}
          strokeWidth={5}
        />
      ),
      sprout: (
        <>
          {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
          <path d="M 0 10 C -30 -4 -30 -24 -6 -20 Z" fill={K.green} {...SO} strokeWidth={5} />
          {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
          <path d="M 0 10 C 30 -4 30 -24 6 -20 Z" fill={K.green} {...SO} strokeWidth={5} />
        </>
      ),
      brush: (
        <>
          {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
          <rect x={-6} y={-30} width={12} height={40} fill={K.wood} {...SO} strokeWidth={4} />
          {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
          <path d="M -10 -30 C -10 -50 10 -50 10 -30 Z" fill={K.red} {...SO} strokeWidth={4} />
        </>
      ),
    };
    top = (
      <>
        {antennaStem}
        <g transform="translate(0 -222)">{mark[head]}</g>
      </>
    );
  }
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <g transform={`rotate(${lean}) scale(${1 / Math.sqrt(sq)} ${sq})`}>
        {arm(-1, aL)}
        {arm(1, aR)}
        {[-34, 34].map((fx) => (
          // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
          <ellipse key={fx} cx={fx} cy={-8} rx={30} ry={15} fill={col} {...SO} />
        ))}
        {head === "ears"
          ? [-1, 1].map((sx) => (
              <path
                key={sx}
                d={`M ${sx * 30} -160 C ${sx * 34} -230 ${sx * 60} -250 ${sx * 64} -210 C ${sx * 66} -180 ${sx * 56} -160 ${sx * 50} -150 Z`}
                fill={col}
                // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
                {...SO}
              />
            ))
          : null}
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        {head === "spout" ? <path d="M 70 -60 C 120 -70 140 -120 130 -150 C 110 -130 90 -120 76 -110 Z" fill={col} {...SO} /> : null}
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        <path d="M -80 -20 C -88 -112 -52 -172 0 -172 C 52 -172 88 -112 80 -20 C 72 -2 -72 -2 -80 -20 Z" fill={col} {...SO} />
        {bel ? <ellipse cx={0} cy={-48} rx={44} ry={32} fill={bel} /> : null}
        {acc === "speckles"
          ? Array.from({ length: 22 }, (_, i) => {
              const a = (i * 137.5 * Math.PI) / 180;
              const r = 18 + ((i * 29) % 50);
              return (
                <circle
                  key={i}
                  cx={Math.cos(a) * r}
                  cy={-90 + Math.sin(a) * r * 0.9}
                  r={3 + (i % 4)}
                  fill={[K.pink, K.yellow, K.lime, K.white][i % 4]}
                />
              );
            })
          : null}
        {acc === "mask" ? <path d="M -70 -128 Q 0 -146 70 -128 L 66 -96 Q 0 -110 -66 -96 Z" fill={K.ol} /> : null}
        {top}
        {!face && !blink ? (
          <g>
            {[-28, 28].map((ex) => (
              <g key={ex}>
                <ellipse cx={ex} cy={-112} rx={11} ry={16} fill={eyeFill} />
                <circle cx={ex + 4} cy={-118} r={4} fill={eyeFill === K.ol ? K.white : K.ol} />
              </g>
            ))}
          </g>
        ) : null}
        {face === "x" ? (
          <path
            d="M -40 -124 L -16 -100 M -16 -124 L -40 -100 M 16 -124 L 40 -100 M 40 -124 L 16 -100"
            stroke={lc}
            strokeWidth={7}
            strokeLinecap="round"
          />
        ) : null}
        {face === "up" || (blink && !face) ? (
          <path d="M -40 -108 Q -28 -124 -16 -108 M 16 -108 Q 28 -124 40 -108" stroke={lc} strokeWidth={7} fill="none" strokeLinecap="round" />
        ) : null}
        {acc === "mustache" ? (
          <path
            d="M 0 -92 C -14 -104 -34 -96 -46 -110 C -48 -98 -30 -84 0 -88 C 30 -84 48 -98 46 -110 C 34 -96 14 -104 0 -92 Z"
            fill={K.ol}
          />
        ) : null}
        {[-54, 54].map((cx) => (
          <ellipse key={cx} cx={cx} cy={-86} rx={14} ry={8} fill={K.pink} opacity={0.85} />
        ))}
        {open ? (
          <g>
            <ellipse cx={0} cy={-74} rx={17} ry={19} fill={K.ol} stroke={lc === K.white ? K.white : "none"} strokeWidth={3} />
            <ellipse cx={0} cy={-64} rx={10} ry={7} fill={K.red} />
          </g>
        ) : (
          <path d="M -14 -80 Q 0 -68 14 -80" fill="none" stroke={lc} strokeWidth={6} strokeLinecap="round" />
        )}
      </g>
      {name ? <NameTag name={name} color={tagColor} /> : null}
    </g>
  );
};

/** 双子：两个 0.72 倍的豆豆并肩，共用一个名牌；姿势同步，倾斜相反 */
export const Twins: React.FC<
  BeanPose & { colors?: [string, string]; name?: string; x?: number; y?: number; scale?: number }
> = ({ colors = ["#4E7CF6", "#9B6CF0"], name, x = 0, y = 0, scale = 1, lean = 0, ...pose }) => (
  <g transform={`translate(${x} ${y}) scale(${scale})`}>
    {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
    <Bean color={colors[0]} head="ball" ball={K.yellow} x={-52} scale={0.72} lean={lean} {...pose} />
    {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
    <Bean color={colors[1]} head="ball" ball={K.yellow} x={52} scale={0.72} lean={-lean} {...pose} />
    {name ? <NameTag name={name} /> : null}
  </g>
);

export type HumanProps = {
  shirt?: string;
  hair?: string;
  glasses?: boolean;
  open?: boolean;
  sweat?: boolean;
  /** 手臂：从肩 (x1,y1) 伸到手 (x2,y2)，相对脚底原点；不给就不画手臂 */
  arm?: [number, number, number, number];
  sq?: number;
  x?: number;
  y?: number;
  scale?: number;
};

/** 卡通人类：V 领上衣 + 圆头 + 发帽 + 可选圆框眼镜 + 汗滴。和豆豆同一套画法 */
export const Human: React.FC<HumanProps> = ({
  shirt = "#6C8EF5",
  hair = K.ol,
  glasses = true,
  open = false,
  sweat = false,
  arm,
  sq = 1,
  x = 0,
  y = 0,
  scale = 1,
}) => (
  <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <g transform={`scale(${1 / Math.sqrt(sq)} ${sq})`}>
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <path d="M -86 0 C -96 -100 -64 -160 0 -160 C 64 -160 96 -100 86 0 Z" fill={shirt} {...SO} />
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <path d="M -30 -160 L 0 -110 L 30 -160" fill={K.white} {...SO} strokeWidth={6} />
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <circle cx={0} cy={-232} r={76} fill={K.skin} {...SO} />
      <path d="M -78 -236 C -84 -320 84 -320 78 -236 C 50 -270 -40 -276 -78 -236 Z" fill={hair} />
      {glasses ? (
        <g fill="none" stroke={K.ol} strokeWidth={6}>
          <circle cx={-28} cy={-232} r={20} />
          <circle cx={28} cy={-232} r={20} />
          <line x1={-8} y1={-232} x2={8} y2={-232} />
        </g>
      ) : null}
      {[-28, 28].map((ex) => (
        <circle key={ex} cx={ex} cy={-232} r={7} fill={K.ol} />
      ))}
      {open ? (
        <ellipse cx={0} cy={-190} rx={14} ry={18} fill={K.ol} />
      ) : (
        <path d="M -14 -196 Q 0 -188 14 -196" fill="none" stroke={K.ol} strokeWidth={6} strokeLinecap="round" />
      )}
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      {sweat ? <path d="M 70 -280 q -14 22 0 30 q 14 -8 0 -30 Z" fill={K.sky} {...SO} strokeWidth={4} /> : null}
    </g>
    {arm ? (
      <g>
        <line x1={arm[0]} y1={arm[1]} x2={arm[2]} y2={arm[3]} stroke={K.ol} strokeWidth={44} strokeLinecap="round" />
        <line x1={arm[0]} y1={arm[1]} x2={arm[2]} y2={arm[3]} stroke={shirt} strokeWidth={30} strokeLinecap="round" />
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        <circle cx={arm[2]} cy={arm[3]} r={22} fill={K.skin} {...SO} strokeWidth={6} />
      </g>
    ) : null}
  </g>
);

export type RobotProps = {
  /** 机身色 */
  color?: string;
  /** 屏幕脸的颜色 */
  face?: string;
  /** 胸口三颗灯里亮了几颗（0～3） */
  lights?: number;
  /** 张嘴（屏幕上的嘴变高） */
  open?: boolean;
  /** 头顶灯泡颜色 */
  bulb?: string;
  /** 胸牌上的字（≤3 字） */
  label?: string;
  sq?: number;
  x?: number;
  y?: number;
  scale?: number;
};

/** 方头机器人：老机器、老年代的东西用更方的轮廓（身高约 430） */
export const Robot: React.FC<RobotProps> = ({
  color = K.dblue,
  face = K.lime,
  lights = 3,
  open = false,
  bulb = K.red,
  label,
  sq = 1,
  x = 0,
  y = 0,
  scale = 1,
}) => (
  <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <g transform={`scale(${1 / Math.sqrt(sq)} ${sq})`}>
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <rect x={-100} y={-200} width={200} height={200} rx={26} fill={color} {...SO} />
      {[0, 1, 2].map((i) => (
        // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
        <circle key={i} cx={-40 + i * 40} cy={-120} r={12} fill={i < lights ? K.yellow : "#5A6275"} {...SO} strokeWidth={5} />
      ))}
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <rect x={-60} y={-70} width={120} height={34} rx={8} fill="#1E3F8F" {...SO} strokeWidth={5} />
      {label ? <GText text={label} y={-44} size={24} fill={K.lime} stroke="none" /> : null}
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <rect x={-120} y={-380} width={240} height={170} rx={28} fill="#DDE3EE" {...SO} />
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <rect x={-96} y={-360} width={192} height={126} rx={16} fill="#16233F" {...SO} strokeWidth={5} />
      <g fill={face}>
        <rect x={-60} y={-330} width={30} height={30} />
        <rect x={30} y={-330} width={30} height={30} />
        <rect x={-40} y={open ? -284 : -276} width={80} height={open ? 28 : 12} />
      </g>
      <line x1={0} y1={-380} x2={0} y2={-420} stroke={K.ol} strokeWidth={7} />
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <circle cx={0} cy={-428} r={14} fill={bulb} {...SO} strokeWidth={6} />
    </g>
  </g>
);

export type ContestantProps = Omit<BeanProps, keyof BeanPose | "x" | "y"> & {
  x: number;
  /** 站的高度（脚底），默认地面 */
  y: number;
  /** 从天而降落地的时间（秒）；不给 = 一开始就站着 */
  enterAt?: number;
  /** 掉落高度（像素） */
  dropH?: number;
  /** 每拍小跳高度（像素） */
  hop?: number;
  /** 跳的相位：0 = 正拍，0.5 = 反拍（相邻角色错开） */
  phase?: number;
  /** 被打中的拍点（挤压） */
  hits?: number[];
  /** 喊的拍点（举手 + 张嘴半拍） */
  shouts?: number[];
  /** 其他姿势覆盖 */
  pose?: BeanPose;
  grid?: Grid;
};

/** 自带节拍表演的豆豆：掉落入场、每拍小跳、重拍小挤压、被打挤压、喊时举手张嘴 */
export const Contestant: React.FC<ContestantProps> = ({
  x,
  y,
  enterAt,
  dropH = 700,
  hop = 20,
  phase = 0,
  hits = [],
  shouts = [],
  pose = {},
  grid = GRID,
  ...look
}) => {
  const t = useT();
  const yy = enterAt === undefined ? y : dropY(t, enterAt, y, dropH, 0.3);
  if (yy === null) return null;
  const landed = enterAt === undefined || t >= enterAt;
  const hy = landed ? hopY(t + phase * grid.B, hop, grid) : 0;
  const hs = [...(enterAt !== undefined ? [enterAt] : []), ...hits];
  const sq = hitSq(t, nearestIn(hs, t, 0, 0.35), 0.3) * beatSq(t, grid);
  const shouting = heyAt(shouts, t);
  // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
  return <Bean x={x} y={yy + hy} sq={sq} hey={shouting ? 1 : 0} open={shouting} {...pose} {...look} />;
};
