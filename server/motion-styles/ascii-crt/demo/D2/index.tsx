// 示范 D2：80 列终端静止 → 握手乱码冲刷屏幕（余辉收尾）→ 顶栏反白 INCOMING，对面的人不均匀地打出一句大字 →
// 机器 38 ms/字打命令 → 三拍 NOT FOUND 反白。
import React from "react";
import {
  blink,
  centeredView,
  CrtScreen,
  decay,
  drawPanel,
  garbage,
  gridView,
  humanTimes,
  leader,
  panel,
  Term,
  timesTyped,
  TYPE,
  typedN,
} from "../../kit/ascii-crt";

const T = { carrier: 1.0, carrierEnd: 2.2, msg: 2.4, cmd: 4.9, err: [6.1, 6.4, 6.7], noOpt: 7.0 };
const MSG = "IS ANYONE THERE?";
const MSG_T = humanTimes(MSG, T.msg + 0.25, 0.1, 3);
const CMD = "> CAPTURE IMAGE --ALL-CAMERAS";
const BOOT = [
  "RELAY-7 MONITOR ROM 4.11",
  leader("MEMORY TEST", "65536K OK", 34),
  leader("POWER", "SOLAR 11%  CELL 04%", 43),
  leader("HABITAT", "VACANT", 30),
  leader("CREW", "0", 25),
  leader("ANTENNA", "[ OK ]", 30),
  leader("OPTICS", "SKIPPED", 31),
  leader("LAST ENTRY", "2051.06.14 03:12", 40),
  leader("CLOCK", "2091.06.14 03:12", 40),
  leader("DORMANT", "40Y 004D", 32),
];

const draw = (term: Term, t: number) => {
  const { W, H } = term;
  const portrait = H > W;
  const V = gridView(portrait ? 40 : 80, W, H);
  // 1. 开机日志（握手时压暗到 35%，之后清屏）
  const clear = decay(t, T.carrierEnd);
  if (t < T.carrierEnd + 0.6) {
    const amp = t < T.carrier ? 1 : 0.35 * clear;
    term.text("TRANQUILITY.LOG", 0, 0, V, 0.62 * amp);
    term.text("UNIT 7 / LUNAR RELAY 7 / MAINTENANCE", 0, 1, V, 0.45 * amp);
    BOOT.forEach((s, i) => term.text(s, 0, 3 + i, V, (s.startsWith("OPTICS") ? 0.55 : 1) * amp));
    term.text(">", 0, 14, V, 0.9 * amp);
    term.cursor(2, 14, V, blink(t) * amp);
    if (!portrait) drawPanel(term, panel("LINK", ["CARRIER   " + (t > T.carrier ? "DETECT" : "NONE"), "SIGNAL    [" + (t > T.carrier ? "#########" : ".........") + "]"]), 52, 3, V, amp);
  }
  // 2. 握手乱码
  if (t >= T.carrier && t < T.carrierEnd + 0.6) garbage(term, t, T.carrier, V, portrait ? 30 : 20, portrait ? 39 : 78, clear);
  if (t < T.msg) return;
  // 3. 顶栏 + 对面打来的一句（人手打字：停顿、连击）
  term.inverse(" INCOMING ", 0, 0, V, 0.85);
  term.text("ORIGIN: EARTH    CARRIER 300 BAUD", 11, 0, V, 0.75);
  const mv = centeredView(MSG, Math.min(Math.round(H * 0.052), Math.floor(W / 18)), W, Math.round(H * 0.218));
  const n = timesTyped(t, MSG_T);
  term.text(MSG.slice(0, n), 0, 0, mv, 1);
  if (t < T.cmd) term.cursor(n, 0, mv, n < MSG.length ? 1 : blink(t, MSG_T[MSG_T.length - 1], 0.6));
  // 4. 机器的命令和错误
  if (t >= T.cmd - 0.3) {
    const k = typedN(t, T.cmd, TYPE.command, CMD.length - 2);
    term.text(CMD.slice(0, 2 + k), 0, 9, V, 1);
    if (t < T.err[0]) term.cursor(2 + k, 9, V, 1);
  }
  T.err.forEach((x, i) => {
    if (t < x) return;
    term.text(`CAMERA_0${i + 1} .............. `, 2, 10 + i, V, 0.9);
    term.inverse(" NOT FOUND ", 29, 10 + i, V, 1);
  });
  if (t >= T.noOpt) term.inverse(" NO OPTICAL DEVICES ", 2, 14, V, 1);
};

const D2: React.FC = () => <CrtScreen draw={draw} />;
export default D2;
