# 生图指引（film-iso-infographic）

开了生图（任务说明 `gen` 不为空）时才看。生图是补素材的手段，出来的图也必须是这个画风；风格规则以 SKILL.md 为准。

## 提示词锚点（放在每条生图提示词开头）

- isometric infographic illustration, true 30-degree isometric projection
- flat three-tone shading, light top face, mid left face, dark right face, no outlines
- warm beige background #F2E6D0 with faint isometric dot grid
- floating diorama plinth with layered soil strata
- muted palette of stone, graphite, slate with a single red accent
- clean vector style, no gradients, no realistic shadows, no perspective

结尾一律加 "no text, no watermark"；要抠图放进画面的加 "isolated on plain white background"。

## 哪些主体适合生图

- 复杂的有机物体：农作物、食物、动物
- 等距小人物与人群细节（姿态、服装）
- 特殊车辆、机械外观等难以用方块拼出的设备
- 树木、植被、岩石等自然点缀
- 放进局部放大框里的实物或场景细节图

## 哪些必须用代码画，不生图

- 图表、数字、进度条、数量图标行
- 任何文字：标注、术语卡、页眉、字幕
- 底座、建筑块、管道、路线等规则几何
- 标注针、引线、剖切线、跟踪圈等细墨线信息元素

## 生成后怎么处理才融进画风

生成图先去背景，再把颜色压到本片色板，按三色调重绘明暗，去掉渐变、高光和真实阴影，不加描边。主体按真等距角度摆到底座上，与方块部件同一尺度；实物细节则放进纸色局部放大框里。最后用墨色细引线和标注针连回沙盘。
