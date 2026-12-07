// 示范 D2：蹲低、镜头贴着墙纸找焦（一片虚的芥末黄），慢慢摇到纸上、镜头和纸面平行，自动对焦找到墙上用胶带贴的第二张告示（和开头那张一样，却换了地方），
// 让条目完整、不被遮挡地停留 2.5 秒以上；然后灯闪三次（每次约 0.1 s 全黑，自动曝光滞后提亮、噪点涌起）。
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
  notices: [
    { id: "board", side: "west", at: 0, board: true, text: RULES, age: 0.8 },
    { id: "again", side: "west", at: -12.62, text: RULES, age: 0.9, tilt: 0.02 },
  ],
};

const PI = Math.PI;
const CAM: CamScript = {
  pos: [[0, [-0.93, -12.6]], [6, [-0.95, -12.62]]],
  yaw: [[0, PI / 2 + 0.62], [1.7, PI / 2 + 0.6], [2.6, PI / 2], [6, PI / 2]],
  pitch: [[0, -0.03], [6, -0.035]],
  height: [[0, -0.1], [6, -0.1]],
  focus: [[0, 3], [0.8, 0.33], [1.9, 0.3], [2.3, 0.85], [2.6, 0.7], [2.9, 0.58], [6, 0.58]],
  fear: [[0, 0.2], [4.6, 0.3], [5.3, 0.85], [6, 0.8]],
};

const D2: React.FC = () => {
  const tape = useTape({
    venue: "office",
    layout: LAYOUT,
    cam: CAM,
    events: { flicks: [4.7, 5.2, 5.7] },
    osd: { clock: "PM 11:59", date: "SEP.27.1996", battery: 3 },
  });
  return <TapeShot tape={tape} />;
};
export default D2;
