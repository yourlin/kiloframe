# P0 预研：代码生成动画的本地渲染（HyperFrames + Remotion）

对应 `docs/plan-code-animation.zh-CN.md` 的 P0。只做原型，不接入 Studio。日期 2026-11-30，机器 Apple Silicon（macOS），Chrome 158。

本目录依赖 Remotion（源码可见许可，个人 / ≤3 人公司免费），已列入 `scripts/public-exclude.txt`，不进公开版。

## 运行

```sh
cd scripts/motion-p0
npm install                      # 依赖版本锁定为 Slate 验证过的版本（hyperframes 0.8.221、remotion 4.0.539）
export MOTION_REAL_BROWSER="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
#   或者：npm run browser 下载 chrome-headless-shell，不设这个变量
npm test                         # 静态扫描 + 浏览器隔离测试
node render.mjs hf               # HyperFrames 场景 → out/hf.mp4
node render.mjs remotion         # Remotion 场景   → out/remotion.mp4
```

## 文件

| 文件 | 作用 |
|---|---|
| `chrome-wrapper.sh` | 两个引擎的浏览器都经它启动：去掉削弱隔离的参数（`--no-sandbox`、`--disable-web-security` 等），强制走死代理 `127.0.0.1:9` |
| `scan.mjs` | 渲染前的静态扫描：联网接口、外部地址、动态 import、跳转、iframe、eval、不确定性（随机数 / 墙上时钟 / 定时器）、构建配置文件、符号链接 |
| `render.mjs` | 扫描 → 渲染 → ffprobe 统计 |
| `hf-scene/` | HyperFrames 示例（HTML + GSAP，5 秒 1080p30） |
| `remotion-scene/` | 同一画面的 Remotion 版（TSX） |
| `test/` | `scan.test.mjs`、`isolation.test.mjs` |

## 结论

### 1. 两个引擎都能在本机直接渲染，不需要容器

| 引擎 | 5 秒 1080p30（150 帧） | 渲染速度 | 备注 |
|---|---|---|---|
| HyperFrames | 8.8–9.9 秒 | 约 15–17 帧/秒 | 零构建，`--workers 3` |
| Remotion | 首次 23.7 秒（打包 4.4 秒）；打包缓存命中后 16.2 秒（打包 1 秒） | 约 8–10 帧/秒 | `concurrency 3` |

两个引擎出的画面一致（抽第 4 秒帧对比）。按此估算，60 秒的片子（1800 帧）HyperFrames 约 2 分钟、Remotion 约 3–4 分钟；多个场景可以并行渲染。估算是按 5 秒场景线性外推的，没有实测 60 秒。

### 2. 隔离：通过（`test/isolation.test.mjs`）

测试故意给浏览器传 `--no-sandbox --disable-web-security`，检查包装脚本会不会去掉它们，并在页面里做下面这些探测：

| 探测 | 结果 |
|---|---|
| 访问外网（`https://example.com`） | 被拦截 |
| 实例元数据（`169.254.169.254`） | 被拦截 |
| 本机文件（`file:///etc/hosts`） | 被拦截 |
| 外链图片 | 被拦截 |
| 浏览器进程参数 | 8 个进程（3 个渲染进程）都没有 `--no-sandbox` / `--disable-web-security`，Chrome 沙箱开启 |

渲染过程中抓的进程参数也确认了：HyperFrames（经 `HYPERFRAMES_BROWSER_PATH`）和 Remotion（经 `browserExecutable`）启动的浏览器都带着死代理，都没有 `--no-sandbox`。

### 3. 已知缺口

- **页面能访问其他本机服务**：Chrome 访问回环地址时默认不走代理（渲染器自己的打包 / 文件服务也靠这一点），所以页面能向 `127.0.0.1` 上的其他端口发请求（测试里返回 `reached:opaque`：请求发出去了，但页面读不到响应内容）。
  - 现有防线：静态扫描禁止 `fetch` / XHR / WebSocket 等网络接口、外部地址和动态 import；Studio 自己的 API 需要登录。
  - P1 可以再加一层：让 HyperFrames 改用 `file://` 或固定端口，然后用 `--proxy-bypass-list="<-loopback>;127.0.0.1:<端口>"` 只放行渲染器自己的端口。Remotion 的 `renderMedia` 支持指定 `port`，可以做同样的处理。这一点要在 P1 验证。
- **用的是本机 Chrome**：Remotion 启动时带 `--headless=old`，Chrome 158 能正常渲染。正式版建议下载固定版本的 `chrome-headless-shell`（`npm run browser`），不依赖用户本机 Chrome 的升级节奏。
- **GSAP 的许可**：GSAP 用的是 GreenSock「Standard 'no charge' license」（免费，允许商用，但不是 OSI 开源许可）。Slate 也是把它作为本地副本随场景分发的，P1 要写进 `THIRD-PARTY-LICENSES`。
- **npm 安装脚本**：这次安装时，npm 默认跳过了各个包的 install script。Remotion 的 compositor 和 esbuild 的平台二进制是作为可选依赖装上的，不受影响；hyperframes 的可选安装项（`HYPERFRAMES_NO_OPTIONAL_INSTALL`）也不需要。
- **打包配置**：Remotion 的 `remotion.config.ts`、webpack 覆盖配置会在 Node 里执行，所以场景工程里出现这类文件就直接拒绝（`scan.mjs` 的 `forbidden-file` 规则），打包配置固定由渲染器提供（`render.mjs` 里的 `webpackOverride: (c) => c`）。

## P1 要做的事

1. 把 `render.mjs` 做成 Studio 的执行器（`server/src/motion/`）：按场景内容指纹缓存，多个场景并行渲染，设置超时并在超时后结束浏览器进程。
2. 验证并补上只放行渲染器自己端口的回环限制（见上面的「已知缺口」）。
3. 改用固定版本的 `chrome-headless-shell`，在 Studio 首次使用时下载。
4. 新增 `motion.scene` 节点，移植 Slate 官方 8 个风格的 HTML 层和 Remotion kit。
