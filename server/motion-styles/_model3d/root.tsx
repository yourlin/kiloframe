// 由 slate-model3d 生成，不要改：固定的 3D 图片渲染工程。
// - id="Main"：多角度静态图，帧号就是 ANGLES 的下标；id="S01"：转一圈的展示视频；id="SGLB"：模型文件（GLB）；
//   id="S02"：一个动作的连续抽帧（props.action）；id="S03"：动作预览视频（素材自带的动作一个接一个地播）。
// - 影棚按风格分两套（LOOK）：product = 浅灰无缝影棚（实体产品），animation = 深蓝渐变棚加冷暖轮廓光（动画素材）；plain = 白底无地面（和参考照片比轮廓用）。
//   影棚和动作的代码在 slate/studio3d.py，视频里的三维素材用的是同一套；素材的自检（inspectAsset）只在这个工程里。
// - 灯架和环境跟着相机一起转：每个角度都是“相机不动、物体在转台上转”的打光，背面不会发暗，转圈视频里光影不跳。
import React from "react";
import { AbsoluteFill, Composition, useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { PerspectiveCamera } from "@react-three/drei";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import * as M from "../model";

const ANGLES: number[] = __ANGLES__;
const FACTORY = "__FACTORY__";
const SIZE = __SIZE__;
const TURN_FRAMES = __TURN_FRAMES__;
const TURN_FPS = __TURN_FPS__;
const TURN_SIZE = __TURN_SIZE__;
const SHEET_FRAMES = __SHEET_FRAMES__;
const SHEET_SIZE = __SHEET_SIZE__;
const LOOK = "__LOOK__" as "product" | "animation" | "plain";
const DPR_STILL = __DPR_STILL__;
const DPR_TURN = __DPR_TURN__;

__STUDIO__
__POSE__
__INSPECT__
const L = LOOKS[LOOK] || LOOKS.product;
const SHADOWS = LOOK !== "plain";
const ASSET = assetOf(M, FACTORY);
const ME = "（这个模型）";

type SceneProps = { deg: number; size: number; dpr: number; elev?: number; action?: string; time?: number; hide?: string[] };
const Scene: React.FC<SceneProps> = ({ deg, size, dpr, elev = 16, action, time = 0, hide }) => {
  // 渲的是拷贝：视频里每处用的也是拷贝，动作靠 root.getObjectByName 找节点，这里渲得出来的动作放进视频里才动得起来
  const model = React.useMemo(() => rememberRest(markShadows(ASSET.make({})).clone(true)), []);
  const hideKey = (hide || []).join(",");
  // 初始姿态下量包围盒（隐藏的部件不算）：取景在整个动作过程中不变
  const box = React.useMemo(() => { resetPose(model); hideParts(model, hide, ME); return visibleBox(model); }, [model, hideKey]);
  poseAt(model, ASSET, ME, { action, time, arrive: false, hide });
  const center = box.getCenter(new THREE.Vector3());
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const R = sphere.radius || 1;
  const rig = React.useMemo(() => makeRig(L, R, SHADOWS), [R]);
  const dist = (R / Math.sin(THREE.MathUtils.degToRad(15))) * 1.08;
  const a = THREE.MathUtils.degToRad(deg);
  const e = THREE.MathUtils.degToRad(elev);
  const pos = new THREE.Vector3(
    center.x + Math.sin(a) * Math.cos(e) * dist,
    center.y + Math.sin(e) * dist,
    center.z + Math.cos(a) * Math.cos(e) * dist,
  );
  const quat = quatLookingAt(pos, center);
  const groundY = (Number.isFinite(box.min.y) ? box.min.y : 0) - R * 0.003;
  rig.position.copy(center);
  rig.rotation.set(0, a, 0);
  return (
    <AbsoluteFill style={{ background: L.background }}>
      <ThreeCanvas width={size} height={size} dpr={dpr} shadows={SHADOWS}
        gl={{ antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: "high-performance" }}>
        <PerspectiveCamera makeDefault position={[pos.x, pos.y, pos.z]} quaternion={quat} fov={30} near={R * 0.01} far={R * 100} />
        <StudioEnv look={L} turn={a} shadows={SHADOWS} />
        <hemisphereLight args={[L.hemi[0], L.hemi[1], L.hemi[2]]} />
        <primitive object={rig} />
        <StudioFloor look={L} kind={L.floor} center={center} y={groundY} R={R} />
        <primitive object={model} />
      </ThreeCanvas>
    </AbsoluteFill>
  );
};

// ---- 模型文件（GLB）----
type Glb = { b64: string; meshes: number; triangles: number; bytes: number };
type GlbProps = { glb: Glb | null };
const Empty: React.FC<GlbProps> = () => null;

// 重复零件（InstancedMesh）展开成共用几何体的普通网格：不然 GLB 要求查看器支持 EXT_mesh_gpu_instancing，有的软件打不开
function expandInstances(root: THREE.Object3D) {
  const list: THREE.InstancedMesh[] = [];
  root.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh) list.push(o as THREE.InstancedMesh); });
  for (const im of list) {
    const g = new THREE.Group();
    g.name = im.name;
    g.position.copy(im.position); g.quaternion.copy(im.quaternion); g.scale.copy(im.scale);
    g.userData = im.userData;
    const m = new THREE.Matrix4();
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m);
      const mesh = new THREE.Mesh(im.geometry, im.material);
      mesh.name = im.name ? `${im.name}-${i}` : "";
      m.decompose(mesh.position, mesh.quaternion, mesh.scale);
      g.add(mesh);
    }
    if (im.parent) { im.parent.add(g); im.parent.remove(im); }
  }
}

// 只画背面的网格（side: BackSide，卡通描边用的“反壳”）：glTF 的材质只有单面和双面，没有“只画背面”，原样导出会变成正面朝外的壳，
// 把模型整个盖住（2026-11-13 用户的萨满素材在三维查看里是一团黑：118 层描边反壳都成了黑壳）。
// 导出前把这些网格的三角形绕序反过来、法线取反、材质改成正面：画出来的还是原来那些面，查看器里描边照旧
function flipBackFaces(root: THREE.Object3D) {
  const geos = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  const mats = new Map<THREE.Material, THREE.Material>();
  const front = (m: THREE.Material) => {
    let f = mats.get(m);
    if (!f) { f = m.clone(); f.side = THREE.FrontSide; mats.set(m, f); }
    return f;
  };
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (!list.length || !list.every((m) => m && m.side === THREE.BackSide)) return;   // 多材质里只有一部分是背面的不动
    let g = geos.get(mesh.geometry);
    if (!g) {
      g = mesh.geometry.clone();
      const n = g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0);
      const idx = new (n > 65535 ? Uint32Array : Uint16Array)(n);
      for (let i = 0; i + 2 < n; i += 3) {
        const a = g.index ? g.index.getX(i) : i, b = g.index ? g.index.getX(i + 1) : i + 1, c = g.index ? g.index.getX(i + 2) : i + 2;
        idx[i] = a; idx[i + 1] = c; idx[i + 2] = b;
      }
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      const nor = g.attributes.normal;
      if (nor) {
        const flipped = nor.clone();
        for (let i = 0; i < flipped.count; i++) flipped.setXYZ(i, -nor.getX(i), -nor.getY(i), -nor.getZ(i));
        g.setAttribute("normal", flipped);
      }
      geos.set(mesh.geometry, g);
    }
    mesh.geometry = g;
    mesh.material = Array.isArray(mesh.material) ? list.map(front) : front(list[0]);
  });
}

async function exportGlb(): Promise<Glb> {
  const root = ASSET.make({});
  expandInstances(root);
  flipBackFaces(root);
  root.updateMatrixWorld(true);
  let meshes = 0, triangles = 0;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    meshes += 1;
    const g = mesh.geometry;
    triangles += g.index ? g.index.count / 3 : (g.attributes.position ? g.attributes.position.count : 0) / 3;
  });
  const out = await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: true, maxTextureSize: 2048 });
  const u8 = new Uint8Array(out as ArrayBuffer);
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(u8.subarray(i, i + 0x8000)));
  return { b64: btoa(s), meshes, triangles: Math.round(triangles), bytes: u8.length };
}

// ---- 多角度静态图；顺带把素材的检查结果（三角形数、动作清单、不符合约定的地方）放在 props.report 里交回去 ----
type MainProps = { report: unknown };
const Main: React.FC<MainProps> = () => {
  const frame = useCurrentFrame();
  return <Scene deg={ANGLES[Math.max(0, Math.min(ANGLES.length - 1, frame))] ?? 0} size={SIZE} dpr={DPR_STILL} />;
};
// 转圈视频：从正面开始，匀速转一整圈（最后一帧不重复第一帧，循环播放不顿）
const Turn: React.FC = () => <Scene deg={(useCurrentFrame() / TURN_FRAMES) * 360} size={TURN_SIZE} dpr={DPR_TURN} />;

// ---- 动作 ----
type ActProps = { action: string; deg: number; hide: string[] };
const spanOfAction = (name: string) => spanOf(infoOf(ASSET, name));
// 连续抽帧：循环动作把一个周期分成 SHEET_FRAMES 份（最后一帧不重复第一帧），一次性动作从开始取到做完
const Sheet: React.FC<ActProps> = ({ action, deg, hide }) => {
  const f = useCurrentFrame();
  const { once, span } = spanOfAction(action);
  const time = (f / (once ? SHEET_FRAMES - 1 : SHEET_FRAMES)) * span;
  // 每格左上角印上这一帧的动作时间（秒），拼图里对照姿态用
  return (
    <AbsoluteFill>
      <Scene deg={deg} size={SHEET_SIZE} dpr={1} elev={10} action={action || undefined} time={time} hide={hide} />
      <div style={{ position: "absolute", left: 10, top: 8, padding: "2px 8px", borderRadius: 6, background: "rgba(0,0,0,.55)", color: "#fff", font: "600 22px/1.3 Inter, sans-serif", fontVariantNumeric: "tabular-nums" }}>
        {`${f + 1} · ${time.toFixed(2)}s`}
      </div>
    </AbsoluteFill>
  );
};
// 动作预览视频：每个动作播一小段（循环动作播两秒多、取整周期；一次性动作做完再停 0.7 秒），最多 __SHEET_ACTIONS__ 个
function actionsPlan() {
  let at = 0;
  const segs = Object.keys(ASSET.actions).filter((n) => typeof ASSET.actions[n] === "function").slice(0, __SHEET_ACTIONS__).map((name) => {
    const { once, span } = spanOfAction(name);
    const len = once ? Math.min(5, span + 0.7) : Math.min(4, Math.max(1, Math.round(2.4 / span)) * span);
    const seg = { name, start: at, len };
    at += len;
    return seg;
  });
  return { segs, total: at };
}
const ActionsVideo: React.FC<ActProps> = ({ deg, hide }) => {
  const t = useCurrentFrame() / TURN_FPS;
  const { segs } = React.useMemo(actionsPlan, []);
  const seg = [...segs].reverse().find((s) => t >= s.start) || segs[0];
  return <Scene deg={deg} size={TURN_SIZE} dpr={DPR_TURN} elev={12} action={seg?.name} time={seg ? t - seg.start : 0} hide={hide} />;
};
const ACT: ActProps = { action: "", deg: 35, hide: [] };

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="Main" component={Main} durationInFrames={ANGLES.length} fps={1} width={SIZE} height={SIZE} defaultProps={{ report: null } as MainProps}
      calculateMetadata={async () => ({ props: { report: inspectAsset(ASSET) } })} />
    <Composition id="S01" component={Turn} durationInFrames={TURN_FRAMES} fps={TURN_FPS} width={TURN_SIZE} height={TURN_SIZE} />
    <Composition id="S02" component={Sheet} durationInFrames={SHEET_FRAMES} fps={1} width={SHEET_SIZE} height={SHEET_SIZE} defaultProps={ACT} />
    <Composition id="S03" component={ActionsVideo} durationInFrames={1} fps={TURN_FPS} width={TURN_SIZE} height={TURN_SIZE} defaultProps={ACT}
      calculateMetadata={async () => ({ durationInFrames: Math.max(1, Math.round(actionsPlan().total * TURN_FPS)) })} />
    <Composition id="SGLB" component={Empty} durationInFrames={1} fps={1} width={16} height={16} defaultProps={{ glb: null } as GlbProps}
      calculateMetadata={async () => ({ props: { glb: await exportGlb() } })} />
  </>
);
