// ---------- 可动素材：姿态、动作、位移（3D 图片和视频里的三维素材共用）----------
// 约定（3D 图片手册 2.4）：会动的部分挂在起了名字的节点上；export const actions = { 名字(root, t) }，t 是秒，写“这一刻的姿态”；
// export const info = { actions: { 名字: { loop, period } 或 { duration }, … }, optional: [可以隐藏的部件] }；
// 可选的 export const motion = { 名字: (t) => 走了多远 }（沿素材的 +Z，模型单位），不写就按清单里的 speed 匀速走
type ActionMeta = { loop?: boolean; period?: number; duration?: number; speed?: number; distance?: number; hold?: boolean; note?: string };
type ActionFn = (root: THREE.Object3D, t: number) => void;
type AssetInfo = { actions?: Record<string, ActionMeta>; optional?: string[]; notes?: string };
type Asset = { make: (o: object) => THREE.Object3D; actions: Record<string, ActionFn>; motion: Record<string, (t: number) => number>; info: AssetInfo };
type Clip = { action: string; duration?: number };

const _obj = (x: unknown) => (x && typeof x === "object" ? x : {}) as any;
function assetOf(mod: any, factory: string): Asset {
  return { make: mod[factory], actions: _obj(mod.actions), motion: _obj(mod.motion), info: _obj(mod.info) };
}
// 记下每个节点的初始姿态；每一帧先回到初始姿态，再播动作（动作只能改节点的位置、旋转、缩放、显隐）
function rememberRest(root: THREE.Object3D) {
  root.traverse((o) => { o.userData.slateRest = { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), v: o.visible }; });
  return root;
}
function resetPose(root: THREE.Object3D) {
  root.traverse((o) => { const r = o.userData.slateRest; if (r) { o.position.copy(r.p); o.quaternion.copy(r.q); o.scale.copy(r.s); o.visible = r.v; } });
}
function namedNodes(root: THREE.Object3D) {
  const out: string[] = [];
  root.traverse((o) => { if (o.name && o !== root && !out.includes(o.name)) out.push(o.name); });
  return out;
}
function nodeOf(root: THREE.Object3D, name: string, id: string) {
  const o = root.getObjectByName(name);
  if (!o) throw new Error(`三维素材 ${id} 没有叫 ${name} 的节点；它有：${namedNodes(root).slice(0, 40).join("、") || "无"}`);
  return o;
}
function hideParts(root: THREE.Object3D, names: string[] | undefined, id: string) {
  for (const n of names || []) nodeOf(root, n, id).visible = false;
}
// 只算看得见的部件的包围盒（隐藏的底座不算）
function visibleBox(root: THREE.Object3D) {
  root.updateWorldMatrix(true, true);
  const box = new THREE.Box3();
  const one = new THREE.Box3();
  const walk = (n: THREE.Object3D) => {
    if (!n.visible) return;
    const o = n as any, g = o.geometry;
    if (g !== undefined) {   // 和 Box3.expandByObject 一样的算法：重复零件（InstancedMesh）自己带包围盒，要用它的
      if (o.boundingBox !== undefined) { if (o.boundingBox === null) o.computeBoundingBox(); one.copy(o.boundingBox); }
      else { if (g.boundingBox === null) g.computeBoundingBox(); one.copy(g.boundingBox); }
      box.union(one.applyMatrix4(n.matrixWorld));
    }
    n.children.forEach(walk);
  };
  walk(root);
  if (box.isEmpty()) box.setFromObject(root);
  return box;
}
// 一个动作在素材清单（info.actions）里写的那一条；没写就是空的
const infoOf = (asset: Asset, action: string): ActionMeta => _obj(_obj(asset.info.actions)[action]);
function metaOf(asset: Asset, action: string, id: string): ActionMeta {
  if (typeof asset.actions[action] !== "function") throw new Error(`三维素材 ${id} 没有动作 ${action}；它有：${Object.keys(asset.actions).join("、") || "无"}`);
  return infoOf(asset, action);
}
const isOnce = (m: ActionMeta) => !m.loop && m.duration != null && m.duration > 0;
// 一个动作播一遍多长（秒）、是不是一次性的：一次性动作是 duration，循环动作是一个周期 period（没写按 1 秒）。
// Python 那边拼动作抽帧时用同一个口径（slate/model3d.py 的 _span）
const spanOf = (m: ActionMeta) => { const once = isOnce(m); return { once, span: once ? m.duration! : Number(m.period) || 1 }; };
// 播一个动作到 u 秒：一次性动作做完以后停在最后的姿态（清单里写了 hold 的，动作自己负责做完以后的样子，比如保持姿势带呼吸）
function play(root: THREE.Object3D, asset: Asset, action: string, meta: ActionMeta, u: number) {
  // nosemgrep: unsafe-dynamic-method -- metaOf() checked that the asset defines this action; asset code runs in the render sandbox anyway
  asset.actions[action](root, Math.max(0, isOnce(meta) && !meta.hold ? Math.min(u, meta.duration!) : u));
}
// 这个动作播到 u 秒时，素材沿自己的正面（+Z）走了多远
function travelOf(asset: Asset, action: string, u: number, meta: ActionMeta) {
  const t = Math.max(0, isOnce(meta) ? Math.min(u, meta.duration!) : u);
  // nosemgrep: unsafe-dynamic-method -- result is checked to be a function before the call; asset code runs in the render sandbox anyway
  const f = asset.motion[action];
  if (typeof f === "function") { const d = Number(f(t)); return Number.isFinite(d) ? d : 0; }
  return (Number(meta.speed) || 0) * t;
}
const _num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? Math.round(x * 10000) / 10000 : undefined);
// 一个动作在清单里的样子：循环动作 { loop, period, speed? }，一次性动作 { duration, hold?, distance? }，加一句说明。
// speed、distance 按素材自己报的位移算（motion 优先，其次是清单里的 speed）；motion 出错时当成不走
function actionSummary(asset: Asset, name: string): ActionMeta {
  const m = infoOf(asset, name);
  const { once, span } = spanOf(m);
  let dist = 0;
  try { dist = travelOf(asset, name, span, m); } catch { dist = 0; }
  return { ...(once ? { duration: _num(m.duration), ...(m.hold ? { hold: true } : {}), ...(Math.abs(dist) > 1e-6 ? { distance: _num(dist) } : {}) }
    : { loop: true, period: _num(span), ...(Math.abs(dist) > 1e-6 ? { speed: _num(dist / span) } : {}) }),
    ...(typeof m.note === "string" && m.note ? { note: m.note.slice(0, 160) } : {}) };
}
const BLEND_S = 0.15;   // 两个动作交接处的过渡
type PoseSnap = Map<THREE.Object3D, { p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3; v: boolean }>;
function snapPose(root: THREE.Object3D): PoseSnap {
  const m: PoseSnap = new Map();
  root.traverse((o) => { m.set(o, { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), v: o.visible }); });
  return m;
}
// 摆好这一刻的姿态，返回素材沿正面走到了多远。
// 单个动作：action + time，原地做（位移是 0）。动作时间线：timeline + time，一段接一段，交接处过渡；位移按素材自己报的走。
// arrive 为 true 时，时间线里有时长的那些段走完，素材正好到达摆放的位置
function poseAt(root: THREE.Object3D, asset: Asset, id: string, o: { action?: string; timeline?: Clip[]; time: number; arrive: boolean; hide?: string[] }) {
  resetPose(root);
  hideParts(root, o.hide, id);
  const t = Math.max(0, Number(o.time) || 0);
  if (o.timeline && o.timeline.length) {
    const clips = o.timeline.map((c, i) => {
      const meta = metaOf(asset, c.action, id);
      const open = i === o.timeline!.length - 1 && c.duration == null;   // 最后一段没给时长：循环动作一直播，一次性动作做完后停住
      const len = c.duration != null ? Math.max(0, Number(c.duration) || 0) : spanOf(meta).span;
      return { action: c.action, meta, len, open };
    }).filter((c) => c.open || c.len > 0);   // 0 秒的段不播（不然过渡会从它的第 0 秒起跳）
    if (!clips.length) return 0;
    let start = 0, done = 0, i = 0;
    while (i < clips.length - 1 && t >= start + clips[i].len) { done += travelOf(asset, clips[i].action, clips[i].len, clips[i].meta); start += clips[i].len; i += 1; }
    const c = clips[i];
    const u = c.open ? t - start : Math.min(t - start, c.len);
    play(root, asset, c.action, c.meta, u);
    const blend = c.open ? BLEND_S : Math.min(BLEND_S, c.len);   // 很短的段：过渡在这一段里做完
    if (i > 0 && u < blend) {
      const now = snapPose(root);
      resetPose(root);
      play(root, asset, clips[i - 1].action, clips[i - 1].meta, clips[i - 1].len);
      const k = u / blend;
      now.forEach((v, n) => {   // 从上一段结束时的姿态过渡到这一段的姿态；显隐直接用这一段的
        n.position.lerp(v.p, k); n.quaternion.slerp(v.q, k); n.scale.lerp(v.s, k); n.visible = v.v;
      });
    }
    const total = clips.reduce((sum, x) => sum + (x.open && !isOnce(x.meta) ? 0 : travelOf(asset, x.action, x.len, x.meta)), 0);
    const gone = done + travelOf(asset, c.action, u, c.meta);
    return o.arrive ? gone - total : gone;
  }
  if (o.action) play(root, asset, o.action, metaOf(asset, o.action, id), t);
  return 0;
}
