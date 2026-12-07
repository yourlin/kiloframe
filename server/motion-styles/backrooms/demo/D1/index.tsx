// 示范 D1：开机 → 自动对焦找到软木板上的告示 → 字幕机打出片名 → 慢慢摇离告示，露出无尽的走廊。
import React from "react";
import { LayoutOpts, CamScript, NoticeText, TapeShot, useTape } from "../../kit/backrooms";

const RULES: NoticeText = {
  header: "楼层员工 · 请阅读",
  form: "表 NS-01（第 9 版）",
  title: ["夜班", "入职须知"],
  sub: "开始巡查前请读完。",
  rules: [
    "灯管的嗡嗡声是正常的。",
    "本层只有您一名员工。",
    "如果灯闪三次，请不要看天花板。",
    "本层没有出口。如果看到出口标志，请不要跟着走。",
    "如果同事向您招手，请向他招手。",
  ],
  footer: ["感谢您的配合。", "管理处"],
};

const LAYOUT: LayoutOpts = {
  seed: 1234,
  side: { z: -22.2, dir: "east", length: 6.2, sign: "EXIT", signal: "red" },
  deadZone: { near: -44, far: -70 },
  notices: [{ id: "board", side: "west", at: 0, board: true, text: RULES, age: 0.8 }],
};

const PI = Math.PI;
const CAM: CamScript = {
  pos: [[0, [-0.62, 0]], [3.6, [-0.62, 0]], [5.0, [-0.2, -0.3]], [7, [0.05, -2.2]]],
  yaw: [[0, PI / 2], [3.6, PI / 2], [4.9, 0.02], [7, 0]],
  pitch: [[0, -0.05], [3.6, -0.05], [4.9, -0.06], [7, -0.06]],
  focus: [[0, 0.3], [0.55, 0.35], [0.95, 2.6], [1.3, 0.95], [3.6, 0.95], [4.9, 6], [7, 6]],
  fear: [[0, 0.15], [7, 0.2]],
};

const D1: React.FC = () => {
  const tape = useTape({
    venue: "office",
    layout: LAYOUT,
    cam: CAM,
    events: { rollIn: 0.3 },
    osd: {
      clock: "PM 11:58",
      date: "SEP.27.1996",
      battery: 3,
      title: { lines: ["夜班", "入职须知"], from: 0.8, to: 3.5, cps: 8 },
    },
  });
  return <TapeShot tape={tape} />;
};
export default D1;
