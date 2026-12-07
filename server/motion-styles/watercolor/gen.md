# 生图指引（film-watercolor）

开了生图（任务说明 `gen` 不为空）时才看。生图是补素材的手段，出来的图也必须是这个画风；风格规则以 SKILL.md 为准。

## 提示词锚点（放在每条生图提示词开头）

- transparent watercolor illustration on warm cream cotton paper (#f1e9da)
- visible dry-brush streaks and pooled pigment tide lines at wash edges
- naturalist field-notebook page, calm and precise
- low contrast, muted earthy palette of ochre, sage green and blue-grey with sepia ink
- no outlines, no highlights, no glow, paper shows through as the white

结尾一律加 "no text, no watermark"；要抠图放进画面的加 "isolated on plain white background"。

## 哪些主体适合生图

- 动物角色（袋鼠、鸟、昆虫等标本式的小动物），代码笔触画不像
- 人物和手部动作（作为标本页主角时；比例尺小人仍用代码画）
- 食物和配料（菜、水果切面、面包、一杯咖啡）
- 结构复杂的器物和产品（自行车零件、乐器、工具、船只）
- 建筑立面和街景局部（港口、老房子），作为单页插图
- 岩石、贝壳、羽毛这类肌理复杂的自然标本

## 哪些必须用代码画，不生图

- 一切文字、数字、标题和字幕，必须用代码排版
- 图表、量表、尺寸线、引线、地图色块和数据色带
- 需要一笔笔画入、画完轻摇的树木、草丛和风景层次，这是画风的核心动作，必须用代码笔触
- 太阳印、印章这类点睛色几何元素
- 纸张底纹、雾洗、刷边这类转场和纸面效果

## 生成后怎么处理才融进画风

生成时要求纯纸色或透明背景，去背景后用正片叠底叠在棉纸上，让纸纹透出来，亮处直接露出纸色，不留纯白。整体调色压低饱和度和对比，向场景的 3～5 个色相和墨色靠拢，去掉所有高光、描边和硬边，边缘补一圈干笔飞白和水线。放进画面时把它当标本页的主角：下面先晕一块浅色托底平涂，用从左到右的刷边遮罩把它画入，旁边配手写标注和引线。
