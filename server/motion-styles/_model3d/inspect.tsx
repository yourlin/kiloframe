// ---------- 素材自检（只在 3D 图片的渲染工程里；要用 POSE_TSX 里的姿态和动作代码）----------
// 检查素材、列出清单（做 3D 图片时每一轮都跑）：三角形数、动作、可以隐藏的部件、起了名字的节点，以及不符合约定的地方。
// 名字的写法和几个上限（12 个动作、12 个可隐藏部件、80 个节点、说明 160 字、注意事项 400 字）和 slate/studio3d.py 的 NAME_RE、MAX_* 一致
const NAME_RE = /^[a-zA-Z][a-zA-Z0-9]{0,31}$/;
function poseBroken(root: THREE.Object3D) {
  let bad = "";
  root.traverse((o) => {
    if (bad) return;
    const v = [o.position.x, o.position.y, o.position.z, o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w, o.scale.x, o.scale.y, o.scale.z];
    if (v.some((x) => !Number.isFinite(x))) bad = o.name || "（没起名字的节点）";
  });
  return bad;
}
// 两个姿态差在哪个节点上（没有差别返回空串）。tight 为 true 时有一点点不同就算（查动作有没有改动节点），否则是看得出来的差别（查循环首尾）
function poseGap(a: PoseSnap, root: THREE.Object3D, R: number, tight = false) {
  const [dp, dq, ds] = tight ? [R * 1e-6, 1 - 1e-10, 1e-6] : [R * 0.004, 0.9998, 0.004];
  let worst = "";
  root.traverse((o) => {
    const p = a.get(o);
    if (worst || !p) return;
    if (p.p.distanceTo(o.position) > dp || Math.abs(p.q.dot(o.quaternion)) < dq || p.s.distanceTo(o.scale) > ds || p.v !== o.visible) worst = o.name || "（没起名字的节点）";
  });
  return worst;
}
// problems 是不符合约定、必须改的；warnings 是可疑的，看一眼再决定
function inspectAsset(asset: Asset) {
  const problems: string[] = [], warnings: string[] = [];
  const out: any = { meshes: 0, triangles: 0, size: null, actions: {}, optional: [], nodes: [], problems, warnings };
  let root: THREE.Object3D;
  try {
    const made = asset.make({});
    if (!made || !(made as THREE.Object3D).isObject3D) { problems.push("工厂函数没有返回 THREE.Group"); return out; }
    root = rememberRest(made.clone(true));   // 在拷贝上查：视频里每处用的都是拷贝，动作只能靠 root.getObjectByName 找节点
  } catch (e) {
    problems.push(`建模出错：${String((e as Error)?.message || e).slice(0, 300)}`);
    return out;
  }
  const seen = new Map<string, number>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      const g = mesh.geometry, n = (mesh as unknown as THREE.InstancedMesh).isInstancedMesh ? (mesh as unknown as THREE.InstancedMesh).count : 1;
      out.meshes += n;
      out.triangles += n * (g.index ? g.index.count / 3 : (g.attributes.position ? g.attributes.position.count : 0) / 3);
    }
    if (o.name && o !== root) seen.set(o.name, (seen.get(o.name) || 0) + 1);
  });
  out.triangles = Math.round(out.triangles);
  const box = visibleBox(root), sz = box.getSize(new THREE.Vector3());
  const R = box.getBoundingSphere(new THREE.Sphere()).radius || 1;
  out.size = { width: _num(sz.x), height: _num(sz.y), depth: _num(sz.z), radius: _num(R) };
  out.nodes = [...seen.keys()].filter((n) => NAME_RE.test(n)).slice(0, 80);
  const dup = [...seen.entries()].filter(([, c]) => c > 1).map(([n]) => n);
  const metas = _obj(asset.info.actions);
  for (const name of Object.keys(asset.actions).slice(0, 12)) {
    const fn = asset.actions[name], m: ActionMeta = _obj(metas[name]);
    if (typeof fn !== "function") { problems.push(`actions.${name} 不是函数`); continue; }
    if (!NAME_RE.test(name)) { problems.push(`动作名 ${name} 只能用英文字母和数字（小驼峰）`); continue; }
    const { once, span } = spanOf(m), period = Number(m.period) || 0;
    if (!metas[name]) problems.push(`动作 ${name} 没有写进清单 info.actions`);
    else if (!once && !(m.loop && period > 0)) problems.push(`动作 ${name} 的清单要么写 loop: true 和 period（循环一次几秒），要么写 duration（一次性动作几秒）`);
    try {
      resetPose(root);
      const rest = snapPose(root);
      let first: PoseSnap | null = null, moved = false;
      for (const t of [0, span * 0.37, span * 0.71, span]) {
        resetPose(root);
        fn(root, t);
        const bad = poseBroken(root);
        if (bad) { problems.push(`动作 ${name} 在 ${t.toFixed(2)} 秒时把节点 ${bad} 算成了 NaN`); break; }
        if (poseGap(rest, root, R, true)) moved = true;
        if (t === 0) first = snapPose(root);
        else if (t === span && !once && m.loop && first) {
          const gap = poseGap(first, root, R);
          if (gap) warnings.push(`循环动作 ${name} 首尾可能接不上：第 0 秒和第 ${span} 秒（period）时节点 ${gap} 的姿态不一样。一直转的零件让它在一个周期里转整圈；它要是转过一个对称的角度、看上去一样，可以不改`);
        }
      }
      if (!moved) problems.push(`动作 ${name} 没有改动任何节点：动作里要用 root.getObjectByName(…) 找节点（视频里用的是模型的拷贝，建模时留下的变量指不到它）`);
    } catch (e) {
      problems.push(`动作 ${name} 运行出错：${String((e as Error)?.message || e).slice(0, 200)}`);
    }
    const mf = asset.motion[name];
    if (typeof mf === "function") {
      try {
        if ([0, span * 0.5, span].some((t) => !Number.isFinite(Number(mf(t))))) problems.push(`motion.${name} 要返回数字（走了多远）`);
        else if (Math.abs(Number(mf(0))) > R * 0.01) problems.push(`motion.${name}(0) 应该是 0`);
      } catch (e) {
        problems.push(`motion.${name} 运行出错：${String((e as Error)?.message || e).slice(0, 200)}`);
      }
    }
    out.actions[name] = actionSummary(asset, name);
  }
  if (Object.keys(asset.actions).length > 12) warnings.push("动作超过 12 个，只认前 12 个");
  resetPose(root);
  for (const name of Object.keys(metas)) if (typeof asset.actions[name] !== "function") problems.push(`清单 info.actions 里的 ${name} 没有对应的动作函数`);
  for (const name of Object.keys(asset.motion)) if (typeof asset.actions[name] !== "function") problems.push(`motion.${name} 没有对应的动作`);
  for (const n of Array.isArray(asset.info.optional) ? asset.info.optional.slice(0, 12) : []) {
    if (typeof n !== "string" || !NAME_RE.test(n)) problems.push(`清单 info.optional 里的部件名 ${String(n).slice(0, 40)} 只能用英文字母和数字（小驼峰），节点也要改成同一个名字`);
    else if (!root.getObjectByName(n)) problems.push(`清单 info.optional 里的部件 ${n} 找不到同名的节点`);
    else out.optional.push(n);
  }
  const used = dup.filter((n) => out.optional.includes(n));
  if (used.length) problems.push(`节点名重复：${used.join("、")}（按名字只能找到第一个）`);
  if (typeof asset.info.notes === "string" && asset.info.notes) out.notes = asset.info.notes.slice(0, 400);
  out.problems = problems.slice(0, 12);
  out.warnings = warnings.slice(0, 8);
  return out;
}
