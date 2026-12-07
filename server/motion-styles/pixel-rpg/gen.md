# 生图指引（film-pixel-rpg）

开了生图（任务说明 `gen` 不为空）时才看。生图是补素材的手段，出来的图也必须是这个画风；风格规则以 SKILL.md 为准。

## 提示词锚点（放在每条生图提示词开头）

- 16-bit pixel art, mid-90s console JRPG style
- native 320x180 resolution, crisp hard-edged pixels, no anti-aliasing
- limited ENDESGA-32 palette with 4x4 Bayer ordered dithering
- deep ink #181425 and night blue #262b44 shadows, amber torchlight accents
- top-left lighting, three-tone shading, 1px dark outline
- flat side-view staging, no blur, no bloom, no film grain

结尾一律加 "no text, no watermark"；要抠图放进画面的加 "isolated on plain white background"。

## 哪些主体适合生图

- 远景背景：山脉、森林、海岸、城镇天际线等大地图或卷轴远层
- 建筑与场景主体：城堡、塔、神殿外观、村庄房屋的静态全景
- 道具与食物图标：宝箱里的物品、料理、药水、获得道具窗里展示的那件东西
- 材质参考：石砖、木板、草地、岩壁等可平铺的地面或墙面纹理
- 存档位或回忆缩略图里的静态场景画面

## 哪些必须用代码画，不生图

- 任何文字、数字、片名、对话框、菜单、状态栏、存档界面等 UI，必须用像素字和代码画
- 需要逐帧动画、保持一致的角色小精灵和 32×32 头像（走路、施法、表情）
- 光晕、光束、抖动渐变、马赛克、旋涡等光效和转场
- 数值条、HP/MP、升级数值、图表等数据示意

## 生成后怎么处理才融进画风

生成图先缩到原生分辨率（背景 320×180，道具十几到几十像素），用最近邻重采样，再量化到 ENDESGA-32 色板并用 4×4 Bayer 抖动，去掉所有半透明、灰边和模糊。前景主体要去背景，补 1 像素墨色 #181425 外描边，按左上光压成三阶明暗；放进画面后和其他像素一样走整张调色板换色（褪色、塌缩、换年代），不能保留保护色以外的独立颜色。
