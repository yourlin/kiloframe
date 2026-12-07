# 生图指引（film-exec-dark）

开了生图（任务说明 `gen` 不为空）时才看。本画风的照片底板全部来自生图：**每个正片镜头一张**（`role: plate`），片头片尾可以共用一张；相邻两镜讲同一件事可以复用同一张（原片 15 镜用了 13 张、复用 2 张）。总数不超过 `gen.image.limit`，超了就让相邻镜头复用。风格规则以 SKILL.md 为准。

## 提示词锚点（放在每条生图提示词开头）

- cinematic editorial photograph, modern tech company office
- warm amber practical lights against deep teal-blue shadows
- shallow depth of field, 35mm lens, realistic, subtle film grain
- premium corporate documentary look, lots of negative space
- East Asian professionals seen from behind, hands only, or as distant silhouettes, no faces

结尾一律加 "no text, no letters, no logos, no watermark"。`--ratio 16:9`（竖屏用 9:16）。

## 哪些主体适合生图（按原片的 13 个位置）

- 夜里空着的开放办公区，一盏台灯亮着，落地窗外城市灯光（片头 / 片尾）
- 过肩看手机聊天的人，笔记本屏幕发光，看不到脸（情境开场）
- 倒扣在深色桌面上的手机和一杯咖啡，清晨的光（"三天后"）
- 玻璃隔断的长走廊，黄昏，一间会议室亮着暖光，对称构图（片名卡）
- 会议桌上一只手把薄薄的文件夹递给另一只手（交接）
- 高角度俯拍很大的扁平开放办公区，许多排工位（事实依据 / 放大十倍用俯拍百屏夜景）
- 深色办公桌上运动中的牛顿摆，暖色轮廓光，微距（两头摇摆）
- 幽暗走廊尽头并排的两扇一样的门，一扇微开透出暖光（单向门 / 双向门）
- 手在笔记本上打字，屏幕是模糊的抽象仪表盘（周报机制）
- 白板前讨论的两个人，从背后看（谁负责）
- 贴满便签和四周日历格的规划墙，没有可读文字（30 天）
- 日出时的城市天际线透过办公室落地窗，一把空椅子朝着窗（结尾）

## 不生成什么

- Kicker、大数字、点阵、圆环、卡片、门牌文字、漏斗、进度条——组件库画。
- 任何文字、标签、数字；品牌 Logo、真实公司、真实产品界面、可识别的人脸。
- 白底、霓虹、HUD、插画风的图，和深色舞台不搭。

## 怎么用

`slate-gen image "<锚点 + 主体>" --name p_open --ratio 16:9`，图进 `public/gen/`；镜头里 `<Plate src={staticFile("gen/p_open.png")} shade="right" brightness={0.58} />`（主体在左、内容放右）。`Plate` 自己负责亮度（默认 0.52，有主体的镜头 0.55～0.62）、降饱和、冷暖调、渐进蒙版和慢推，不要再给图加滤镜。**构图提示词里写明主体偏一侧**（"subject on the left third, right half empty desk / dark background"），另一侧留给内容；生成后看一眼（`slate-look`）决定 `shade` 用 left 还是 right。门这类要"把文字标在照片里的东西上"的镜头，看一眼生成图（`slate-look`）再决定 `Doors` 的 x、y。
