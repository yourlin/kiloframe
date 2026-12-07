// 由 slate-remotion 生成，不要改：把素材库里的 3D 图片（input/models/，代码在 src/models/）摆进画面的共用组件。
// 素材是真三维：每一帧按传进来的参数现算，转、换机位、推近、摆位置都精确到帧；影棚和做 3D 图片时是同一套。
// 素材自带动作时还能播动作、按动作时间线走位、隐藏可选部件、单独控制某个节点。用法见做片手册“三维素材”一节。
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { PerspectiveCamera } from "@react-three/drei";
import * as THREE from "three";
__IMPORTS__
__STUDIO__
__POSE__
const REGISTRY: Record<string, { id: string; name: string; style: "product" | "animation"; asset: Asset }> = {
__REGISTRY__};

export type Model3DInfo = { id: string; name: string; style: "product" | "animation"; actions: Record<string, ActionMeta>; optional: string[] };
/** 这支片子能用的三维素材：编号、名称、风格、自带的动作、可以隐藏的部件。动作的写法和 input/models/index.json 里一样：
 * 循环动作 { loop, period, speed? }，一次性动作 { duration, hold?, distance? }；speed、distance 只有会往前走的动作才有 */
export const MODELS: Model3DInfo[] = Object.values(REGISTRY).map((m) => ({
  id: m.id, name: m.name, style: m.style,
  actions: Object.fromEntries(Object.keys(m.asset.actions).filter((k) => typeof m.asset.actions[k] === "function").map((k) => [k, actionSummary(m.asset, k)])),
  optional: Array.isArray(m.asset.info.optional) ? m.asset.info.optional.filter((n) => typeof n === "string") : [],
}));

// 同一个素材只建一次（每个渲染页面各建一次），每处用到的地方拿一份拷贝（几何体和材质共用）
const _protos = new Map<string, THREE.Object3D>();
function instance(id: string): THREE.Object3D {
  let p = _protos.get(id);
  if (!p) {
    const m = REGISTRY[id];
    if (!m) throw new Error(`没有三维素材 ${id}：看 input/models/index.json 里的编号`);
    p = markShadows(m.asset.make({}));
    _protos.set(id, p);
  }
  return rememberRest(p.clone(true));
}

export type Model3DProps = {
  /** 素材编号（input/models/index.json 里的 m01、m02……） */
  id: string;
  /** 素材在转台上转过的角度（度）：0 是正面朝镜头，90 是正面朝画面右边，-90 朝左边。灯光不跟着转 */
  turn?: number;
  /** 相机：deg 水平绕到素材的哪一侧（0 正面，90 右侧面，180 背面），elev 俯仰（度，默认 16），dist 距离倍数（1 刚好装下整个素材，越小越近） */
  cam?: { deg?: number; elev?: number; dist?: number };
  /** 素材摆放的位置在画面里的哪儿：0 是正中；x 为 1 时在画面右边缘，-1 在左边缘；y 为 1 在上边缘 */
  x?: number;
  y?: number;
  /** 大小倍数（等于把相机拉近）：1 是装下整个素材 */
  scale?: number;
  opacity?: number;
  /** 影棚：默认用素材自己的风格 */
  look?: "product" | "animation";
  /** 画上影棚的背景（渐变）。默认 false：背景透明，叠在这一镜别的内容上面 */
  backdrop?: boolean;
  /** 脚下的阴影。默认 true；悬浮、飞行的素材传 false */
  ground?: boolean;
  /** 清晰度倍数，默认 1；素材占满画面的特写可以用 1.5 */
  dpr?: number;
  /** 原地播素材自带的一个动作（动作名见 MODELS 或 input/models/index.json） */
  action?: string;
  /** 动作时间线：一段接一段地播，交接处自动过渡；素材按自己报的速度沿正面往前走，脚步（车轮）和位移对得上。
   * 每段可以给 duration（秒）：循环动作不给就播一个周期，一次性动作不给就播完；最后一段不给就一直播（一次性动作做完后停住） */
  timeline?: Array<{ action: string; duration?: number }>;
  /** 动作播到第几秒。默认是这个组件所在的 <Sequence> 里的当前时间（frame / fps），一般不用传 */
  time?: number;
  /** 用动作时间线时：true（默认）表示走完有时长的那些段以后，正好到达摆放的位置（从远处过来）；false 表示从摆放的位置出发 */
  arrive?: boolean;
  /** 镜头跟着素材走（跟拍）：素材留在摆放的位置，children 里的东西按素材的速度往后退。默认 false：镜头不动，素材在画面里走 */
  follow?: boolean;
  /** 沿素材的正面再多走多远（模型单位），想自己控制位移时用 */
  advance?: number;
  /** 隐藏的可选部件（素材清单 optional 里的名字），比如底座 */
  hide?: string[];
  /** 单独控制某个节点，在动作之后叠加：{ 节点名: { rx, ry, rz }（度） } */
  parts?: Record<string, { rx?: number; ry?: number; rz?: number }>;
  /** 和素材处在同一个三维空间里的东西（路面标线、道具、粒子，用 three 的 <mesh> 写）：坐标原点在素材摆放位置的地面上，
   * +Z 是素材的正面（它往前走的方向），+Y 向上，单位和素材一样；它们不跟着素材走，会被素材挡住、也能挡住素材 */
  children?: React.ReactNode;
};

export const Model3D: React.FC<Model3DProps> = ({ id, turn = 0, cam, x = 0, y = 0, scale = 1, opacity = 1, look, backdrop = false, ground = true, dpr = 1,
  action, timeline, time, arrive = true, follow = false, advance = 0, hide, parts, children }) => {
  const { width, height, fps } = useVideoConfig();
  const frame = useCurrentFrame();
  const info = REGISTRY[id];
  if (!info) throw new Error(`没有三维素材 ${id}：看 input/models/index.json 里的编号`);
  const L = LOOKS[look || info.style];
  const model = React.useMemo(() => instance(id), [id]);
  const hideKey = (hide || []).join(",");
  // 初始姿态下（隐藏的部件不算）量包围盒：取景和地面在整个动作过程中不跟着变
  const { pivot, center, R, groundY } = React.useMemo(() => {
    const g = new THREE.Group(), holder = new THREE.Group();
    holder.add(model); g.add(holder);
    resetPose(model); hideParts(model, hide, id);
    const box = visibleBox(model);
    const c = box.getCenter(new THREE.Vector3());
    const r = box.getBoundingSphere(new THREE.Sphere()).radius || 1;
    holder.position.set(-c.x, 0, -c.z);   // 素材绕自己包围盒的中轴转（原点不一定在正中）
    return { pivot: g, center: c, R: r, groundY: (Number.isFinite(box.min.y) ? box.min.y : 0) - r * 0.003 };
  }, [model, hideKey]);
  // 每帧：回到初始姿态 → 隐藏可选部件 → 播动作（或动作时间线）→ 叠加单独控制
  const gone = poseAt(model, info.asset, id, { action, timeline, time: time ?? frame / fps, arrive, hide }) + (Number(advance) || 0);
  for (const [name, r] of Object.entries(parts || {})) {
    const o = nodeOf(model, name, id);
    o.rotation.x += THREE.MathUtils.degToRad(r.rx || 0); o.rotation.y += THREE.MathUtils.degToRad(r.ry || 0); o.rotation.z += THREE.MathUtils.degToRad(r.rz || 0);
  }
  const rig = React.useMemo(() => makeRig(L, R, true), [L, R]);
  const fov = 30;
  // 画面是竖的时候按宽度装下素材
  const half = Math.min(Math.tan(THREE.MathUtils.degToRad(fov / 2)), Math.tan(THREE.MathUtils.degToRad(fov / 2)) * (width / height));
  const dist = (R / Math.sin(Math.atan(half))) * 1.08 * (cam?.dist ?? 1) / Math.max(0.05, scale);
  const a = THREE.MathUtils.degToRad(cam?.deg ?? 0);
  const e = THREE.MathUtils.degToRad(cam?.elev ?? 16);
  const pos = new THREE.Vector3(center.x + Math.sin(a) * Math.cos(e) * dist, center.y + Math.sin(e) * dist, center.z + Math.cos(a) * Math.cos(e) * dist);
  const quat = quatLookingAt(pos, center);
  // 摆位置：相机连同视线一起横移、升降（素材在画面里往反方向走），不改变朝向，所以素材不会被拉斜
  if (x || y) {
    const q = new THREE.Quaternion(quat[0], quat[1], quat[2], quat[3]);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const tv = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    pos.addScaledVector(right, -x * dist * tv * (width / height)).addScaledVector(up, -y * dist * tv);
  }
  // 素材沿自己的正面（转过 turn 以后的 +Z）走了 gone 这么远；灯架、阴影和影棚地面跟着素材走，跟拍时相机也跟着
  const tr = THREE.MathUtils.degToRad(turn);
  const walk = new THREE.Vector3(Math.sin(tr) * gone, 0, Math.cos(tr) * gone);
  const at = center.clone().add(walk);
  if (follow) pos.add(walk);
  pivot.position.set(at.x, 0, at.z);
  pivot.rotation.set(0, tr, 0);
  rig.position.copy(at);
  rig.rotation.set(0, a, 0);
  const floor = !ground ? "none" : backdrop ? L.floor : "shadow";
  return (
    <AbsoluteFill style={{ background: backdrop ? L.background : "transparent", opacity }}>
      <ThreeCanvas width={width} height={height} dpr={dpr} shadows gl={{ antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: "high-performance" }}>
        <PerspectiveCamera makeDefault position={[pos.x, pos.y, pos.z]} quaternion={quat} fov={fov} near={R * 0.01} far={R * 400} />
        <StudioEnv look={L} turn={a} shadows />
        <hemisphereLight args={[L.hemi[0], L.hemi[1], L.hemi[2]]} />
        <primitive object={rig} />
        <StudioFloor look={L} kind={floor} center={at} y={groundY} R={R} />
        <group position={[center.x, groundY, center.z]} rotation={[0, tr, 0]}>{children}</group>
        <primitive object={pivot} />
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
