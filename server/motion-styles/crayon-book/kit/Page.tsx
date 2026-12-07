// 页面：暖白粗纹纸 + 镜头 + 蜡笔附着滤镜 + 压纹 / 斑驳 / 暖暗角。
// 纸纹跟着纸走（随镜头平移缩放）；缩放时两个八度交叉淡入，纸纹颗粒在屏幕上保持约 1 像素。
import React from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import { BoilContext, Camera, PageContext, usePage } from "./context";
import { PAPER } from "./theme";

/** 纸纹的屏幕频率（最粗一个八度约 6.3 px，三个八度 6.3 / 3.1 / 1.6 px） */
const TOOTH_FREQ = 1 / 6.3;

/** 生成 result="tooth"（alpha = 纸纹高度 0..1）的滤镜原语 */
const Tooth: React.FC<{ S: number; scale?: number }> = ({ S, scale = 1 }) => {
  const l = Math.log2(Math.max(1e-3, S));
  const q = Math.pow(2, Math.floor(l));
  const fr = l - Math.floor(l);
  const fa = TOOTH_FREQ * q * scale;
  const toA = "0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0";
  return (
    <>
      <feTurbulence type="fractalNoise" baseFrequency={fa} numOctaves={3} seed={7} result="ta0" />
      <feColorMatrix in="ta0" type="matrix" values={toA} result="ta" />
      <feTurbulence type="fractalNoise" baseFrequency={fa * 2} numOctaves={3} seed={11} result="tb0" />
      <feColorMatrix in="tb0" type="matrix" values={toA} result="tb" />
      <feComposite in="ta" in2="tb" operator="arithmetic" k1={0} k2={1 - fr} k3={fr} k4={0} result="tm" />
      {/* 横向纤维（x/10, y/1.9） */}
      <feTurbulence type="fractalNoise" baseFrequency={`${0.1 * S} ${0.53 * S}`} numOctaves={1} seed={3} result="fb0" />
      <feColorMatrix in="fb0" type="matrix" values={toA} result="fb" />
      <feComposite in="tm" in2="fb" operator="arithmetic" k1={0} k2={0.78} k3={0.22} k4={0} result="tr" />
      {/* 对比：smoothstep(.16,.86) 的线性近似 */}
      <feComponentTransfer in="tr" result="tooth">
        <feFuncA type="linear" slope={2.3} intercept={-0.65} />
      </feComponentTransfer>
    </>
  );
};

type Region = { x: number; y: number; width: number; height: number };

/** 页面里用到的全部滤镜（蜡附着、纸压纹、水彩） */
export const CrayonDefs: React.FC<{ id: string; S: number; region: Region; washResist?: number }> = ({ id, S, region }) => {
  const reg = { filterUnits: "userSpaceOnUse" as const, primitiveUnits: "userSpaceOnUse" as const, colorInterpolationFilters: "sRGB" as const, ...region };
  return (
    <defs>
      {/* 蜡附着：tooth > 1 − 1.22·笔压（软边 ±0.07）的地方才粘上蜡 */}
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <filter id={`cb-wax-${id}`} {...reg}>
        <Tooth S={S} scale={0.62} />
        <feComposite in="SourceAlpha" in2="tooth" operator="arithmetic" k1={0} k2={1.22} k3={1} k4={-0.93} result="cov" />
        <feComponentTransfer in="cov" result="m">
          <feFuncA type="linear" slope={7} intercept={0} />
        </feComponentTransfer>
        <feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 40 0" result="solid" />
        <feComposite in="solid" in2="m" operator="in" />
      </filter>
      {/* 纸：左上来光的压纹 + 低频斑驳 ±2% */}
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <filter id={`cb-paper-${id}`} {...reg}>
        <Tooth S={S} />
        <feDiffuseLighting in="tooth" surfaceScale={1.3} diffuseConstant={1} lightingColor="#ffffff" result="lit">
          <feDistantLight azimuth={225} elevation={50} />
        </feDiffuseLighting>
        <feComponentTransfer in="lit" result="emb">
          <feFuncR type="linear" slope={0.3} intercept={0.77} />
          <feFuncG type="linear" slope={0.3} intercept={0.77} />
          <feFuncB type="linear" slope={0.3} intercept={0.78} />
        </feComponentTransfer>
        <feTurbulence type="fractalNoise" baseFrequency={0.0035} numOctaves={2} seed={5} result="mt0" />
        <feColorMatrix in="mt0" type="matrix" values="0.06 0 0 0 0.93  0.06 0 0 0 0.927  0.06 0 0 0 0.92  0 0 0 0 1" result="mt" />
        <feBlend in="emb" in2="mt" mode="multiply" />
      </filter>
      {/* 水彩：边缘积色 + 纸纹凹处沉淀 + 边缘轻微起伏 */}
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <filter id={`cb-wash-${id}`} {...reg}>
        <Tooth S={S} />
        <feTurbulence type="fractalNoise" baseFrequency={0.022} numOctaves={3} seed={9} result="wv" />
        <feDisplacementMap in="SourceGraphic" in2="wv" scale={22} xChannelSelector="R" yChannelSelector="G" result="src0" />
        <feGaussianBlur in="src0" stdDeviation={1.6} result="src" />
        <feColorMatrix in="src" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="A" />
        <feGaussianBlur in="A" stdDeviation={16} result="Ab" />
        <feComposite in="A" in2="Ab" operator="arithmetic" k1={0} k2={1} k3={-1} k4={0} result="edge" />
        <feComponentTransfer in="tooth" result="pits">
          <feFuncA type="linear" slope={-1} intercept={1} />
        </feComponentTransfer>
        <feComposite in="A" in2="pits" operator="arithmetic" k1={1} k2={0} k3={0} k4={0} result="gran" />
        <feComposite in="A" in2="edge" operator="arithmetic" k1={0} k2={0.78} k3={1.15} k4={0} result="d1" />
        <feComposite in="d1" in2="gran" operator="arithmetic" k1={0} k2={1} k3={0.22} k4={-0.04} result="d2" />
        {/* 晕开：低频的浓淡（水多的地方淡、颜料沉下去的地方浓） */}
        <feTurbulence type="fractalNoise" baseFrequency={0.0045} numOctaves={2} seed={21} result="bl0" />
        <feColorMatrix in="bl0" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  6 0 0 0 -2.5" result="bl" />
        <feComposite in="d2" in2="bl" operator="arithmetic" k1={0.6} k2={0.55} k3={0} k4={0} result="d3" />
        {/* 晕开的边上积一圈色（回渗的花边） */}
        <feGaussianBlur in="bl" stdDeviation={6} result="blb" />
        <feComposite in="bl" in2="blb" operator="arithmetic" k1={0} k2={1} k3={-1} k4={0} result="pe" />
        <feComposite in="pe" in2="A" operator="arithmetic" k1={1} k2={0} k3={0} k4={0} result="pea" />
        <feComposite in="d3" in2="pea" operator="arithmetic" k1={0} k2={1} k3={0.9} k4={0} result="dens" />
        <feColorMatrix in="src" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 60 0" result="col" />
        <feComposite in="col" in2="dens" operator="in" />
      </filter>
    </defs>
  );
};

export type CrayonPageProps = {
  /** 镜头（世界坐标）；默认 {x:960, y:540, s:1}：世界 1920×1080 正好一屏 */
  camera?: Camera;
  /** 暖暗角强度 0..1，默认 1（四角压暗约 25%、左右边 20%）；拉出到桌面时页面用 0 */
  vignette?: number;
  /** 纸压纹强度 0..1，默认 1 */
  emboss?: number;
  /** 同一画面里有两页（翻页、桌上的书）时，给每页不同的 id */
  id?: string;
  children?: React.ReactNode;
};

/** 一页纸。children 用世界坐标，放 <Layer>、<Wash> 等 */
export const CrayonPage: React.FC<CrayonPageProps> = ({ camera = { x: 960, y: 540, s: 1 }, vignette = 1, emboss = 1, id = "p", children }) => {
  const { width: W, height: H } = useVideoConfig();
  const k = Math.min(W, H) / 1080;
  const S = camera.s * k;
  const vx = camera.x - W / 2 / S, vy = camera.y - H / 2 / S, vw = W / S, vh = H / S;
  const region = { x: vx - vw * 0.05, y: vy - vh * 0.05, width: vw * 1.1, height: vh * 1.1 };
  return (
    <AbsoluteFill style={{ background: PAPER, overflow: "hidden" }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0 }}>
        <CrayonDefs id={id} S={S} region={region} />
        <defs>
          {/* 暖暗角【测】：亮度 = 1 − 0.22·vignette·r²，r² = (dx/(W/2))² + (dy/H)²：左右边中点 −20%、上下边中点 −5%、四角 −25% */}
          <radialGradient id={`cb-vig-${id}`} gradientUnits="userSpaceOnUse" cx={W / 2} cy={H / 2} r={W * 0.6} gradientTransform={`translate(${W / 2} ${H / 2}) scale(1 ${(2 * H) / W}) translate(${-W / 2} ${-H / 2})`}>
            {[0, 0.2, 0.4, 0.6, 0.8, 1].map((o) => {
              const r = o * 1.2;
              const f = 1 - 0.22 * vignette * r * r;
              return <stop key={o} offset={o} stopColor={`rgb(${Math.round(255 * f)}, ${Math.round(255 * (f - 0.012 * vignette * r * r))}, ${Math.round(255 * (f - 0.03 * vignette * r * r))})`} />;
            })}
          </radialGradient>
        </defs>
        <PageContext.Provider value={{ cam: camera, S, id }}>
          <g transform={`translate(${W / 2} ${H / 2}) scale(${S}) translate(${-camera.x} ${-camera.y})`}>
            {children}
            {emboss > 0 ? (
              // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
              <rect {...region} fill="#fff" filter={`url(#cb-paper-${id})`} style={{ mixBlendMode: "multiply" }} opacity={emboss} />
            ) : null}
          </g>
        </PageContext.Provider>
        {vignette > 0 ? <rect x={0} y={0} width={W} height={H} fill={`url(#cb-vig-${id})`} style={{ mixBlendMode: "multiply" }} /> : null}
      </svg>
    </AbsoluteFill>
  );
};

export type LayerProps = {
  /** 抖动倍数：角色 1、背景线 0.6、背景涂色 0（不抖） */
  boil?: number;
  /** 不走蜡附着（直接平涂）：只在特殊情况下用 */
  flat?: boolean;
  /** 整层透明度 */
  opacity?: number;
  /** 整层平移（世界坐标），给换画、跳动用 */
  dx?: number;
  dy?: number;
  children?: React.ReactNode;
};

/** 一层蜡笔：里面的线、涂色、字都按纸纹附着。后画的盖住先画的（Knock 垫白纸） */
export const Layer: React.FC<LayerProps> = ({ boil = 1, flat, opacity = 1, dx = 0, dy = 0, children }) => {
  const { id } = usePage();
  const parent = React.useContext(BoilContext);
  return (
    <BoilContext.Provider value={parent * boil}>
      {/* 平移放在滤镜里面：画移动了，纸纹不动 */}
      <g filter={flat ? undefined : `url(#cb-wax-${id})`} opacity={opacity}>
        <g transform={dx || dy ? `translate(${dx} ${dy})` : undefined}>{children}</g>
      </g>
    </BoilContext.Provider>
  );
};
