# muser：程序配乐引擎

`music.procedural`（程序配乐）节点和代码动画成片的配乐由 [muser](https://github.com/claw-works/muser)（MIT OR Apache-2.0）编排和渲染。这个目录只放锁定清单；程序本身不进源码树。

## 集成方式

- `manifest.json`：锁定的版本，以及各平台安装包的 URL、sha256、大小、解压后的目录名和程序名（Linux 用 headless 包）。
- 安装：Studio 启动时，如果 `data/muser/<版本>/<平台>/` 不存在，就在后台下载（侧栏的资源下载进度里能看到），校验 sha256，解压，macOS 去掉隔离属性。第一次配乐时若还没装好也会自动装。只保留当前版本和最近一个旧版本，其余旧版本目录自动删除。
- 覆盖：设了 `KILOFRAME_MUSER_BIN=/path/to/muser` 就用这个程序，不下载。设置页「第三方音频插件」一节会显示当前版本和来源（清单 / 覆盖）。
- 代码：`server/src/motion/muser.ts`（安装、沙箱运行、工程校验、插件设置与扫描），`server/src/motion/music.ts`（情绪 → 工程、对齐镜头、渲染与响度），手册 `server/motion-styles/_director/MUSIC.md`（Agent 的 `get_music_guide`）。
- 每次运行：独立工作目录（`data/muser/work/job-*`，一天后清理），HOME / TMPDIR 指到里面，最小环境变量（不带任何 Key）；macOS 用 sandbox-exec 断网、禁止读主目录和系统插件目录、只能写工作目录；Linux 有用户命名空间时用 `unshare -rn` 断网；Windows 只有独立工作目录、最小环境和超时；超时或取消时结束整个进程组。
- 工程校验：不允许音频片段、SFZ、歌声库、`@state`、调律文件等读本机文件的写法；插件只在管理员开启后、且在列出的目录里、上次扫描读成功的才允许。
- 缓存：渲染结果按（muser 版本、工程、时长、后处理版本、插件设置）缓存在 `data/muser/cache/`，30 天清理；升级 muser 后 key 变了，旧缓存不会被用到。

## 升级

1. 运行 `pnpm --filter server muser:update`（最新 release），或 `pnpm --filter server muser:update 0.8.0`（指定版本）。脚本通过 GitHub API 读取 release，把每个平台的安装包下载到临时目录，计算 sha256 并和 release 的 `SHA256SUMS.txt` 对照，改写 `manifest.json`，打印旧版本 → 新版本、release 链接和每个平台的摘要；临时目录随后删除，不会自动提交。匿名调用 GitHub API 有频率限制：设 `GITHUB_TOKEN`，或者先 `gh auth login`。
2. 看变更：`git diff server/motion-muser/manifest.json`，再看 release 说明（工程格式、命令行参数有没有不兼容的改动）。
3. 真实渲染校验：`pnpm --filter server test:music`（七种情绪各 20 秒、一段按镜头对齐的、一段 Agent 式编曲；检查时长误差、响度 −20 LUFS、峰值），样例写到 `/tmp/muser-samples/`，听一听。再跑 `pnpm --filter server test`。
4. 重启 Studio（先确认没有正在跑的任务和部署）：启动时会在后台下载新版本。
5. 提交 `manifest.json`。

## 回滚

- 把 `manifest.json` 改回旧版本（`git checkout <旧提交> -- server/motion-muser/manifest.json`）后重启；最近一个旧版本的目录还留着，不用重新下载。
- 或者临时设 `KILOFRAME_MUSER_BIN` 指向一个旧的 muser 程序。
