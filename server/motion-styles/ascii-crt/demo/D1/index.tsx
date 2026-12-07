// 示范 D1：开机 → 巨大光标眨三下 → 片名像文件名一样一个字一个字打出 → 拉远成 80 列开机日志的第一行 → 日志 12 ms/字刷出。
import React from "react";
import { useVideoConfig } from "remotion";
import {
  blink,
  centeredView,
  CrtScreen,
  EASE,
  flash,
  gridView,
  leader,
  lerp,
  lerpLog,
  powerExpo,
  powerOn,
  roller,
  seg,
  Term,
  TYPE,
  typedN,
} from "../../kit/ascii-crt";

const TITLE = "TRANQUILITY.LOG";
const SUB = "UNIT 7 / LUNAR RELAY 7 / MAINTENANCE";
const T = { on: 0.3, blinks: [0.9, 1.4, 1.9], title: 2.3, titleDt: 0.12, sub: 4.2, subDt: 0.025, z0: 5.1, z1: 6.1 };
const BOOT: [number, string][] = [
  [6.0, "RELAY-7 MONITOR ROM 4.11"],
  [6.12, "#MEM"],
  [6.3, "POWER ................. SOLAR 11%  CELL 04%"],
  [6.42, "HABITAT ............... VACANT"],
  [6.54, "CREW .................. 0"],
  [6.66, "CLOCK ................. #CLK"],
];

const draw = (term: Term, t: number) => {
  const { W, H } = term;
  const portrait = H > W;
  const V = gridView(portrait ? 40 : 80, W, H);
  const big = Math.round(Math.min(W / 22, H / 12.8));
  const z = EASE.inOut(seg(t, T.z0, T.z1));
  // 片名：大字（约 20 列）→ 拉远到终端格宽，变成第 0 行
  const tv0 = centeredView(TITLE, big, W, Math.round(H * 0.278));
  const cwT = lerpLog(big, V.cw, z);
  const tv = { ox: lerp(tv0.ox, V.ox, z), oy: lerp(tv0.oy, V.oy, z), cw: cwT };
  const nT = typedN(t, T.title, T.titleDt, TITLE.length);
  term.text(TITLE.slice(0, nT), 0, 0, tv, 1);
  const subCw = Math.round(big * 0.357);
  const sv0 = centeredView(SUB, subCw, W, tv0.oy + big * 2 + Math.round(H * 0.028));
  const sv = { ox: lerp(sv0.ox, V.ox, z), oy: lerp(sv0.oy, V.oy + V.cw * 2, z), cw: lerpLog(subCw, V.cw, z) };
  term.text(SUB.slice(0, typedN(t, T.sub, T.subDt, SUB.length)), 0, 0, sv, 0.62);
  if (t < T.z0 + 0.05) {
    const cv = t < T.title ? flash(t, T.blinks) : t < T.sub + SUB.length * T.subDt ? 1 : flash(t, [4.6]);
    term.cursor(nT, 0, tv, cv);
  }
  BOOT.forEach(([t0, s], i) => {
    if (t < t0) return;
    let full = s;
    if (s === "#MEM") full = leader("MEMORY TEST", String(roller(t, 6.15, 6.6, 0, 65536)).padStart(5) + "K" + (t > 6.6 ? " OK" : ""), 36);
    if (s.includes("#CLK")) full = s.replace("#CLK", String(roller(t, 6.66, 6.98, 2051, 2091)) + ".06.14 03:12");
    term.text(full.slice(0, Math.floor((t - t0) / TYPE.boot)), 0, 3 + i, V, 1);
  });
  if (t > 6.8) {
    term.text(">", 0, 10, V, 0.9);
    term.cursor(2, 10, V, blink(t, 6.8));
  }
};

const D1: React.FC = () => {
  useVideoConfig();
  return <CrtScreen draw={draw} power={(t) => powerOn(t, T.on, 0.7)} crt={(t) => ({ expo: powerExpo(t, T.on) })} />;
};
export default D1;
