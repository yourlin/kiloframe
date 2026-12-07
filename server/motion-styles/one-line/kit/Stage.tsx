// 一笔画舞台：纸（云斑、纤维、纸齿、暗角）+ 墨线 + 停笔墨点 + 笔影。全部在一个 SVG 里，贴图锚定在纸面上随镜头走。
import React, { useId, useMemo } from "react";
import { AbsoluteFill, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { buildPath, headAt, posAt, Seg } from "./geom";
import { blotShapes, inkGeometry, InkPath, prepareInk } from "./ink";
import { Cam, camAt, CamKey, camMatrix, worldToScreen } from "./camera";
import { clamp, lerp, ss } from "./noise";
import { BASE, MIN_WIDTH_Z, PAPER, RGB, rgb, SHADOW, unitScale } from "./theme";

export type UseOneLineOptions = {
  /** 镜头时间轴偏移（秒）：t = 帧/fps + offset。一条长线拆成几镜时，每镜填自己的起点 */
  offset?: number;
  /** 强调色，默认红 */
  accent?: RGB;
  /** 直接指定镜头（覆盖关键帧），比如 fixedCam(...) */
  cam?: Cam | ((t: number) => Cam);
  /** 一次画出整条线（检查拉远揭示的整幅画用） */
  all?: boolean;
  /** 笔杆投影的方向（屏幕上从笔尖指向手），默认右下 [0.56, 0.83]；可随时间变化 */
  penDir?: [number, number] | ((t: number) => [number, number]);
};

export type OneLine = {
  t: number; W: number; H: number; P: InkPath; cam: Cam;
  M: (x: number, y: number) => [number, number];
  head: number; k: number; minK: number; unit: number;
  tip: [number, number]; penDir: [number, number];
  geo: ReturnType<typeof inkGeometry>; blots: ReturnType<typeof blotShapes>;
};

/** 一帧的一笔画状态：时间、路径、镜头、笔尖。segs、camera 写成模块级常量。 */
export const useOneLine = (segs: Seg[], camera: CamKey[], opts: UseOneLineOptions = {}): OneLine => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const t = frame / fps + (opts.offset ?? 0);
  const P = useMemo(() => prepareInk(buildPath(segs), opts.accent), [segs, opts.accent]);
  const cam = opts.cam ? (typeof opts.cam === "function" ? opts.cam(t) : opts.cam) : camAt(P, camera, t, W, H);
  const M = worldToScreen(cam, W, H);
  const unit = unitScale(W, H);
  const minK = BASE * MIN_WIDTH_Z * unit;
  const head = opts.all ? P.N - 1 : headAt(P, t);
  const geo = inkGeometry(P, t >= P.T[0] || opts.all ? head : 0, M, cam.k, W, H, minK);
  const blots = blotShapes(P, opts.all ? 1e9 : t, M, cam.k);
  const tip = M(...posAt(P, head));
  const pd = opts.penDir ? (typeof opts.penDir === "function" ? opts.penDir(t) : opts.penDir) : ([0.56, 0.83] as [number, number]);
  const l = Math.hypot(pd[0], pd[1]) || 1;
  return { t, W, H, P, cam, M, head, k: cam.k, minK, unit, tip, penDir: [pd[0] / l, pd[1] / l], geo, blots };
};

export type OneLineStageProps = {
  ol: OneLine;
  /** 画笔影（默认 true）。false = 笔已离开 */
  pen?: boolean;
  /** 笔抬起的程度 0～1（离纸：影子变远、没有接触点）；默认落笔前 0.8 秒内自动抬起 */
  lift?: number;
  /** 暗角强度，默认 0.13 */
  vignette?: number;
  /** 在墨线之上、纸齿之下再画的东西（屏幕坐标的 SVG 元素） */
  children?: React.ReactNode;
};

export const OneLineStage: React.FC<OneLineStageProps> = ({ ol, pen = true, lift, vignette = 0.13, children }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const { W, H, cam, geo, blots, P, t } = ol;
  const kz = 0.85 * cam.z; // 旧版的缩放刻度
  const fz = clamp((kz - 0.7) / 1.6); // 纤维随缩放淡出（拉远时太细会闪）
  const toothA = 0.32 * clamp((kz - 1.2) / 1.5);
  const halfDiag = Math.hypot(W, H) / 2;
  const autoLift = t < P.T[0] ? clamp((P.T[0] - t) / 0.8) : 0;
  const lf = lift ?? autoLift;
  const appear = clamp((t - P.T[0] + 0.85) / 0.6);
  const pat = (id: string, href: string, size: number, worldSize: number) => (
    <pattern id={id + uid} patternUnits="userSpaceOnUse" width={size} height={size} patternTransform={camMatrix(cam, W, H, worldSize / size)}>
      <image href={staticFile(href)} width={size} height={size} />
    </pattern>
  );
  return (
    <AbsoluteFill style={{ backgroundColor: rgb(PAPER) }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, isolation: "isolate" }}>
        <defs>
          {pat("mot", "one-line/mottle.png", 512, 1400)}
          {pat("fibA", "one-line/fiber.png", 1024, 260)}
          {pat("fibB", "one-line/fiber.png", 1024, 1100)}
          {pat("tooth", "one-line/tooth.png", 512, 90)}
          <filter id={"halo" + uid} x="-5%" y="-5%" width="110%" height="110%">
            <feGaussianBlur stdDeviation={Math.max(0.6, cam.k * 0.9)} />
          </filter>
          <filter id={"pen" + uid} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation={3 + 2.2 * cam.k} />
          </filter>
          <radialGradient id={"vig" + uid} gradientUnits="userSpaceOnUse" cx={W / 2} cy={H / 2} r={halfDiag * 1.03}>
            <stop offset={0.333} stopColor="rgb(90,70,50)" stopOpacity={0} />
            <stop offset={1} stopColor="rgb(90,70,50)" stopOpacity={vignette} />
          </radialGradient>
        </defs>
        {/* 纸 */}
        <rect width={W} height={H} fill={rgb(PAPER)} />
        <rect width={W} height={H} fill={`url(#mot${uid})`} opacity={0.55} style={{ mixBlendMode: "soft-light" }} />
        {fz > 0.01 && <rect width={W} height={H} fill={`url(#fibA${uid})`} opacity={0.85 * fz} style={{ mixBlendMode: "soft-light" }} />}
        <rect width={W} height={H} fill={`url(#fibB${uid})`} opacity={0.6 * (1 - fz) + 0.25} style={{ mixBlendMode: "soft-light" }} />
        {/* 墨：晕边（加宽、模糊、22%）→ 主体 → 飞白笔毫 → 积墨 */}
        <g opacity={0.22} filter={`url(#halo${uid})`}>
          {geo.halo.map((s, i) => <path key={i} d={s.d} fill={s.fill} />)}
        </g>
        {geo.core.map((s, i) => <path key={i} d={s.d} fill={s.fill} />)}
        {geo.strands.map((s, i) => <path key={i} d={s.d} fill={s.fill} />)}
        {geo.pools.map((s, i) => <path key={i} d={s.d} fill={s.fill} />)}
        {/* 停笔墨点：深色水线 */}
        {blots.map((b, i) => (
          <g key={i}>
            <radialGradient id={`bl${i}${uid}`} gradientUnits="userSpaceOnUse" cx={b.cx} cy={b.cy + b.R * 0.2} fx={b.cx} fy={b.cy + b.R * 0.2} r={b.R * 1.25}>
              <stop offset={0} stopColor="rgb(29,26,23)" stopOpacity={0.82} />
              <stop offset={0.7} stopColor="rgb(29,26,23)" stopOpacity={0.66} />
              <stop offset={0.9} stopColor="rgb(22,19,17)" stopOpacity={0.95} />
              <stop offset={1} stopColor="rgb(22,19,17)" stopOpacity={0.7} />
            </radialGradient>
            <path d={b.d} fill={`url(#bl${i}${uid})`} />
          </g>
        ))}
        {children}
        {/* 纸齿：近景时墨线里透出纸的颗粒 */}
        {toothA > 0.005 && <rect width={W} height={H} fill={`url(#tooth${uid})`} opacity={toothA} style={{ mixBlendMode: "screen" }} />}
        <rect width={W} height={H} fill={`url(#vig${uid})`} style={{ mixBlendMode: "multiply" }} />
        {pen && appear > 0 && <PenShadow ol={ol} lift={lf} alpha={appear} filterId={"pen" + uid} />}
      </svg>
    </AbsoluteFill>
  );
};

/** 笔杆投影：从笔尖朝 penDir 的柔和楔形（长 560k、宽 18k、15%），加笔尖接触的小墨点。笔本身从不画出来 */
const PenShadow: React.FC<{ ol: OneLine; lift: number; alpha: number; filterId: string }> = ({ ol, lift, alpha, filterId }) => {
  const [x, y] = ol.tip, [dx, dy] = ol.penDir, k = ol.k, L = 560 * k;
  const nx = -dy, ny = dx, w0 = 1.2 * k + 1.5, w1 = 18 * k;
  const off = (6 + lift * 70) * Math.max(1, k * 0.4);
  const d = `M${x + dx * off + nx * w0},${y + dy * off + ny * w0} L${x + dx * L + nx * w1},${y + dy * L + ny * w1} L${x + dx * L - nx * w1},${y + dy * L - ny * w1} L${x + dx * off - nx * w0},${y + dy * off - ny * w0}Z`;
  return (
    <g>
      <path d={d} fill={SHADOW} opacity={alpha * 0.15} filter={`url(#${filterId})`} />
      {lift < 0.01 && <circle cx={x} cy={y} r={Math.max(1.5, 1.05 * k)} fill="rgba(20,18,16,0.9)" />}
    </g>
  );
};

export type HandShadowProps = {
  /** 掌心位置（屏幕像素） */
  x: number; y: number;
  /** 手长（像素），大人约 400k，孩子约 230k */
  size: number;
  /** 手指指向（弧度，屏幕坐标） */
  angle: number;
  /** 透明度，原版 0.12～0.13 */
  alpha: number;
  /** 胖度 0～1（孩子 1） */
  chub?: number;
};

/** 手的投影（放在 OneLineStage 的 children 里）：掌心 + 四指 + 拇指一层合成，重叠处不会更深 */
export const HandShadow: React.FC<HandShadowProps> = ({ x, y, size: s, angle, alpha, chub = 0 }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  if (alpha <= 0.005) return null;
  const fw = s * (0.085 + chub * 0.03), fl = s * (0.36 - chub * 0.1);
  const fingers = [0, 1, 2, 3].map((i) => {
    const oy = (i - 1.5) * fw * 1.08, len = fl * (1 - Math.abs(i - 1.2) * 0.12), bend = 0.18 + i * 0.05;
    const rot = (bend * (oy > 0 ? 1 : 0.6) * 180) / Math.PI;
    return <rect key={i} transform={`translate(${s * 0.12} ${oy}) rotate(${rot})`} x={0} y={-fw / 2} width={len} height={fw} rx={fw / 2} />;
  });
  return (
    <g opacity={alpha} filter={`url(#hs${uid})`}>
      <filter id={"hs" + uid} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={s * 0.008 + 2.5} /></filter>
      <g transform={`translate(${x} ${y}) rotate(${(angle * 180) / Math.PI})`} fill={SHADOW}>
        <ellipse cx={-s * 0.12} cy={0} rx={s * 0.3} ry={s * (0.2 + chub * 0.03)} />
        <ellipse cx={-s * 0.55} cy={s * 0.02} rx={s * 0.34} ry={s * (0.13 + chub * 0.03)} />
        {fingers}
        <rect transform={`translate(${-s * 0.02} ${-s * 0.17}) rotate(${(-0.55 * 180) / Math.PI})`} x={0} y={-fw * 0.55} width={fl * 0.8} height={fw * 1.1} rx={fw * 0.55} />
      </g>
    </g>
  );
};

/** 把手影放在笔尖后方：dist 像素（沿 dir），返回 HandShadow 的 x、y、angle */
export const handBehindTip = (ol: OneLine, dir: [number, number], dist: number, turn = 0) => {
  const l = Math.hypot(dir[0], dir[1]) || 1, d: [number, number] = [dir[0] / l, dir[1] / l];
  return { x: ol.tip[0] + d[0] * dist, y: ol.tip[1] + d[1] * dist, angle: Math.atan2(-d[1], -d[0]) + turn };
};

/** 两个方向之间平滑转（交笔时笔影换方向） */
export const turnDir = (a: [number, number], b: [number, number], u: number): [number, number] => {
  const a0 = Math.atan2(a[1], a[0]), a1 = Math.atan2(b[1], b[0]), v = lerp(a0, a1, ss(u));
  return [Math.cos(v), Math.sin(v)];
};
