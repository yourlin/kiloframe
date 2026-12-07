# 生图指引（film-dataviz）

开了生图（任务说明 `gen` 不为空）时才看。生图是补素材的手段，出来的图也必须是这个画风；风格规则以 SKILL.md 为准。

## 提示词锚点（放在每条生图提示词开头）

- hand-drawn graphite pencil sketch on warm cream paper (#F6F3EC) with faint fibers
- monochrome warm dark ink (#2B2723) linework with blue (#2F5D8A) and red (#A8283A) colored-pencil accents
- flat 2D editorial data-journalism illustration, top-down view
- tapered wobbly pencil strokes, broken graphite grain, light diagonal hatching
- soft single light from upper left, bright flat paper, no vignette, no glow
- minimal, sparse, lots of empty paper

结尾一律加 "no text, no watermark"；要抠图放进画面的加 "isolated on plain white background"。

## 哪些主体适合生图

- 开场时「被测量的东西」的实物速写（一张票、一只鞋、一个药瓶），随后由铅笔变成第一个点
- 批注旁的小人像或人物速写，给数据配上人的尺度（具名的人、病人、店主）
- 地点和地标的小幅铅笔速写，配合地图或点地图里的某个点
- 与题材相关的物件或场景小插图（一片麦田、一座冰川、一家店面），放在记忆区作为回忆
- 纸张纹理、石墨颗粒这类材质参考的变体

## 哪些必须用代码画，不生图

- 图表本体：数据点、序列线、柱、条纹、色块、地图分块，必须按真实数字由代码画
- 所有文字和数字：标题、刻度、批注、字幕、kicker
- 坐标轴、网格、零线、点阵、虚线格这类几何结构
- 红蓝铅笔本身和它的影子、景深表演
- 表示数值的颜色，色带必须由数据精确换算

## 生成后怎么处理才融进画风

生成图先去背景，转成单色石墨或蓝铅笔线稿，压低饱和度，只保留墨色和至多一种笔芯色，不能带入任何表示数值的颜色。再叠上石墨颗粒和断续感，以正片叠底的方式印在奶油纸上，让纸纹和点阵透出来，不加相框、投影或光效。它只作为钉在数据点旁的小插图或开场物件出现，大小不超过画面高度的 1/3，并用铅笔线写出或圈住，像是被同一支笔画在同一张纸上。
