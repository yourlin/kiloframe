# 生图指引（film-dark-keynote）

开了生图（任务说明 `gen` 不为空）时才看。生图是补素材的手段，出来的图也必须是这个画风；风格规则以 SKILL.md 为准。

## 提示词锚点（放在每条生图提示词开头）

- dark keynote software launch aesthetic, near-black blue-gray stage
- cool soft ambient light, faint cobalt blue glow from top right
- clean crisp digital image, no grain, no noise, no scanlines
- muted cool neutral palette, slightly blue shadows, low saturation
- minimal composition, single subject, generous negative space
- small rounded thumbnail image, studio-clean, precise and calm

结尾一律加 "no text, no watermark"；要抠图放进画面的加 "isolated on plain white background"。

## 哪些主体适合生图

- 窗口和缩略图里的风景照片内容（天空、山海、城市远景），作为照片元件、看图窗口里的「内容」
- 聊天和通知卡里的小头像（抽象或模糊的人像，不出现真实人物身份）
- 文件预览、相册网格里的普通图片内容（食物、物件、室内）
- 产品窗口背后的抽象冷色柔光或景深虚化氛围底（低对比，只作远层）

## 哪些必须用代码画，不生图

- 一切界面元件：窗口、通知卡、按钮、格子、光标、文件图标、角标、存储条，必须用代码画
- 所有文字、标签、大数字和乱码滚动，必须用代码排版
- 网格、几何、光扫、光尾、光晕等精准的光效和结构
- 品牌标志与字标，以及任何真实操作系统界面、真实应用图标
- 图表和数据可视化

## 生成后怎么处理才融进画风

生成图只当界面里的「内容」，裁成圆角缩略图放进照片元件、看图窗口或通知头像这类小容器，保持低面积，外面套面板的 1px 8% 白描边和柔影。整体降饱和、往冷蓝灰调，压暗高光，不加颗粒和纹理，让它在近黑舞台上不抢强调色。它和其他元件一样接受光扫：扫前只剩 7% 亮度，扫过后全亮。
