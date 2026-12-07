# 生图指引（film-whiteboard）

开了生图（任务说明 `gen` 不为空）时才看。生图是补素材的手段，出来的图也必须是这个画风；风格规则以 SKILL.md 为准。

## 提示词锚点（放在每条生图提示词开头）

- hand-drawn dry-erase marker line art on a glossy whiteboard
- single-weight marker strokes, no fills, no shading
- limited marker palette: charcoal #23262C, blue #2A5CB3, one orange #D97757 accent
- warm white board gradient #FBFBF9 to #EEEDE9, soft diffuse window light
- slightly wobbly overshooting lines, open unclosed circles, dry-brush ink grain
- faint ghosted erased marks in the background, no photo, no hands

结尾一律加 "no text, no watermark"；要抠图放进画面的加 "isolated on plain white background"。

## 哪些主体适合生图

- 复杂实物的轮廓线稿底稿（人物、动物、器官、机械零件），只作描线参考，最终要转成逐笔书写的笔画
- 白板表面的划痕和擦痕纹理（用于 2～3% 不透明度的底层）
- 墙面 #D8D3CA 的细微纹理（只在拉出白板边缘时出现）
- 旧课残迹的灵感草图（和题材无关的旧字、圈、箭头），转成 5～10% 的灰或浅蓝旧痕

## 哪些必须用代码画，不生图

- 所有文字、公式、数字和单位：必须用手写字形按笔顺写出
- 图表、坐标轴、尺子、刻度、几何图形、箭头、虚线：必须用代码按笔画规则画
- 马克笔、板擦、磁铁等道具，以及铝框、笔槽：必须用代码画，保证投影和高光一致
- 任何彩色块面、卡片、图标贴图、照片质感的画面

## 生成后怎么处理才融进画风

生成的图不能直接以图片形式出现在画面上。人物、器官等主体要先提取或描成单线矢量路径，套用手抖、过冲、不闭合的笔画规则，换成三色组里的马克笔颜色，再由悬空马克笔按笔顺逐笔写出，与白板正片叠底并带干笔颗粒。纹理类素材要去色、调成中性灰，以 2～3% 不透明度铺在白板渐变上，跟着白板一起移动。
