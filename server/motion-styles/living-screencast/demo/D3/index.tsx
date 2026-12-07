// 示范 D3（片尾）：暗色主题下，应用空状态里写出产品名，角色落在字上；口号逐词出现，角色像卡拉 OK 的小球一样逐词跳；
// 最后一词重拍落地，亮色从角色脚下圆形扩散回来（主题状态回到开头）。
import React from "react";
import {
  ScreencastStage, Desktop, AppWindow, appLayout, Sidebar, Panel, EmptyTitle, titleBox, KaraokeWords, wordBoxes,
  Actor, Seg, SparkRing, PixelProp, camTrack, themeReveal, useShot, seg, topOf, headOf, PIX, Box, EASE,
} from "../../kit/living-screencast";

const WIN: Box = { x: 110, y: 74, w: 1700, h: 950 };
const L = appLayout(WIN, { sidebar: 262 });
const CX = L.main.x + L.main.w / 2;
const TITLE = "小方助手", TY = 300, TS = 120;
const WORDS = ["说出来", "想清楚", "看一遍", "交出去"], WY = 610, WS = 64;
const TIMES = [1.5, 2.0, 2.5, 3.0];
const TB = titleBox(TITLE, CX, TY, TS), WB = wordBoxes(WORDS, CX, WY, WS);
const onTitle = topOf(TB, 0.78, 0), onWord = (i: number) => topOf(WB[i], 0.5, -2);
const TRACK: Seg[] = [
  { k: "hide", t0: 0, t1: 0.35 },
  { k: "jump", t0: 0.35, t1: 0.9, from: { x: L.main.x + 80, y: L.main.y + 520 }, to: onTitle, h: 160, px: 8, flipRot: true },
  { k: "stand", t0: 0.9, t1: TIMES[0] - 0.32, at: onTitle, px: 8, eyes: (t) => (t < 1.0 ? "happy" : "d") },
];
let from = onTitle;
TIMES.forEach((x, i) => {
  TRACK.push({ k: "jump", t0: (i ? TIMES[i - 1] : TIMES[0] - 0.32) + (i ? 0.06 : 0), t1: x, from, to: onWord(i), h: i ? 34 : 50, px: 7, big: i === 3 });
  TRACK.push({ k: "stand", t0: x, t1: i < 3 ? x + 0.06 : 99, at: onWord(i), px: 7, still: i < 3, eyes: i === 3 ? (t) => (t < x + 0.5 ? "wide" : "happy") : "d", arms: i === 3 ? (t) => (t > x + 0.6 ? "up" : "down") : undefined });
  from = onWord(i);
});
const LIGHT_T = TIMES[3];
const CAM = camTrack([1000, 548, 1.02], [{ t0: 0, d: 5, to: [990, 540, 1.06], ease: "smooth" }]);

const D3: React.FC = () => {
  const { t } = useShot();
  const theme = themeReveal(t, { t0: LIGHT_T + 0.04, dur: 1.0, from: "dark", to: "light", at: onWord(3), rMax: 2600, ease: "out" });
  const world = () => (
    <>
      <Desktop app="小方助手" />
      <AppWindow box={WIN} tabs={["对话", "协作", "代码"]} active={2}>
        <Sidebar box={L.sidebar} items={[{ name: "暗色模式开关" }, { name: "修复计时器测试" }]} footer="番茄钟 · main" />
        <Panel box={L.main}>
          <EmptyTitle text={TITLE} cx={CX} y={TY} size={TS} p={seg(t, 0.1, 0.7)} sub="写代码的时候，它就住在界面里" subOp={seg(t, 0.8, 1.2)} />
          <KaraokeWords words={WORDS} times={TIMES} t={t} cx={CX} y={WY} size={WS} italicLast={false} />
        </Panel>
      </AppWindow>
    </>
  );
  const head = headOf(TRACK, t, { px: 7 });
  const k = seg(t, LIGHT_T, LIGHT_T + 0.8);
  const sprites = (
    <>
      <Actor track={TRACK} t={t} px={7} />
      <SparkRing x={onWord(3).x} y={onWord(3).y - 30} k={k} n={8} r0={40} r1={150} px={6} colors={[PIX.spark, PIX.body]} />
      {head && t > LIGHT_T + 0.7 && t < LIGHT_T + 1.6 ? <PixelProp kind="heart" x={head.x + 40 + EASE.out(seg(t, LIGHT_T + 0.7, LIGHT_T + 1.6)) * 16} y={head.y - 20 - seg(t, LIGHT_T + 0.7, LIGHT_T + 1.6) * 50} px={5} op={1 - Math.pow(seg(t, LIGHT_T + 0.7, LIGHT_T + 1.6), 2)} /> : null}
    </>
  );
  return <ScreencastStage cam={CAM} world={world} sprites={sprites} theme={theme} />;
};
export default D3;
