---
name: remotion-ukiyoe
description: 「浮世绘」组件库接口：PrintShot / Sheet / Block 分版印刷、Bokashi 晕染、Kasumi 霞带、题签印章、题签式字幕、山松岩雨浪、旅人、手卷镜头。写镜头前读完。
---

# 浮世绘组件库（src/kit/ukiyoe）

所有组件都画在 SVG 里，坐标是**设计单位**：短边 = 1080（横屏 1920×1080，竖屏 1080×1920）。`useSheet()` 返回 `{W, H, FR, unit, portrait}`，`FR` 是画框（墨线粗框）的位置 `{x0:44, y0:38, x1:W−44, y1:H−38}`。时间一律用秒：`const t = frame / fps`。

## 1. 一个镜头的标准写法

```tsx
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  PrintShot, Sheet, Block, Bokashi, Kasumi, Mountain, Pine, Traveler, Cartouche, PrintCaptions,
  PAL, REVEAL_SEC, clamp, q8, useSheet,
} from "../../kit/ukiyoe";
import { captionsOf } from "../../slate/captions";

export default function Shot() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { W, H } = useSheet();
  const t = frame / fps, tq = q8(t);                       // 人物、自然 8 格/秒
  const rev = (start: number) => clamp((t - start) / REVEAL_SEC); // 一版 0.34 秒
  return (
    <PrintShot screen={<PrintCaptions captions={captionsOf("01")} />}>
      <Sheet border={rev(0.2)} top={<Cartouche cx={W - 120} y0={74} title="一 渡口" series="四季" p={clamp((t - 3) / 0.35)} seal={{ chars: "渡", p: clamp((t - 3.45) / 0.3) }} />}>
        <Block g={1} reveal={rev(0.6)} grain={0.12} seed={1}>            {/* 蓝版 */}
          <Bokashi x0={0} y0={38} x1={W} y1={380} color={PAL.prus} a0={0.92} a1={0} />
          <Mountain cx={W * 0.3} by={560} w={300} h={150} body={PAL.prusL} snow={PAL.white} />
        </Block>
        <Block g={2} reveal={rev(1.0)} grain={0.04} seed={2}>            {/* 绿/次色版 */}
          <Pine bx={W * 0.8} by={1000} sc={1.6} lines={false} />
        </Block>
        <Block g={3} reveal={rev(1.4)} seed={3}>                          {/* 红/人物版 */}
          <Kasumi cx={W * 0.4} cy={540} w={600} h={18} color={PAL.beniP} a={0.9} />
          <Traveler x={W * 0.55} y={820} s={120} mode="walk" ph={tq * 1.05} t={tq} />
        </Block>
        <Block g={0} reveal={rev(0.2)} seed={4}>                          {/* 墨线版，最后画 */}
          <Mountain cx={W * 0.3} by={560} w={300} h={150} lines lw={2} snowLine={PAL.sumi} />
          <Pine bx={W * 0.8} by={1000} sc={1.6} fills={false} />
        </Block>
      </Sheet>
    </PrintShot>
  );
}
```

**图层顺序固定**：`PrintShot` → `Mount`（有手卷时）→ `Sheet`（children：色版 g1、g3、g2… 按需要的前后，墨线版 g0 放最后；`top`：题签、印章、片名签；`breakout`：冲出上边框的东西）→ `screen`：`PrintCaptions`、`WashToPaper`。镜头开头保留纸和画框；不需要印刷动画时 `reveal` 不传（= 1）。

## 2. 组件清单

| 组件 / 函数 | 作用和参数 |
|---|---|
| `PrintShot({camera?: Partial<Cam>, children, screen?, bg?})` | 镜头外壳：深色底 `PAL.night` + 一张 SVG；预加载贴图。`Cam = {cx, cy, z, rot}`（世界坐标中心、缩放、弧度），默认正对 (W/2, H/2)、z 1 |
| `Sheet({x?, y?, children, top?, breakout?, blank?, border?, flip?})` | 一张版画：和纸、画框裁切的 children、墨线边框（`border` 吃墨进度 0～1）、`top` 层、纸纤维；`blank` 只留空白纸；`breakout` 只裁左右和下边；`flip` 纸纹镜像 |
| `Block({g, reveal?, grain?, baren?, speck?, seed?, reg?, shift?, children})` | 色版。`g: 0|1|2|3`；`reveal` 0～1；`grain` 木纹（默认色版 0.06、墨线 0）；`baren` 擦痕（默认 0.38 / 0）；`speck` 斑点（默认 0.3 / 0.12）；`reg` 套色错位（默认 `REG[g]`）；`shift` 显现滑入偏移（默认 `SHIFT[g]`） |
| `Bokashi({x0, y0, x1, y1, color, col2?, a0, a1, rough?=22, seed?, ease?})` | 手擦晕染：y0 处不透明度 a0 → y1 处 a1，上缘按列游走 ±rough。天空：`y0=38, y1≈360, a0 0.92 → a1 0`；地平线回光：`a0 0 → a1 0.35～0.8` |
| `Kasumi({cx, cy, w, h, color, a?})` | 霞带（两端圆头、淡出），h 13～46 |
| `Carve({pts, w, color?, opts?})` / `carve(pts, w, opts)` | 刻刀墨线（变宽、两端收尖 `taper:[a,b]`、粗细抖动 `jit`），返回填充 path。主线 2.4～3，远处 1.6 灰线 |
| `smooth(pts, closed?)` `poly(pts, closed?)` `dense()` `wob(pts, amp, seed)` `offsetCurve()` `limbPoly()` | 路径工具，`Pt = [x, y]` |
| `PrintTexture({grain?, baren?})` | 动态大色块（clip 内）压木纹和纸色擦痕 |
| `WashToPaper({p})` | 洗回白纸（放 `screen`），p 0～1 |
| `Mount({x0, x1, roller?})` | 手卷裱纸（世界坐标 x0～x1，上下各伸出 0.4H），`roller` 左端木轴 |
| `sheetX(i, W)` `sheetCam(i, W, H, z?)` `SHEET_GAP`=260 | 手卷上第 i 张纸的 x（第 0 张在最右，往后依次往左）；正对它的相机 |
| `camTrack(t, [[秒, Cam], …], ease?)` | 相机关键帧（默认 easeInOutQuad，缩放按对数插值） |
| `handscroll(t, from, to, t0, t1, W, H)` | 手卷平移（0.6～1.0 秒） |
| `slowPush(t, t0, t1, base, dx?=-50, dy?=-22, zEnd?=1.065)` | 向框景极慢推近 |
| `Seal({chars, x, y, size, p?, seed?, rot?, white?=true, normal?, color?})` | 朱印（中心 x,y）。1～4 字；`p` 盖章进度（0.3 秒）；深色底用 `normal` |
| `Cartouche({cx, y0, title, series?, w?=84, size?=50, ssize?=27, p?, seal?, fill?, tab?})` | 竖题签；`seal: {chars, p?, dx?, dy?=58, size?, seed?}`（相对题签下缘中点） |
| `cartoucheSize(title, {series, w, size, ssize})` | 竖题签的 {w, h} |
| `TitleSlip({x0, y0, w?=720, h?=150, title, sub?, size?=62, p?})` | 横片名签，`sub` 写在下方浅红带 |
| `VText({str, cx, y0, size, gap?, weight?, color?})` | 竖排文字 |
| `PrintCaptions({captions, sealChar?="旅", size?=42})` | 题签式字幕（放 `screen`）。`captions` = `captionsOf("NN")`（`{text, from, to}` 秒）。签条常驻、只换字 |
| `Mountain({cx, by, w, h, body?, grad?, shade?, snow?, frac?, seed?, glow?, lines?, lw?, lineCol?, snowLine?})` | 山：by 是山脚 y。色版里传 body/grad/shade/snow/glow，墨线版里传 `lines` |
| `mtnPts(cx, by, w, h)` | 山的轮廓点（做倒影、clip 用） |
| `Pine({bx, by, sc, seed?, lean?, lw?, fills?, lines?, needle?, bark?, minI?, extra?})` | 松（sc 1 ≈ 高 300）。色版 `lines={false}`，墨线版 `fills={false}` |
| `Rock({pts, fill?, face?, facets?, lines?, lw?, seed?})` | 岩：块面 + 皴线 |
| `Rain({t, rect:[x0,y0,x1,y1], sets?})` | 雨（12 格/秒自动跳），放在所有版之后 |
| `Goose({x, y, s?, flap?})` / `Geese({tq, u, from, to, n?, s?})` | 雁 / V 字雁阵（u 0～1 飞行进度） |
| `Claw({x, y, ang, len, wid, curl?, depth?, seed?, style?})` / `clawPaths()` | 分形浪爪（白填 + 普鲁士蓝线） |
| `Sea({hz, W, tq, rise?, part?, split?, xc?})` | 远近层叠的涌浪（海平线 hz）；`part` "far"/"near" 好把巨浪夹在中间 |
| `WaveWall({rise, crash?, t12, hold?, open?, xc?=860, base?=742, height?=820})` | 立起来的巨浪（放 `Sheet breakout`） |
| `waveState(t, {rise:[a,b], hang:[a,b], fall:[a,b]})` / `waveGeo()` | 巨浪四拍的状态 {rise, fall, hold, open} / 几何 |
| `Steam({x, y, tq, n?, sc?})` `Leaf({x, y, r, a?, color?})` `Sun({x, y, r, part?})` `TreeLine({x0, x1, y, amp?, color?})` `Ripples({y0, W, tq, rows?, color?, lw?})` | 热气、红叶、太阳（part "fill" 放红版、"line" 放墨线版）、远树带、水纹 |
| `Traveler({x, y, s, mode?, ph?, t?, wind?, tilt?, lean?, holdHat?, mino?, noStaff?, flip?, hatOff?})` | 旅人（脚底 x,y，身高 s 80～130，面朝左，`flip` 朝右）；mode walk / stand / back |
| `Kasa({x, y, tilt?, lw?, scale?})` | 单独的斗笠 |
| `PAL` `REG` `SHIFT` `REVEAL_SEC`=0.34 `PRINT_ORDER` `FONT` | 颜料、套色错位、显现时长、字体 |
| `clamp lerp seg ss eio eo ei q8 q12 mulberry hash vnoise rgba mix TAU` | 确定性的数学工具（`mulberry(种子)` 代替 Math.random） |

## 3. 时间和节奏（秒）

- 印刷：每版 `REVEAL_SEC` 0.34，版与版间隔 0.4～0.65；边框和墨线版同时。
- 题签：`p = clamp((t - t0) / 0.35)`；印章 `clamp((t - t0 - 0.45) / 0.3)`。
- 手卷平移 0.6～1.0；推近 3～5 秒走完 1.00 → 1.065。
- 人物、自然 `q8(t)`；雨、浪爪 `q12(t)`；相机用连续的 t。
- 关键动作至少停 1 秒。

## 4. 注意

- 自己写的 `<linearGradient id>`、`<clipPath id>` 加镜头前缀（如 `s03sky`），避免和别的镜头重名。
- 同一个道具的色和线分两次画（色在色版，线在墨线版），这样套色错位才对。
- 题签放 `Sheet top`，字幕放 `PrintShot screen`；不要把文字直接写在画上。
- 不用声音组件；不用 CSS 动画；随机都用 `mulberry(种子)`。
