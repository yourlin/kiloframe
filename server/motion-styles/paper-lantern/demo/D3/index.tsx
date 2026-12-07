// D3 · 纸自己写出来（讲解类，室内暖色阶）：灯下的厨房，圆窗外一轮月；吊灯是背光点；
// 老人剪影的手臂绕肩转动揉面，灶口的火光发亮；右边一张题签纸按步骤一列一列长出来。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  LightBox, Sheet, SkyPanel, Moon, PaperTitle, LADDERS, ACCENT,
  roundWindow, steamers, stove, jar, bowl, table, pendant, elderStand, arm, ELDER_SHOULDER,
  eio, seg, lerp, clamp, flicker, mooncake,
} from "../../kit/paper-lantern";

const C = LADDERS.interior;
const LAMP: [number, number] = [-0.05, 0.075];
const S = 0.12; // 人物身高（米）
const FIG: [number, number] = [-0.115, -0.125];

const D3: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps, dur = durationInFrames / fps;
  const u = eio(clamp(t / dur));
  const cam = { x: lerp(-0.008, 0.004, u), y: 0, z: lerp(0.5, 0.45, u), tx: lerp(-0.006, 0.004, u), ty: 0.004, tz: -0.07 };
  // 揉面：手臂 0.4 s 起来回两次，每次约 1 秒（easeInOut）
  const knead = Math.sin(seg(t, 0.4, 4.4) * Math.PI * 4);
  const sh: [number, number] = [FIG[0] + ELDER_SHOULDER[0] * S, FIG[1] + ELDER_SHOULDER[1] * S];
  return (
    <LightBox cam={cam} light={LAMP} lightR={0.14} lightCol={C.light} focusZ={-0.05} aper={14}
      grade={{ expo: 1.04, vig: 0.42, sat: 1.05, contrast: 0.1, lift: "#0c0600" }}>
      <SkyPanel stops={["#0a1330", "#172a58", "#2e4478"]} stars={120} />
      <Moon x={0.06} y={0.04} r={0.024} k={1} haloGain={0.25} />
      {/* 后墙：暖棕，挖一个冰裂纹圆窗 */}
      <Sheet z={-0.11} trans={0.8} draw={(x) => {
        x.fillStyle = C.far; x.fillRect(-0.28, -0.165, 0.56, 0.33);
        x.fillStyle = C.far; roundWindow(x, 0.06, 0.04, 0.04, 0.0015, "ice");
      }} />
      {/* 架子和罐子 */}
      <Sheet z={-0.09} trans={0.5} draw={(x) => {
        x.fillStyle = C.mid; x.fillRect(-0.27, 0.02, 0.2, 0.006);
        jar(x, -0.24, 0.026, 0.03, 0.04); jar(x, -0.19, 0.026, 0.024, 0.03); bowl(x, -0.13, 0.026, 0.03, 0.012);
        x.fillRect(-0.27, -0.05, 0.12, 0.005);
      }} />
      {/* 吊灯 */}
      <Sheet z={-0.075} x={LAMP[0]} y={LAMP[1]} w={0.1} h={0.12} ay={0.06} rot={0.02 * Math.sin(t * 1.1)} trans={0.3} glow={1.8} glowCol="#ffd28a"
        glowLit={flicker(t, 0.03)} draw={(x) => pendant(x, 0, 0, 0.05, C.story)} glowDraw={(g) => pendant(null, 0, 0, 0.05, "", g)} />
      {/* 灶和蒸笼：灶口火光 */}
      <Sheet z={-0.06} trans={0.25} glow={1.6} glowCol="#ff9a50" glowLit={flicker(t, 0.12)}
        draw={(x) => { stove(x, 0.04, -0.15, 0.09, 0.06, C.story, "#ffb060"); steamers(x, 0.04, -0.083, 0.06, 3, C.storyDark, C.story); }}
        glowDraw={(g) => { stove(g, 0.04, -0.15, 0.09, 0.06, "#000", "#fff"); }} />
      {/* 桌子、面团、月饼 */}
      <Sheet z={-0.04} trans={0.12} draw={(x) => {
        x.fillStyle = C.near; table(x, -0.06, -0.085, 0.16, 0.08);
        x.fillStyle = "#c98a3a"; x.beginPath(); x.ellipse(-0.075, -0.078, 0.018, 0.007, 0, 0, Math.PI * 2); x.fill();
        mooncake(x, { cx: -0.02, cy: -0.077, r: 0.008, petals: 12 });
      }} />
      {/* 老人剪影 + 关节手臂（绕肩转） */}
      <Sheet z={-0.045} trans={0.06} draw={(x) => { x.fillStyle = C.front; x.save(); x.translate(FIG[0], FIG[1]); elderStand(x, S); x.restore(); }} />
      <Sheet z={-0.044} x={sh[0]} y={sh[1]} w={0.08} h={0.08} trans={0.06} rot={-0.15 + 0.12 * knead}
        draw={(x) => { x.fillStyle = C.front; arm(x, S, -0.55, 0.35, { sleeve: 1.1 }); }} />
      {/* 最前层：门框 */}
      <Sheet z={-0.012} trans={0.04} draw={(x) => {
        x.fillStyle = "#1e0f08"; x.fillRect(-0.28, -0.165, 0.095, 0.33); x.fillRect(0.185, -0.165, 0.095, 0.33); x.fillRect(-0.28, 0.104, 0.56, 0.061);
        x.fillRect(-0.28, -0.165, 0.56, 0.06);
      }} />
      {/* 题签：步骤一列一列长出来 */}
      <PaperTitle lines={["和面", "包馅", "压模"]} x={0.158} y={0.06} z={-0.05} size={0.015} gap={1.6} t={t} paper="#4a2614"
        at={[0.8, 2.0, 3.2]} fill={ACCENT.goldPaper2} seal={{ text: "家", at: 4.4 }} />
    </LightBox>
  );
};
export default D3;
