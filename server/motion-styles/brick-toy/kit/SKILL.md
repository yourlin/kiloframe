# 积木玩具组件库（brick-toy）接口

做片时在 `src/kit/brick-toy/`，镜头里 `import { … } from "../../kit/brick-toy";`。素材在 `public/brick-toy/`（组件自己加载，不用手动引用）。

## 单位和时间
- 长度单位 = 一个凸点间距（8 mm）。`BRICK = 1.2`（砖高）、`PLATE = 0.4`（板高）、`METER = 125`（1 米）。桌面在 y = 0，零件的 `position` 是**底面中心**，凸点朝上。
- `t = frame / fps`（秒）。角色和积木用 `stepT(t)`（量化到 12fps，拍两格）；相机、对焦、火焰、飞行物用原始 `t`。
- 小工具：`clamp`、`lerp`、`seg(t, t0, t1)`（0~1 进度）、`eio`（easeInOutQuad）、`eo`（easeOutQuad）、`ss`（smoothstep）、`hash(n)`（确定性 0~1）、`seeded(seed)`（带种子的随机序列）、`arc(a, b, u, lift)`。
- `type Vec3 = [number, number, number]`。

## 舞台
```tsx
<BrickStage camera={cam} room="studio" span={32}>
  …3D 零件和道具…
</BrickStage>
```
| 参数 | 类型 | 说明 |
|---|---|---|
| `camera` | `CamSpec` | 每帧算好的相机（见下） |
| `room` | `"studio" \| "dusk" \| "warm" \| "night"` | 虚化的房间背景：灰蓝日光 / 暗橄榄 / 米色暖房间 / 关灯夜里（主光和环境都调暗）。默认 studio |
| `desk` | `boolean` | 胡桃木桌面，默认 true |
| `deskTint` | `string` | 桌面染色，默认 `#e4e6ea`；更灰更冷 `#c8ccd2`，浅色桌 `#ffffff` |
| `span` | `number` | 主光阴影视锥半宽：特写 ~14~32，跟拍 ~60，全景 ~95。越小阴影越锐 |
| `ssaa` | `number` | 超采样倍数，默认 2（细凸点边缘不闪）；全景特别复杂时可以 1.5 |
| `keyScale` | `number` | 主光强度倍数（关灯、黄昏） |
| `dim` | `number` | 整体压暗 0~1 |
| `lightAt` | `Vec3` | 灯光中心（默认对焦点）：主光 = 中心 + (-60, 110, 50)，柔光箱围着它摆 |
| `portraitFov` | `number` | 竖屏时视角乘多少，默认 1.45 |

`CamSpec`：`{ pos: Vec3; look: Vec3; fov?: number /*度，默认 32*/; focus?: Vec3 | number /*对焦点或距离，默认 look*/; aperture?: number /*默认 800*/; maxBlur?: number /*1080p 像素，默认 16*/; roll?: number }`。
- 景深：弥散圆 = aperture × |1/对焦距离 − 1/深度|（像素，上限 maxBlur）。光圈随景别：特写 500~1100、中景 ~800、远景 ~400。对焦永远在角色头部或正在放的那块积木上。
- 舞台自带：中性影棚环境（暗灰房间 + 几块长方形柔光板，塑料上映出长方形高光）、左上暖白主光（带阴影，跟着对焦点）、三个柔光箱（左前主光、右后冷轮廓、顶光）、右后冷色补光、后期（GTAO 环境光遮蔽 半径 3.5、景深、辉光 0.14、对比 +0.26、饱和 ×1.1、略偏冷、暗角 0.36）。
- 一个镜头一个 `<BrickStage>`；同一镜里换机位（剪辑）就按时间返回不同的 `<BrickStage>`（见 demo/D3）。

## 零件（放在 BrickStage 里）
公共参数 `PartProps`：`color: BrickColor`（`COL` 的键名如 `"red"`，或任意色值）、`position?`、`rotation?`（欧拉角）、`quaternion?`、`scale?`、`visible?`、`mat?: { trans?; matte?; emissive?; opacity? }`。
| 组件 | 额外参数 | 说明 |
|---|---|---|
| `Brick` | `w, d, h?, tile?` | 方砖 w×d 凸点，高默认 1.2；tile 光面 |
| `Plate` | `w, d, tile?` | 板，高 0.4 |
| `RoundBrick` | `r, h?` | 圆砖，r = 0.5（1×1）或 1（2×2） |
| `ConeBrick` | `r, h` | 锥头（火箭头、塔尖） |
| `SlopeBrick` | `len, h?, d?` | 楔形，沿 +x 伸出（尾翼） |
| `RoofBrick` | `w, d, h?` | 45° 屋顶斜坡，坡面朝 +z |
| `BrickStack` | `w, d, colors[], position?, rotation?, count?` | 一摞砖（count 控制搭到第几层） |
- 几何和材质函数（自己拼特殊零件时用）：`brickGeo(w,d,h,tile)`、`roundGeo(r,h)`、`coneGeo(r,h)`、`slopeGeo(len,h,d)`、`roofGeo(w,d,h)`、`plastic(color, opts)`（ABS：清漆 0.85、清漆粗糙度 0.07、指纹划痕粗糙度贴图；`trans` 半透明、`matte` 哑光）。

## 积木小人
`<BrickFigure position rotY pose suit trim visor buttons antenna pack scale visible />`
- 全由积木拼成：1×1 方砖腿、2×2 砖身体、1×1 圆砖手臂、2×2 圆砖头盔 + 弧形深色面罩 + 发光眼睛 + 红色天线灯。高 `FIGURE_H = 8.4`，髋 `HIP = 2.8`，肩 `SHOULDER = 5.6`。
- `Pose`：`armL/armR: [前后, 侧抬]`（负值向前抬，-2.9 举过头顶）、`legs: [左, 右]`、`bob`、`lean`、`sit 0~1`、`nod`（正值低头）、`look`、`tilt`、`blink`、`glow`。
- `figureHands(position, rotY, hold="up"|"front"|"down")`：手的世界坐标。积木从小人手里飞出时把它当 `flyIn` 的 `from`，飞之前小人摆抛砖姿态（双臂 -2.95），落定后 0.35 秒内摆庆祝姿态。
- 现成姿态 `POSES`：`stand`、`proud`（V 字举手）、`alarm`（双臂上甩）、`sad`（低头）、`carry`（端东西）、`cheer`（举过头）、`wave`、`think`。`walkPose(phi, amp=0.55)`；`walk(t, t0, t1, A, B, stride)` 给位置和相位；`blinkAt(t)` 每 37 格眨一次。
- `suit`、`trim` 换颜色就是不同角色（工人、厨师、机器人…）；`antenna={false}`、`pack={false}` 去掉配件。

## 动作
- `flyIn(t, { from, to, land, fly?=0.5, lift?=3.5, spin?=1, before?="hide"|"hold" })` → `{ visible, pos, rotY, rotX, landed }`：沿弧线飞来、落定过冲 0.35 格、0.17 秒回 0。t 传 `stepT(t)`。
- `shake(t, t0, dur=2, amp=0.9)` → 加到相机位置上的抖动（每 24fps 帧换一次）。
- `collapse({ bodies: [{pos: 质心, half: 半尺寸}], pivot, side?, ground?, gravity?=420, restitution?=0.28, seed? })` → `{ at(k, 秒), rest(k) }`：预计算的刚体倒塌（先绕底边倾倒，再散成独立刚体）。`centerToBase(pos, quat, h)` 把质心换成零件的底面中心。

## 特效（都是积木）
- `<BrickFlame nozzle thrust t count? length? radius? dir? light? />`：半透明橙黄圆片（4 档颜色、自发光）每个 24fps 帧重新抖动，带橙色点光。`dir=1` 向上（篝火、蜡烛、炉火）。
- `<BrickSmoke center age count? spread? color? />`：白色圆砖向外滚、长大，4.5 秒内陆续冒出。`age < 0` 不显示。

## 道具和布景
- 真实道具（真实尺寸）：`Teapot`（~19 高）、`Mug`（~12 高，`color`）、`Books`（一摞精装书，`booksHeight()` 总高）、`Pencil`。参数 `position`、`rotY`、`scale`。
- 积木布景：`Baseplate`（哑光底板 w×d，顶面 `BASEPLATE_TOP = 0.3`）、`HazardStrip`（黑黄警示条 n 格）、`BrickMoon`（灰圆板月面 + 陨石坑，顶面 `MOON_TOP`）、`PartsPile`（散落零件堆：`center, radius, count, seed, colors, avoid`）、`ContactShadow`（接触阴影斑）。

## 2D 叠层（放在 BrickStage 后面）
- `<BrickCaptions lines={[{ text, from, to, speaker? }]} />`：底部常驻的深色圆角胶囊（`rgba(18,20,26,.62)`），左侧黄色 2×1 小积木图标，白字 46px（1080p）。`speaker` 有值时是第二说话人：红色图标 + 胶囊上方小标签。秒，相对镜头开头。
- `<BrickTitle title sub? from to at? size? subColor? />`：片名按 12fps 步进弹出（0.25 秒），白色粗字 + 柔和投影，副标题积木黄。
- `<BrickIcon size? color? />`、`<EndDim from>{…}</EndDim>`（片尾压暗，里面放片名和图标）。

## 常量
`COL`（积木色）、`TRANS`（半透明件）、`FLAME`、`REAL`（真实世界：胡桃木、陶瓷、纸、布面）、`LIGHT`、`GRADE`、`FONT`、`UI`、`SNAP`。
