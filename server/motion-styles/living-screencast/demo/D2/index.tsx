// 示范 D2（宣传类）："04 自己检查一遍"：预览加载出被测应用，角色沿页头走到主题开关、蓄力一跳踩下去；
// 暗色从开关处圆形扩散，越过预览、吞掉整个应用和桌面（整支片子换了状态），截图闪白 + 提示条。
import React from "react";
import {
  ScreencastStage, Desktop, AppWindow, appLayout, Sidebar, Panel, TabStrip, Bubble, ToolRow, UrlBar, Skeleton, TimerApp, timerToggleBox,
  Actor, Seg, PixelProp, SparkRing, ChapterPill, Flash, Toast, Cursor, CursorTrack, camTrack, themeReveal, useShot, seg, envelope, topOf, pointIn, headOf, Box,
} from "../../kit/living-screencast";

const WIN: Box = { x: 110, y: 74, w: 1700, h: 950 };
const L = appLayout(WIN, { sidebar: 262, pane: 900 });
const URL_B: Box = { x: L.pane.x + 10, y: L.pane.y + 46 + 8, w: L.pane.w - 20, h: 32 };
const APP: Box = { x: L.pane.x, y: URL_B.y + 40, w: L.pane.w, h: L.pane.y + L.pane.h - URL_B.y - 40 };
const TG = timerToggleBox(APP);
const STOMP = 2.25, DARK_DUR = 1.5, SHOT = STOMP + 1.9;
const onToggle = topOf(TG, 0.5);
const TRACK: Seg[] = [
  { k: "hide", t0: 0, t1: 0.3 },
  { k: "jump", t0: 0.3, t1: 0.75, from: { x: URL_B.x + 200, y: L.pane.y - 60 }, to: topOf(URL_B, 0.12), h: 20, px: 5 },
  { k: "stand", t0: 0.75, t1: 1.0, at: topOf(URL_B, 0.12), px: 5, eyes: "d" },
  { k: "walk", t0: 1.0, t1: STOMP - 0.45, from: topOf(URL_B, 0.12), to: { x: onToggle.x, y: URL_B.y }, px: 5, eyes: "r" },
  { k: "stand", t0: STOMP - 0.45, t1: STOMP - 0.3, at: { x: onToggle.x, y: URL_B.y }, px: 5, eyes: "d", still: true },
  { k: "jump", t0: STOMP - 0.3, t1: STOMP, from: { x: onToggle.x, y: URL_B.y }, to: onToggle, h: 50, px: 5, big: true },
  { k: "stand", t0: STOMP, t1: 99, at: onToggle, px: 5, eyes: (t) => (t < STOMP + 0.5 ? "wide" : "happy"), arms: (t) => (t > STOMP + 0.9 ? "up" : "down") },
];
const CAM = camTrack([1120, 560, 1.12], [
  { t0: 0.8, d: 1.4, to: [1560, 330, 1.8] },            // 推近到开关
  { t0: STOMP + 0.1, d: 0.6, to: [1330, 413, 2.9] },     // 跟着暗色滑到大数字上（特写：弧线切过数字）
  { t0: STOMP + 1.4, d: 2.4, to: [960, 548, 1.02] },     // 拉回整个窗口
]);
const CUR: CursorTrack = { show: [[SHOT + 0.6, 6.8]], moves: [{ t0: 0, t1: 0, to: { x: 700, y: 900 } }, { t0: SHOT + 0.6, t1: SHOT + 1.3, to: { x: L.main.x + 200, y: L.main.y + 260 } }] };

const D2: React.FC = () => {
  const { t } = useShot();
  const load = seg(t, 0.1, 0.9) * 1.5;
  const theme = themeReveal(t, { t0: STOMP + 0.04, dur: DARK_DUR, from: "light", to: "dark", at: pointIn(TG) });
  const world = () => (
    <>
      <Desktop app="小方助手" />
      <AppWindow box={WIN} tabs={["对话", "协作", "代码"]} active={2}>
        <Sidebar box={L.sidebar} items={[{ name: "暗色模式开关", on: true, run: t < SHOT }, { name: "修复计时器测试" }]} footer="番茄钟 · main" />
        <Panel box={L.main}>
          <TabStrip box={L.main} tabs={[]} active={0} title="暗色模式开关" />
          <Bubble box={{ x: L.main.x + 56, y: L.main.y + 80, w: L.main.w - 112, h: 76 }}>改完自己打开预览，点一下开关看看</Bubble>
          <ToolRow x={L.main.x + 56} y={L.main.y + 182} icon="run" verb="预览" arg="npm run dev" state={t > 0.9 ? "done" : "spin"} t={t} />
          {t > 1.0 ? <ToolRow x={L.main.x + 56} y={L.main.y + 216} icon="read" verb="点击" arg="切换暗色模式" state={t > STOMP ? "done" : "spin"} t={t} /> : null}
          {t > SHOT - 0.1 ? <ToolRow x={L.main.x + 56} y={L.main.y + 250} icon="shot" verb="截图" arg="对比度合格" state={t > SHOT + 0.3 ? "done" : "spin"} t={t} /> : null}
        </Panel>
        <Panel box={L.pane} tone="panel" borderLeft>
          <TabStrip box={L.pane} tabs={["文件", "计划", "改动", "预览"]} active={3} />
          <UrlBar box={URL_B} url="localhost:5173" load={load} />
          {load < 1.5 ? <Skeleton box={APP} t={t} opacity={Math.min(1, (1.5 - load) * 3)} /> : null}
          <TimerApp box={APP} opacity={Math.max(0, Math.min(1, (load - 1) * 3))} icon={t > STOMP ? "sun" : "moon"} />
        </Panel>
      </AppWindow>
    </>
  );
  const head = headOf(TRACK, t, { px: 5 });
  const sprites = (
    <>
      <Actor track={TRACK} t={t} px={5} />
      <SparkRing x={onToggle.x} y={onToggle.y - 20} k={seg(t, STOMP, STOMP + 0.6)} />
      {head && t > 0.75 && t < 1.2 ? <PixelProp kind="bang" x={head.x + 34} y={head.y - 26} px={4} op={1 - seg(t, 1.0, 1.2)} /> : null}
      <Cursor track={CUR} t={t} />
    </>
  );
  const hud = (
    <>
      <ChapterPill no="04" name="自己检查一遍" op={envelope(t, 0.1, 99, 0.3)} />
      <Flash t={t} at={SHOT} />
      <Toast x={1320} y={860} text="▣  截图 · 对比度合格" opacity={envelope(t, SHOT + 0.05, SHOT + 1.8, 0.15, 0.3)} />
    </>
  );
  return <ScreencastStage cam={CAM} world={world} sprites={sprites} hud={hud} theme={theme} />;
};
export default D2;
