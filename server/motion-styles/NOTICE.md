# 画风组件库的来源与许可

这 48 个画风（`kit/`、`kit-public/`、`SKILL.md`、`remotion.md`、`gen.md`、`demo/`、`thumb.jpg`）取自 Slate（code-based-animation-video，Apache-2.0）的官方画风：最早 8 个 2026-11-30 复制，其余 40 个 2026-12-03 复制（`thumb.jpg` 取自 Slate `frontend/public/thumbs/film-<id>.jpg`）。本目录不进公开版（`scripts/public-exclude.txt`）。

| 内容 | 来源 | 许可 | 本项目的改动 |
|---|---|---|---|
| 画风组件库、示范镜头、说明文档 | Slate `skills/official/film-*/v1/skill/` | Apache-2.0 | 目录改名（去掉 `film-` 前缀），新增 `meta.json`（取自 Slate `index.json`）；`iso-infographic/demo/` 改成和其他画风一致的 `D1/` 结构（`Demo.tsx` → `D1/index.tsx` 并加 default export，`shots.tsx` → `D1/shots.tsx`，去掉 `Gallery.tsx`）；`blueprint/demo/` 同样改成 `D1/` 结构（`Main.tsx` → `D1/index.tsx` 并改成 default export，`Shot1~3.tsx`、`models/` 移进 `D1/`，`models/m01/asset.json` 改成 `asset.ts`，import 路径相应调整）；各画风的字幕组件加了短视频安全区（读 `../../slate/captions` 的 `SAFE` / `safeCenterX`，不设安全区时与原版一致） |
| 画风的设计（Slate 据此改写成 Remotion 组件） | github.com/lemomo-ai/lemo-opuscar，提交 `227e00adfbbec1ef4b7065a4189c2e1c8be2fef4` | MIT | 无（经 Slate 改写） |

渲染运行时（`server/motion-runtime/`）的依赖：HyperFrames（Apache-2.0）、Remotion（Remotion License：个人、≤3 人公司、非营利免费）、GSAP（GreenSock Standard "no charge" license）、three.js / React（MIT）。`chrome-wrapper.sh`、`scan.mjs` 的做法改编自 Slate 渲染 Lambda（Apache-2.0）。

程序配乐（`music.procedural`）由 muser（github.com/claw-works/muser，v0.7.1，MIT OR Apache-2.0）渲染。程序不在源码树里：`server/motion-muser/manifest.json` 锁定 release 安装包的 URL 和 sha256，第一次用到或启动时下载到 `data/muser/`。muser 的音频引擎 manguebyte 0.2.0（MIT OR Apache-2.0）。按 v0.7.1 的 `Cargo.lock`（226 个 crates.io 依赖，2026-12-01 从 crates.io 查询）：绝大多数为 MIT OR Apache-2.0 / MIT；另有 Apache-2.0（cpal 0.18.2、rmcp 3.7.0、rmcp-macros 3.7.0）、ISC（libloading 0.7.4、0.8.9）、Zlib OR Apache-2.0 OR MIT（15 个）、BSD-2-Clause / BSD-3-Clause OR MIT OR Apache-2.0（mach2、num_enum、num_enum_derive）、Unlicense OR MIT（memchr 等 4 个）、MIT OR Apache-2.0 OR LGPL-2.1-or-later（r-efi，按 MIT / Apache-2.0 使用）、(MIT OR Apache-2.0) AND Unicode-3.0（unicode-ident）。均为宽松许可，没有 copyleft-only 的依赖。情绪配乐的编曲（`server/src/motion/music.ts`）和手册 `_director/MUSIC.md` 为本项目新写；七种情绪的划分沿用早先 Slate `bgm.py` 的情绪名，代码没有沿用。

3D 素材（`_model3d/`）：`studio.tsx`、`pose.tsx`、`inspect.tsx`、`model3d.tsx`、`root.tsx` 取自 Slate `backend/agents/common/slate/studio3d.py` 的 `STUDIO_TSX` / `POSE_TSX` / `INSPECT_TSX` / `MODEL3D_TSX` 和 `slate/model3d.py` 的 `ROOT_TSX`（Apache-2.0），改动：模型的 import 路径改为 `../model`（渲染工程的 Root 放在 `src/slate/`）；`MODEL3D.md` 改编自 Slate `skills/core-model3d/SKILL.md`（工具名、流程换成 Studio 的）；`examples/robot.js` 为本项目新写。模型的安全检查（`server/src/motion/model3d.ts` 的 `checkModelCode`）照 Slate `slate/model3d.py` 的 `check_module` 移植，另加 `require`、`process` 和 `export … from` 的检查。渲染用到的 three.js（含 `GLTFExporter`）、@react-three/fiber、@react-three/drei、@remotion/three 均已在渲染运行时的依赖里（three.js / react-three：MIT）。

字体（`server/motion-fonts/catalog.json`）：渲染时由 Studio 从下列固定版本的官方发布地址下载（sha256 校验），存到 `data/motion-fonts/`，随镜头打包进渲染工程；本仓库不包含字体文件。全部为 SIL Open Font License 1.1（可商用、可嵌入视频与文档，字体本身不得单独售卖）：

| 字体 | 来源 |
|---|---|
| Noto Sans SC、Noto Serif SC、ZCOOL KuaiLe、ZCOOL QingKe HuangYou、ZCOOL XiaoWei、Ma Shan Zheng、Long Cang、Zhi Mang Xing、Liu Jian Mao Cao、Jost、Inter、Space Grotesk、JetBrains Mono、Playfair Display、Bebas Neue、Great Vibes、Dancing Script、Pacifico、Parisienne、Allura、Alex Brush、Sacramento、Pinyon Script、Tangerine、Kaushan Script、Lobster、Caveat、UnifrakturMaguntia、Cinzel Decorative | github.com/google/fonts，提交 `3be84ecb1cb6f259e6766badc72d86fcb28f5232` 的 `ofl/` 目录（每款字体目录里有 `OFL.txt`） |
| Satisfy（Apache License 2.0） | 同一提交的 `apache/satisfy/`（目录里有 `LICENSE.txt`） |
| 霞鹜文楷 LXGW WenKai | github.com/lxgw/LxgwWenKai，release v1.530 |
| 得意黑 Smiley Sans | github.com/atelier-anchor/smiley-sans，release v2.0.1（取压缩包里的 `SmileySans-Oblique.ttf.woff2`） |

HTML 引擎的镜头里，超过 4.5 MB 的字体会用 fontTools（MIT，`server/motion-fonts/requirements.txt`，装在 `data/fonts-venv`）裁成只含该镜头用到的字符的子集（OFL 允许修改，子集只随该视频使用）。用户放在 `data/motion-fonts-user/` 的字体由用户自行确认授权。
