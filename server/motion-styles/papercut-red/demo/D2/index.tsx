// 示范 D2（讲解类）：夜里的窗前。剪纸人举起一张红纸 → 团花"啪"地贴上窗 → 窗花背光点亮，纹样投到地上。
import React from "react";
import {
  PaperShot, PaperSvg, Piece, Add, Lattice, CutFigure, POSES, BacklitRosette, ProjectedPattern, NightLight, Tuanhua,
  PunchedSnow, FAMILY, PAL, EASE, seg, step12, pop, rectD, toD, Pl, usePaperTime, useU, Face,
} from "../../kit/papercut-red";

export default function D2() {
  const { t } = usePaperTime();
  const { W, H, u, portrait } = useU();
  const ts = step12(t); // 人物一秒 12 步
  // 窗：横屏在右，竖屏在上
  const wx = portrait ? W * 0.12 : W * 0.5, wy = portrait ? H * 0.12 : H * 0.1;
  const ww = portrait ? W * 0.76 : W * 0.42, wh = portrait ? W * 0.76 : H * 0.62;
  const cx = wx + ww / 2, cy = wy + wh / 2, rr = Math.min(ww, wh) * 0.36;
  const TPASTE = 2.6, TLIGHT = 3.4;
  const pasted = pop(t, TPASTE, 1.15);
  const I = EASE.out(seg(t, TLIGHT, TLIGHT + 0.5));
  const face: Face = ts < 1.0 ? "surprise" : ts < 4.2 ? "determined" : "smile";
  const pose = ts < 0.9 ? POSES.stand : ts < 2.4 ? POSES.point : ts < 4.2 ? POSES.stand : { ...POSES.point, sh1: -112, el1: -12, neck: -6 };
  const fx = portrait ? W * 0.3 : W * 0.22, fy = portrait ? H * 0.74 : H * 0.72, fs = (portrait ? 1.2 : 1.45) * u;
  // 举起的红纸（剪纸前的整张）
  const sheetUp = ts >= 0.9 && ts < 2.5;
  const sill = toD(Pl([[0, 0], [W, 0], [W, H * 0.3], [0, H * 0.3]], true, 0.6, 3));
  return (
    <PaperShot ground="indigo">
      <PaperSvg>
        {/* 窗外：墨色夜空 + 打孔雪 */}
        <rect x={wx} y={wy} width={ww} height={wh} fill={FAMILY.night.sky} />
        <PunchedSnow t={t} n={50} fall={60} area={[wx, wy, ww, wh]} size={0.8} />
        {pasted ? (I > 0 ? <BacklitRosette x={cx} y={cy} r={rr} I={I} part="window" /> : null) : null}
        {pasted && I < 1 ? <g opacity={1 - I}><Tuanhua x={cx} y={cy} r={rr * pasted} /></g> : null}
        <Lattice x={wx} y={wy} w={ww} h={wh} n={3} m={3} color={FAMILY.night.near} />
        {/* 窗台 */}
        <Piece box={[-4, -4, W + 4, H * 0.3 + 4]} color={FAMILY.night.mid} transform={`translate(0 ${H * 0.8})`} seed={8}>
          <Add d={sill} />
        </Piece>
        {sheetUp ? (
          <Piece box={[-2, -2, 232 * fs, 232 * fs]} color={PAL.red} z={2} transform={`translate(${fx + 120 * fs} ${fy - 330 * fs}) rotate(-6)`} seed={31}>
            <Add d={rectD(0, 0, 230 * fs, 230 * fs)} />
          </Piece>
        ) : null}
        <CutFigure x={fx} y={fy} s={fs} pose={pose} face={face} />
      </PaperSvg>
      <NightLight pools={I > 0 ? [{ x: cx, y: cy, r: rr * 3.2, a: I }, { x: cx, y: H * 0.9, r: rr * 2, a: 0.6 * I }] : []} />
      <PaperSvg>
        {I > 0 ? (
          <>
            <ProjectedPattern x={cx} y={cy} r={rr} tx={W * 0.5} ty={H * 0.9} squash={[1.25, 0, -0.9, 0.3]} a={0.55 * I} />
            <BacklitRosette x={cx} y={cy} r={rr} I={I} bloom={1} rays={0.5} part="glow" />
          </>
        ) : null}
      </PaperSvg>
    </PaperShot>
  );
}
