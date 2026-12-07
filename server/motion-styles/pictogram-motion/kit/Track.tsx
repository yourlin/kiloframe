// 长镜头：一列"站"沿跑道排开，每站相隔一屏；相机匀速漂移（42 px/s），每到切点甩一整屏（ioExp，切点前 0.14 s → 后 0.24 s）。
// 远景两行 2 倍大的纹样格按不同视差滚动（0.28 / 0.42）；跑道上有米白分道线和滚动的刻度，规格字斜刷在跑道上。
// 长镜头里没有转场：甩镜就是转场。甩镜时铺 4 层拖影（快门 1/120 s 内相机走过的距离）每层边缘锐利、像多重曝光，近似旧版的子帧平均运动模糊。
import React from "react";
import { AbsoluteFill } from "remotion";
import { BPM, E, inv, lerp, rng, useBeat } from "./motion";
import { colorsFor, CREAM, Hue, mix, PAL, rgba, useGrid } from "./theme";
import { motif, MOTIF_KINDS } from "./Pattern";
import { PictoStage } from "./Stage";
import { PoseDef } from "./Figure";
import { TextBlock } from "./Type";

export type Station = {
  title: string;
  second?: string;
  third?: string;
  meta?: string;
  pose: string | PoseDef;
  /** 斜刷在跑道上的规格字，如 "100M"、"3 KM" */
  spec?: string;
  /** 跑道刻度额外滚动的速度 0～1（跑步类 1，走路 0.35，静止动作 0.15） */
  run?: number;
};

export const T_WHIP_OUT = 0.14;
export const T_WHIP_IN = 0.24;

export const TrackTake: React.FC<{ stations: Station[]; beatsEach?: number; hue?: Hue; bpm?: number; drift?: number }> = ({ stations, beatsEach = 4, hue = PAL.red, bpm = BPM, drift = 42 }) => {
  const { t } = useBeat(bpm);
  const { W, H, k } = useGrid();
  const dur = (beatsEach * 60) / bpm;
  const TV = drift * k;
  const camAt = (tt: number) => {
    let c = TV * tt;
    for (let i = 1; i < stations.length; i++) c += W * E.ioExp(inv(i * dur - T_WHIP_OUT, i * dur + T_WHIP_IN, tt));
    return c;
  };
  const cam = camAt(t);
  const vel = (camAt(t + 1 / 60) - camAt(t - 1 / 60)) * 30; // px/s
  const ci = Math.min(stations.length - 1, Math.max(0, Math.floor(t / dur + 1e-6)));
  const stationX = (i: number) => TV * (i * dur + dur / 2) + i * W;
  const ty = H - 300 * k;
  const T = hue.t.map((c) => mix(hue.t[2], c, 0.5));
  // 远景两行大格
  const rowsBg = [
    { y: -80 * k, S: 360 * k, par: 0.28 },
    { y: 280 * k, S: 360 * k, par: 0.42 },
  ];
  const bgCells: React.ReactNode[] = [];
  rowsBg.forEach((R, ri) => {
    const off = cam * R.par;
    const i0 = Math.floor(off / R.S) - 1;
    for (let i = i0; i < i0 + Math.ceil(W / R.S) + 3; i++) {
      const r = rng(i * 131 + ri * 7 + 5);
      const pick = () => T[Math.floor(r() * 5)];
      const a = pick();
      let b = pick();
      while (b === a) b = pick();
      bgCells.push(motif(Math.floor(r() * MOTIF_KINDS), Math.round(i * R.S - off), R.y, R.S, [a, b, pick(), T[4]], r, `trk${ri}x${i < 0 ? "n" + -i : i}`));
    }
  });
  const lanes = [0, 44, 98, 162, 236, 320].map((v) => v * k);
  const st = stations[ci];
  const run = st.run ?? 0.15;
  const roll = cam + t * 900 * k * run;
  const dashes: React.ReactNode[] = [];
  for (let li = 0; li < lanes.length - 1; li++) {
    const y = ty + lanes[li] + 3 * k, h = lanes[li + 1] - lanes[li] - 3 * k;
    const sp = (260 + li * 70) * k;
    let n = 0;
    for (let x = -((roll * (1 + li * 0.18)) % sp); x < W; x += sp) dashes.push(<rect key={`${li}-${n++}`} x={x} y={y + h * 0.42} width={(56 + li * 10) * k} height={Math.max(3 * k, h * 0.12)} fill={rgba(CREAM, 0.28)} />);
  }
  const C = colorsFor(hue, hue.t[0]);
  const station = (i: number, camV: number, alpha: number, key: string) => {
    const s = stations[i];
    const ox = stationX(i) - camV;
    if (ox < -W * 1.2 || ox > W * 1.2) return null;
    const lk = t - i * dur;
    return (
      <AbsoluteFill key={key} style={{ opacity: alpha }}>
        <div style={{ position: "absolute", left: ox + 820 * k, top: H - 20 * k - 0.88 * 150 * k, fontWeight: 900, fontSize: 150 * k, lineHeight: 1, letterSpacing: -4 * k, color: rgba(CREAM, 0.12), transform: "skewX(19deg)", transformOrigin: "left bottom", whiteSpace: "nowrap" }}>
          {s.spec ?? ""}
        </div>
        <PictoStage pose={s.pose} u={Math.max(0, lk) / ((60 / bpm))} C={C} x={ox + 1250 * k} y={ty + 10 * k - 0.46 * 480 * k} U={480 * k} asm={E.o3(inv(0, 0.45, lk))} mask={{ x0: ox + 900 * k, f: 120 * k }} />
        {lk > -0.3 ? <TextBlock title={s.title} second={s.second} third={s.third} meta={s.meta} x={ox + 130 * k} y={420 * k} lt={Math.max(0, lk)} fg={hue.fg} maxW={820} titlePx={160} secondPx={88} /> : null}
      </AbsoluteFill>
    );
  };
  const suns: React.ReactNode[] = [];
  const layers: React.ReactNode[] = [];
  for (let i = Math.max(0, ci - 1); i <= Math.min(stations.length - 1, ci + 1); i++) {
    const x = stationX(i) - cam + 1250 * k;
    if (x > -600 * k && x < W + 600 * k) suns.push(<circle key={i} cx={x} cy={ty - 60 * k} r={330 * k * lerp(0.9, 1, E.o5(inv(-0.1, 0.6, t - i * dur)))} fill={hue.t[0]} />);
    // 快门 1/120 s 内相机走过的距离：拖影铺满这段（硬边多重曝光）
    const d = vel / 120;
    if (Math.abs(d) > 6 * k) for (let g = 4; g >= 1; g--) layers.push(station(i, cam - (d * g) / 4, 0.25, `g${i}-${g}`));
    layers.push(station(i, cam, 1, `s${i}`));
  }
  return (
    <AbsoluteFill style={{ background: hue.t[2] }}>
      <AbsoluteFill>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        {bgCells}
        {suns}
        <rect x={0} y={ty} width={W} height={H - ty} fill={hue.deep} />
        {lanes.map((y, i) => (
          <rect key={i} x={0} y={ty + y} width={W} height={3 * k} fill={rgba(CREAM, 0.5)} />
        ))}
        {dashes}
      </svg>
      {layers}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
