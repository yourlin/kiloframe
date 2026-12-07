// 示范 D1（讲解类）："01 说一句就行"：在输入框里打字、@ 提到文件，角色站在输入框上、跳上弹出菜单；
// 发送后角色乘着消息飞上去，甩镜到文件面板，4× 快进里角色沿文件行一路跳读。
import React from "react";
import {
  ScreencastStage, Desktop, AppWindow, appLayout, Sidebar, Panel, TabStrip, PromptBox, promptParts, Popover, menuHeight, Bubble, Mention,
  ToolRow, FileTree, fileRowBox, FileRow, Actor, Seg, Cursor, CursorTrack, PixelProp, ChapterPill, KeyCast, TimelapseTag,
  camTrack, typingTimes, typedAt, useShot, seg, envelope, EASE, topOf, headOf, Box,
} from "../../kit/living-screencast";

const WIN: Box = { x: 110, y: 74, w: 1700, h: 950 };
const L = appLayout(WIN, { sidebar: 262, pane: 520 });
const PB: Box = { x: L.main.x + 40, y: WIN.y + WIN.h - 26 - 118, w: L.main.w - 80, h: 118 };
const PP = promptParts(PB);
const P1 = "给页面加一个暗色模式开关，改 ", P2 = "Hea";
const TY1 = typingTimes(0.5, P1, 15, 5);
const AT = TY1[TY1.length - 1] + 0.2;               // 按下 @
const TY2 = typingTimes(AT + 0.18, P2, 11, 9);
const PICK = TY2[2] + 0.32, SEND_MOVE = PICK + 0.12, SEND = SEND_MOVE + 0.42, WHIP = SEND + 0.75;
const caretX = (n: number) => PB.x + 18 + n * 17;    // 17 号中文字宽 ≈ 17
const POP: Box = { x: caretX(Array.from(P1).length) - 20, y: PB.y - 8 - menuHeight(3), w: 360, h: menuHeight(3) };
const BUB: Box = { x: L.main.x + L.main.w - 56 - 560, y: L.main.y + 46 + 40, w: 560, h: 50 };
const ROWS: FileRow[] = [
  { name: "src", folder: true }, { name: "components", folder: true, depth: 1 }, { name: "App.tsx", depth: 2 }, { name: "Header.tsx", depth: 2 },
  { name: "Timer.tsx", depth: 2 }, { name: "styles", folder: true, depth: 1 }, { name: "theme.ts", depth: 2 }, { name: "main.tsx", depth: 1 }, { name: "package.json" },
];
const TREE: Box = { x: L.pane.x, y: L.pane.y + 46, w: L.pane.w, h: L.pane.h - 46 };
const READ = [2, 3, 4, 6, 7, 8];

// 角色的分段表演
const bubDy = (t: number) => (1 - EASE.out(seg(t, SEND, SEND + 0.35))) * (PB.y - BUB.y);
const onCaret = (n: number) => topOf({ x: caretX(n) + 44, y: PB.y, w: 0, h: 0 });
const TRACK: Seg[] = [];
// 打字时角色跟着文字末尾走（移动的地板）：每出一个字挪一格
TRACK.push({ k: "stand", t0: 0, t1: TY1[0], at: onCaret(0), eyes: "d" });
TY1.forEach((ti, i) => TRACK.push({ k: "stand", t0: ti, t1: i + 1 < TY1.length ? TY1[i + 1] : AT + 0.1, at: onCaret(i + 1), eyes: "d" }));
TRACK.push({ k: "jump", t0: AT + 0.1, t1: AT + 0.42, from: onCaret(Array.from(P1).length), to: topOf(POP, 0.82), h: 60 });
TRACK.push({ k: "stand", t0: AT + 0.42, t1: PICK + 0.02, at: topOf(POP, 0.82), eyes: "d" });
TRACK.push({ k: "jump", t0: PICK + 0.02, t1: PICK + 0.3, from: topOf(POP, 0.82), to: onCaret(Array.from(P1).length + 6), h: 20 });
TRACK.push({ k: "stand", t0: PICK + 0.3, t1: SEND, at: onCaret(Array.from(P1).length + 6), eyes: "r" });
let tj = WHIP + 0.1;
const READ_T: number[] = [];
{
  // 乘着消息上飞（站在气泡上沿，跟着气泡走）——分几小段近似跟随
  TRACK.push({ k: "jump", t0: SEND, t1: SEND + 0.12, from: onCaret(Array.from(P1).length + 6), to: topOf(BUB, 0.82, bubDy(SEND + 0.12)), h: 24 });
  for (let k = 2; k < 6; k++) {
    const a = SEND + Math.max(0.12, (k - 1) * 0.35 / 6), b = SEND + ((k + 1) * 0.35) / 6;
    TRACK.push({ k: "stand", t0: a, t1: b, at: topOf(BUB, 0.82, bubDy(b)), still: true, eyes: "u" });
  }
  TRACK.push({ k: "stand", t0: SEND + 0.35, t1: tj, at: topOf(BUB, 0.82), still: true, eyes: "r" });
  let from = topOf(BUB, 0.82);
  READ.forEach((ri, i) => {
    const to = topOf({ ...fileRowBox(TREE, ri), x: TREE.x + 10, w: TREE.w - 20 }, 0.62), d = i === 0 ? 0.42 : 0.26;
    TRACK.push({ k: "jump", t0: tj, t1: tj + d, from, to, h: i === 0 ? 60 : 26, px: 5 });
    TRACK.push({ k: "stand", t0: tj + d, t1: tj + d + 0.06, at: to, still: true, eyes: "d", px: 5 });
    READ_T.push(tj + d); from = to; tj += d + 0.06;
  });
  TRACK.push({ k: "stand", t0: tj, t1: 99, at: from, px: 5, eyes: (t) => (t < tj + 0.3 ? "l" : "happy"), arms: (t) => (t > tj + 0.3 ? "up" : "down") });
}
const READ_END = tj;

const CAM = camTrack([830, 830, 1.62], [
  { t0: 0.3, d: 2.4, to: [880, 820, 1.62], ease: "smooth" },
  { t0: SEND - 0.15, d: 0.8, to: [980, 548, 1.02], ease: "smooth" },
  { t0: WHIP, d: 0.42, to: [1420, 470, 1.36], ease: "whip" },
  { t0: WHIP + 0.5, d: 2.0, to: [1440, 480, 1.32], ease: "smooth" },
]);
const CUR: CursorTrack = {
  show: [[0.15, 0.8], [SEND_MOVE - 0.05, SEND + 0.5]],
  moves: [
    { t0: 0, t1: 0, to: { x: 1200, y: 1040 } },
    { t0: 0.15, t1: 0.4, to: { x: PB.x + 260, y: PB.y + 50 } },
    { t0: SEND_MOVE - 0.05, t1: SEND_MOVE, to: { x: PB.x + PB.w * 0.6, y: PB.y + 70 } },
    { t0: SEND_MOVE, t1: SEND - 0.05, to: { x: PP.send.x + 17, y: PP.send.y + 17 }, arc: 30 },
  ],
  clicks: [0.42, SEND],
};

const D1: React.FC = () => {
  const { t } = useShot();
  const sent = t >= SEND;
  const typed = typedAt(TY1, P1, t) + (t >= AT ? "@" + typedAt(TY2, P2, t) : "");
  const picked = t >= PICK;
  const inputText = sent ? null : picked ? <>{P1}<Mention>@Header.tsx</Mention> </> : typed || null;
  const blurChat = 6 * Math.min(seg(t, WHIP + 0.3, WHIP + 0.6), 1 - seg(t, READ_END, READ_END + 0.3));
  const readN = READ_T.filter((x) => t >= x).length;
  const rows = ROWS.map((r, i) => { const k = READ.indexOf(i); return { ...r, lit: k >= 0 && k === readN - 1 && t < READ_END + 0.2, read: k >= 0 && k < readN }; });
  const world = () => (
    <>
      <Desktop app="小方助手" />
      <AppWindow box={WIN} tabs={["对话", "协作", "代码"]} active={2}>
        <Sidebar box={L.sidebar} items={[{ name: "暗色模式开关", on: true, run: sent }, { name: "修复计时器测试" }, { name: "更新依赖" }]} footer="番茄钟 · main" />
        <Panel box={L.main} blur={blurChat}>
          <TabStrip box={L.main} tabs={[]} active={0} title="暗色模式开关" />
          {sent ? <Bubble box={BUB} dy={bubDy(t)}>给页面加一个暗色模式开关，改 <Mention>@Header.tsx</Mention></Bubble> : null}
          {t > SEND + 0.5 ? <ToolRow x={L.main.x + 56} y={BUB.y + 74} icon="read" verb="读取" arg="src/ · 6 个文件" state={t > READ_END ? "done" : "spin"} t={t} /> : null}
          {t > SEND + 0.8 ? <ToolRow x={L.main.x + 56} y={BUB.y + 108} icon="search" verb="搜索" arg="theme · toggle" state={t > READ_END ? "done" : "spin"} t={t} /> : null}
          <PromptBox box={PB} text={inputText} caret={!sent && t > 0.42} focus={!sent && t > 0.42} sendDim={!picked} />
          <Popover box={POP} p={t >= AT + 0.06 && t < PICK + 0.1 ? seg(t, AT + 0.06, AT + 0.26) : 0} hl={0}
            items={[{ icon: "⌗", label: "Header.tsx", sub: "src/components" }, { icon: "⌗", label: "HeaderMenu.tsx", sub: "src/components" }, { icon: "⌗", label: "theme.ts", sub: "src/styles" }]} />
        </Panel>
        <Panel box={L.pane} tone="panel" borderLeft>
          <TabStrip box={L.pane} tabs={["文件", "计划", "改动", "预览"]} active={0} />
          <FileTree box={TREE} rows={rows} />
        </Panel>
      </AppWindow>
    </>
  );
  const head = headOf(TRACK, t, { px: 7 });
  const sprites = (
    <>
      <Actor track={TRACK} t={t} px={7} />
      {head && t > READ_END + 0.3 && t < READ_END + 1.2 ? <PixelProp kind="check" x={head.x + 46} y={head.y - 16} px={5} op={1 - seg(t, READ_END + 0.9, READ_END + 1.2)} /> : null}
      {head && t > AT + 0.42 && t < PICK ? <PixelProp kind="dots" n={1 + (Math.floor((t - AT) * 5) % 3)} x={head.x + 50} y={head.y - 12} px={5} /> : null}
      <Cursor track={CUR} t={t} />
    </>
  );
  const hud = (
    <>
      <ChapterPill no="01" name="说一句就行" op={envelope(t, 0.1, 99, 0.3)} />
      <KeyCast t={t} t0={AT - 0.1} keys={["@"]} label="提到一个文件" press={[AT]} />
      <TimelapseTag t={t} op={Math.min(seg(t, READ_T[0] - 0.1, READ_T[0]), 1 - seg(t, READ_END - 0.1, READ_END + 0.1))} />
    </>
  );
  return <ScreencastStage cam={CAM} world={world} sprites={sprites} hud={hud} />;
};
export default D1;
