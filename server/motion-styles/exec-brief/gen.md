# 生图指引（film-exec-brief）

开了生图（任务说明 `gen` 不为空）时才看。生图是补配图的手段，出来的图也必须配得上这张纸；风格规则以 SKILL.md 为准。

## 提示词锚点（放在每条生图提示词开头）

- editorial corporate photography, warm ivory paper tones, soft natural daylight
- minimal composition, generous negative space, one clear subject
- muted palette, low saturation, slightly warm shadows, clean digital image
- shallow depth of field, calm, premium business magazine aesthetic

结尾一律加 "no text, no watermark, no grain"。

## 哪些主体适合生图

- 工作场景示意（放进 `Figure`）：会议室、开放办公区、白板前讨论、窗边远眺城市；人物虚焦或背影。
- 秩序 / 混乱的对照物：整齐的文件夹、散乱的便签、一张干净的桌面。
- 低对比的材质小图：纸纤维、亚麻、哑光金属（只做卡片或页角点缀）。

## 不生成什么

- 细线、标题、大数字、图表、时间轴、流程图、引号这些版式元素——组件库画。
- 任何文字、标签、数字；品牌 Logo、真实公司、真实人物面孔。
- 深色、霓虹、科技 HUD 风格的图，和纸面不搭。

## 怎么用

裁成 3:2 或 16:9，放进 `Figure`（`desat≈0.15`），一屏最多一张、占 ≤ 5 栏，图注一行；文字排在图旁，不压在图上。不做满屏底图。
