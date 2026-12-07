// 示范 D3：离开告示、转身走进走廊 → 推变焦 + 自动对焦找焦：远处灭灯区里有个"几乎是人"的剪影，只在对上焦的半秒里看得清，
// 再对上焦时已经不在 → 跟踪撕裂 → 同一个构图，只有 OSD 的时间码跳了三个小时、电池只剩一格在闪，头顶那盏灯也灭了。
import React from "react";
import { LayoutOpts, CamScript, NoticeText, TapeShot, useTape, killLight } from "../../kit/backrooms";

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
  notices: [
    { id: "board", side: "west", at: 0, board: true, text: RULES, age: 0.8 },
    { id: "again", side: "west", at: -12.62, text: RULES, age: 0.9, tilt: 0.02 },
  ],
};

const PI = Math.PI;
const TEAR: [number, number] = [5.75, 6.4];
const CAM: CamScript = {
  pos: [[0, [-1.07, -12.5]], [0.6, [-1.07, -12.5]], [1.7, [-0.3, -13.3]], [3.9, [0.1, -16.2]], [7, [0.1, -16.2]]],
  yaw: [[0, PI / 2], [0.5, PI / 2], [1.8, 0.05], [3.9, 0], [7, 0]],
  pitch: [[0, -0.13], [0.5, -0.12], [1.8, -0.06], [3.9, -0.02], [7, -0.02]],
  height: [[0, -0.16], [0.5, -0.16], [1.6, 0], [7, 0]],
  fov: [[0, 52], [4.0, 52], [4.9, 27], [7, 27]],
  aper: [[0, 3], [4.0, 3], [4.9, 14], [7, 14]],
  focus: [[0, 0.46], [0.6, 0.46], [1.6, 5], [4.0, 5], [4.5, 2.5], [4.75, 3.5], [4.9, 36.2], [5.35, 35.8], [5.55, 70], [5.75, 4], [6.5, 36.3], [7, 36.3]],
  fear: [[0, 0.3], [3.9, 0.35], [4.9, 0.9], [6.4, 0.55], [7, 0.6]],
};

const D3: React.FC = () => {
  const tape = useTape({
    venue: "office",
    layout: LAYOUT,
    cam: CAM,
    events: { tears: [TEAR] },
    figure: { x: 0.1, z: -52.4, on: [4.0, 5.5], wave: 1 },
    // 撕裂之后：正前方走廊里的一盏灯已经灭了
    lightK: killLight(0.1, -27.0, TEAR[0] + 0.3),
    osd: {
      clock: [[0, "PM 11:59"], [TEAR[0] + 0.3, "AM  2:59"]],
      date: "SEP.27.1996",
      battery: [[0, 3], [TEAR[0] + 0.3, 1]],
    },
  });
  return <TapeShot tape={tape} />;
};
export default D3;
