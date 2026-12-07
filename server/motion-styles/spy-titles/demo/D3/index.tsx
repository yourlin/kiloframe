// 示范 D3（6 秒）：车顶跃起 → 图形匹配蒙太奇（车轮 → 轮盘 → 瞳孔，圆心和大小不变，每 1.5 拍一切）
// → 巨大月亮前的剪影抓住钥匙 → 画面沿斜线切条碎裂，片名字形沿同一斜线飞入、落在连续的十六分音符上，钥匙孔亮起。
import React from "react";
import {
  SpyShot, Camera, Ground, TrainSet, trainLayout, Agent, Key, Wheel, Roulette, Eye, Moon, Skyline, Piece, Shatter,
  CutTitle, titleRow, CutLine, layoutLine, POSE, runPose, C, DIR, EASE, seg, mix, tempo, twos, rough, rectP, useShotTime, useStage,
} from "../../kit/spy-titles";

const TM = tempo(132);
const CUT = { wheel: TM.B(1, 4), roulette: TM.B(2, 3) - TM.beat * 0.5, eye: TM.B(2, 3) + TM.beat, moon: TM.B(3, 1), shatter: TM.B(3, 3) };
const TITLE0 = CUT.shatter + 0.15;

const Leap: React.FC<{ t: number }> = ({ t }) => {
  const { H, u } = useStage();
  const t2 = twos(t);
  const size = 380 * u, base = H * 0.75;
  const { cars, top } = trainLayout(["MUSIC", "BY", "THE", "SAMPLER"], size);
  const q = seg(t2, 0, 1.0);
  const ax = mix(cars[2].x1 - 120 * u, cars[3].x + 160 * u, q);
  const ay = top(base) - Math.sin(Math.min(1, q) * Math.PI) * 230 * u;
  const pose = q < 1 ? (q > 0.85 ? POSE.reach : POSE.leap) : runPose(((t2 - 1) / (TM.beat * 2)) % 1);
  return (
    <Camera cx={mix(cars[2].x1, cars[3].x + 230 * u, EASE.smooth(seg(t, 0, 1.3)))} cy={base - H * 0.48} s={1}>
      <TrainSet words={["MUSIC", "BY", "THE", "SAMPLER"]} size={size} base={base} scroll={(twos(t) + 3) * 900 * u} t={t2} />
      <Agent x={ax} y={ay} s={0.74 * u} pose={pose} />
    </Camera>
  );
};

/** 图形匹配：三个圆共用同一圆心和半径 */
const useMatch = () => {
  const { W, H, u } = useStage();
  return { x: W * 0.5, y: H * 0.58, r: 255 * u };
};

const MoonScene: React.FC<{ t: number }> = ({ t }) => {
  const { W, H, u } = useStage();
  const t2 = twos(t);
  const ledge = H * 0.8;
  const q = seg(t2, CUT.moon, CUT.moon + 0.75);
  const ax = mix(W * 0.3, W * 0.52, q);
  const ay = ledge - Math.sin(q * Math.PI) * 120 * u;
  const caught = q > 0.62;
  // 钥匙从右上沿斜线落下，被抓住后跟着手走
  const kp = EASE.in(seg(t2, CUT.moon, CUT.moon + 0.5));
  const kx = caught ? ax + 24 * u : W * 0.5 + 60 * u + DIR[0] * (1 - kp) * 700 * u;
  const ky = caught ? ay - 650 * u : H * 0.22 + DIR[1] * (1 - kp) * 700 * u;
  return (
    <>
      <Moon x={W * 0.5} y={H * 0.42} r={360 * u} />
      <Skyline base={ledge + 30 * u} h0={120 * u} hv={200 * u} x0={-100} x1={W + 100} />
      <Piece poly={rough(rectP(-100, ledge, W + 200, 26 * u), 1220, 1.6, 14)} fill={C.paper} gap={3} />
      <Piece poly={rough(rectP(-100, ledge + 26 * u, W + 200, H), 1221, 1.6, 14)} fill={C.hot} gap={3} />
      <Agent x={ax} y={ay} s={0.95 * u} pose={caught ? POSE.reach : POSE.leap} />
      <Key x={kx} y={ky} s={0.9 * u} rot={caught ? 0.2 : -0.6} />
    </>
  );
};

const Title: React.FC<{ t: number }> = ({ t }) => {
  const { W, H, u } = useStage();
  const h = 250 * u;
  const w = 1265 * u, x0 = (W - w) / 2, y0 = (H - 2.58 * h) / 2;
  const glyphs = [
    ...titleRow("THE", x0, y0, h * 0.36, 500),
    ...titleRow("VELVET", x0, y0 + h * 0.46, h, 510),
    ...titleRow("CIPHER", x0 + h * 0.9, y0 + h * 1.58, h, 520, { 1: 44 }),
  ];
  const lock = 10; // CIPHER 的 I
  const n16 = TM.beat / 6; // 十六分音符三连音：15 个字一拍半落完
  const keyIn = TITLE0 + glyphs.length * n16 + 0.05;
  return (
    <>
      {/* 淡淡的斜线底纹：热色细条 */}
      {Array.from({ length: 30 }).map((_, i) => {
        const bx = i * 150 * u - 600 * u, tn = Math.tan(Math.PI / 6) * H * 1.3;
        return <Piece key={i} poly={rough([[bx, -100], [bx + 3, -100], [bx + 3 - tn, H + 100], [bx - tn, H + 100]], 800 + i, 0.4, 30)} fill={C.hot} opacity={0.22} gap={0} shadow={false} />;
      })}
      <CutTitle
        glyphs={glyphs}
        col={C.ink}
        lock={lock}
        lockHole={twos(t) >= keyIn ? C.warm : C.hot}
        each={(_, i) => {
          const tl = TITLE0 + i * n16;
          if (t < tl - 0.25) return { hide: true };
          const p = EASE.out(seg(t, tl - 0.25, tl));
          const sd = i % 2 ? 1 : -1;
          return { dx: DIR[0] * sd * (1 - p) * 1600 * u, dy: DIR[1] * sd * (1 - p) * 1600 * u };
        }}
      />
    </>
  );
};

const D3: React.FC = () => {
  const { t } = useShotTime();
  const m = useMatch();
  const { u } = useStage();
  const t2 = twos(t);
  if (t < CUT.wheel) return <SpyShot ground={C.hot}><Leap t={t} /></SpyShot>;
  if (t < CUT.roulette)
    return (
      <SpyShot ground={C.hot}>
        <Piece poly={rough(rectP(-20, m.y + m.r - 8, 4000, 20), 750, 1, 14)} fill={C.paper} gap={0} shadow={false} />
        <Ground color={C.ink}><Piece poly={rough(rectP(-20, m.y + m.r + 12, 4000, 900), 751, 1.4, 14)} fill={C.ink} gap={0} shadow={false} /></Ground>
        <Wheel x={m.x} y={m.y} r={m.r} spin={-Math.floor(t * 12) / 12 * 9} />
      </SpyShot>
    );
  if (t < CUT.eye)
    return (
      <SpyShot ground={C.hot}>
        {/* 字母 O 的位置就是轮盘：单词在圆两边留出 2.2 倍半径的空 */}
        <CutLine text="THE C" x={m.x - m.r * 1.12} y={m.y + layoutLine("C", 230 * u).cap / 2} size={230 * u} col={C.paper} seed={72} anchor="end" />
        <CutLine text="URIER" x={m.x + m.r * 1.12} y={m.y + layoutLine("C", 230 * u).cap / 2} size={230 * u} col={C.paper} seed={73} />
        <Roulette x={m.x} y={m.y} r={m.r} spin={t2 * 3} ball={-t2 * 7} />
      </SpyShot>
    );
  if (t < CUT.moon)
    return (
      <SpyShot ground={C.ink}>
        <Eye x={m.x} y={m.y} r={m.r} pupil={mix(m.r * 0.32, m.r * 0.18, EASE.out(seg(t2, CUT.eye, CUT.eye + 0.4)))} />
      </SpyShot>
    );
  return (
    <SpyShot ground={t < CUT.shatter ? C.ink : C.paper}>
      {t >= CUT.shatter && <Title t={t} />}
      <Shatter p={t < CUT.shatter ? 0 : seg(t, CUT.shatter, CUT.shatter + 0.55)}>
        <rect x={-50} y={-50} width={4000} height={3000} fill={C.ink} />
        <Ground color={C.ink}><MoonScene t={Math.min(t, CUT.shatter)} /></Ground>
      </Shatter>
    </SpyShot>
  );
};
export default D3;
