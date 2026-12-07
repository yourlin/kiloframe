# 中国水墨 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md`（手册上一级目录）的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/ink-wash/`。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法（D1 墨滴成山 + 片名 + 展卷，D2 横向跟拍的轻功点水，D3 巨浪 + 飞白 + 一刀两断），不要照搬它们的画面和题材。

## 每镜怎么拼

- 画面 = 一张全屏宣纸（`InkPaper`，显卡合成）+ 叠在上面的 DOM 字幕。所有墨都画在 `paint` 回调里：每帧墨层先被清空，`paint` 按 `c.t`（秒）把这一帧该有的笔重画一遍。
- `paint` 必须是纯函数：只看 `c.t`/`c.f`，种子写死，不要在外面存跨帧状态。
- 慢的东西（山、巨浪的远景底）进 `cached(key, W, H, paint)`，一镜一次，再用 `blit` 贴进当前帧，不从空白开始画。
- 一镜一个 `InkShot` + 一个 `InkPaper`。

```tsx
import { InkShot, InkPaper, InkCaptions, Layers, PaintCtx, cached, blit, mountain, ridgeFn, mk, draw, prog } from "../../kit/ink-wash";
import { captionsOf } from "../../slate/captions";

const hills = (W: number, H: number, u: number) => cached("s01-hills", W, H, (L) => {
  mountain(L, { ridge: ridgeFn([[W * 0.3, H * 0.12, 160 * u]], H * 0.85, 3, 24 * u), depth: 200 * u, tone: 0.14, mist: 0.9 });
});
const paint = (L: Layers, c: PaintCtx) => {
  const { t, W, H, u } = c;
  blit(L, hills(W, H, u));
  draw(L.ink, mk([[W * 0.2, H * 0.6], [W * 0.5, H * 0.55], [W * 0.8, H * 0.6]], { w: 30 * u, dry: 0.5, darkDir: [0, -1], brWet: true, wet: 0.8 }), prog(t, 0.5, 1.6));
};
export default () => (
  <InkShot>
    <InkPaper paint={paint} />
    <InkCaptions captions={captionsOf("01")} />
  </InkShot>
);
```

## 风格规则 → 组件

### 纸、墨和笔触

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 宣纸、暗角、旧纸暖调 | `InkShot`（纸色底 + 字体）+ `InkPaper` 的 `vig`、`warm`、`paperColor` |
| 墨分五色（焦浓重淡清） | `TONE = {jiao, nong, zhong, dan, qing}`，笔触 `mk(pts, {tone: TONE.*})` |
| 湿墨洇开 | `InkPaperProps.bleed`（1080p 默认 6，自动乘 u）+ 笔触的 `wet`（0 干净、.8～.9 含墨笔） |
| 干笔飞白 | 笔触的 `dry`（.5 枯、.62 飞白、.75+ 只剩丝）；一笔飞白用 `sweep(x0,y0,x1,y1,w,{dry:.62})` |
| 含墨笔：浓的一侧朝向固定方向 | `mk` 的 `darkDir` + `side` + `brWet` |
| 一笔笔画入 | `draw(L.ink, stroke, p)`，p 由 `prog(t, a, b, ease?)` 算 |
| 大片留白 | 画面构图自己规划（远山/中山/近山分层，`tone`、`rim` 参照 SKILL.md 的测量值） |
| 转场是一滴墨晕开 | `InkPaperProps.trans: {x, y, r}`，r 用 `bloomR(t, t0, dur, rMax)` 算；下一个画面传 `paintB` |

### 山水、浪、人物

| 规则 | 实现 |
|---|---|
| 一笔就是一座山 | `mountain(L, {ridge, depth, tone, rim?, mist?})`，`ridgeFn` 生成山脊曲线；披麻皴 + 苔点用 `cun` |
| 崖、松、芦苇、水纹 | `cliff`、`pine`、`reed`、`waterStreaks` |
| 墨圈（落脚、落水） | `ripple` / `rippleAt`（2.4 秒淡出） |
| 巨浪 | `wave(L.ink, {x, y, s, rise?, curl?, am?})`；宋人水纹线 `waveLines` |
| 写意人物、轻功 | `figure(L.ink, pose, {x, y, s, dir, seed, p})`；`POSE.*`、`mixPose`、`leapCycle`、`walkCycle`；人物一律一拍二（`onTwos`） |

### 书法和印章

| 规则 | 实现 |
|---|---|
| 一笔飞白掠过、一刀两断 | `sweep`；`splitDraw(L, line, k, paint, {lift?, slump?})` |
| 题跋文字（写在画上） | `inkText(L, text, x, y, {size, a, vertical?})` |
| 有骨架的汉字逐笔写出 | `writeGlyph(L.ink, ch, box, p)`；`GLYPHS` 字典；`seqProgress`/`tipAt` 控制笔顺进度 |
| 全片只有印章一点朱红 | `seal(L, x, y, size, am, seed, glyph)`，颜色用 `VERM` |
| 溅墨 | `splatter(L, x, y, dx, dy, age, n, s, seed)` |

### 留白和雾

| 规则 | 实现 |
|---|---|
| 留白即物（擦掉一块墨） | `liftInk(L, poly, a, jit, seed)` |
| 云雾（画完山之后再擦出软雾带） | `mistBand(L, y, h, a, drift, seed)` |

### 镶头和字幕

| 规则 | 实现 |
|---|---|
| 展卷、手卷平移 | `scrollPan(t, t0, t1, x0, x1)` |
| 静止蓄势后推镜 | `holdPush(t, t0, hold, push)` |
| 题跋字幕 | `InkCaptions`（放在这一镜的留白处，`at` 默认横屏 `[0.07, 0.8]`、竖屏 `[0.08, 0.78]`） |

## 不要用 / 常见坑

- `paint` 不要读外部可变状态；种子一律写死，不要用 `Math.random`（随机用 `mulberry(seed)`）。
- 逐像素的东西（山、远景）一定进 `cached`，不要每帧重算；`cached` 的 key 要带镜头号，宽高变了会自动重算。
- 每帧的笔数控制在几百笔以内（一个人物约 40 笔，一道浪约 15 笔大笔），不要堆叠过多笔触拖慢渲染。
- `L.xf(s, tx, ty)` 用完要还原成 `L.xf(1, 0, 0)`；`blit`/`blitReveal` 不受它影响，其余绘制函数都受它影响。
- 一镜只用一个 `InkPaper`，不要叠两张纸。
- 全片只留一点朱红印章，不要滥用彩色笔触（颜色笔 `color` 只给需要强调色的场合）。
