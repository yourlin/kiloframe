# ASCII / CRT 终端 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完——组件库在 `kit/`，做片时位于 `src/kit/ascii-crt/`。
3. 示范镜头 `demo/D1…D3` 只用来学写法，不要照搬故事、片名和文案。
4. 不用图片素材：字形、图集、全部光效都由代码生成（`kit-public/` 为空），中文字形用系统字体现场点阵化，没有生图环节，不配 `gen.md`。

## 每镜怎么拼

- **一镜一个 `<CrtScreen draw={…} />`**：画面里的一切（标题、日志、字符画、字幕）都在 `draw(term, t, frame)` 回调里用 `Term` 画到网格上。不要在 `CrtScreen` 外面叠 HTML 文字——那样没有扫描线和辉光，一眼假。
- `draw` 回调里最后调用 `logStrip(term, { t, line, idle? })` 画底部字幕条（LOG 条），`line` 来自 `logLine(captionsOf("NN"), t)`。
- 唯一的摄像机是字号：`gridView(cols, W, H)` 定好列数和格宽 `cw`，推近 = `cw` 变大（用 `lerpLog` 过渡，不要线性插值）。
- 开机 / 关机用 `power`/`off`（配 `powerOn`/`powerOff` 算进度），开机前要让 `crt.expo` 跟着 `powerExpo(t, t0)` 走，否则中心亮点会提前出现。

```tsx
import React from "react";
import { CrtScreen, gridView, powerOn, powerExpo, logLine, logStrip } from "../../kit/ascii-crt";
import { captionsOf } from "../../slate/captions";

export default function Shot() {
  return (
    <CrtScreen
      phosphor="amber"
      crt={(t) => ({ expo: powerExpo(t, 0.35) })}
      draw={(term, t) => {
        const view = gridView(80, term.W, term.H);
        const p = powerOn(t);
        term.text("NIGHTSHIFT.LOG", "amber" as any, 2, view, p);
        const line = logLine(captionsOf("01"), t);
        if (line) logStrip(term, { t, line });
      }}
    />
  );
}
```

## 风格规则 → 组件

### 身份和显像管物理

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 一切都是网格上的真字符 | `term.text`/`term.glyph`/`drawCells`，不要画自由线条和色块（反白块、光标除外） |
| 单色显像管，一片一种磷光 | `phosphor="amber"/"green"/"white"`；`ATTR.dim/.normal/.bold` 是唯一的层次手段 |
| 扫描线、辉光、桶形弯曲 | `CrtParams`（`scan`/`glow`/`halo`/`curv`/`corner`/`refl`），一般不用改默认值 |
| 唯一摄像机是字号 | `gridView`/`cw` + `lerpLog` 推拉 |
| 开关机 | `power`/`off` + `powerOn`/`powerOff`/`powerExpo` |

### 字和字幕

| 风格规则 | 实现 |
|---|---|
| 等宽点阵字，中文 16×16 | `term.text`（中文、全角标点自动占 2 列） |
| 反白、光标 | `term.inverse`、`term.cursor`、`flash`/`blink` |
| 打字速度就是表演 | `typedN`/`TYPE`（机器匀速）、`humanTimes`（人手不均匀） |
| 字幕 = 终端输出（LOG 条） | `logLine(cues, t)` + `logStrip(term, {t, line, idle?})`（没人说话时显示 `idle` 状态如进度条） |

### 字符画

| 风格规则 | 实现 |
|---|---|
| 风景、人脸、物体由字符疏密拼成 | `cellsFromFn`/`Negative`+`neg.cells(contrast)` 做剪影、`drawCells` 贴到网格上 |
| 一句话落成一幅图 | `buildFall(sentence, …)` + `drawFall`（`ramp` 用 `makeRamp(句子去空格)`，画里只有这句话的字母） |
| 推进到一个字里 | `glyphOfText`，先停在整字看得清的位置，再推到子字 |
| 握手乱码 | `garbage(term, t, t0, view)` |

### 唯一的第二色

| 风格规则 | 实现 |
|---|---|
| 至多一种柔和第二色，只给一样东西 | `SECOND.ice/pink/gold` + `chan=1` 传给 `term.text`/`term.glyph` |

## 竖屏（9:16）

- 终端用 40 列（`gridView(40, …)`），大字按 `W/18` 限宽；`logStrip` 在竖屏自动两行。

## 不要用 / 常见坑

- 每个暗像素都变成字会满屏糊成一团：用 `threshold`（默认 .05）留空、伽马 1.25，`neg.cells(.9)` 加局部对比。
- 用噪声纹理画物体会变成有纹理的球：用剪影 + 暗而稀的背景 + 只用点号的暗面标记。
- 全屏字符画每帧重算会很慢：静止的画用 `memoCells`，`buildFall` 的结果缓存一次。
- 字号推拉用线性插值会"先快后慢"：一律用 `lerpLog`。
- 不要让字符在格子之间平滑滑动（变形时刻的粒子除外）；不要给大字垫深色底框或画仪表盘卡片，要强调就用反白、过曝或推近。
