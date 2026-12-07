import * as THREE from 'three';

// 四缸直列汽油发动机教学模型（单位 m，+Y 上，+Z 进气侧正面，曲轴沿 X，-X 正时端，+X 飞轮端）
export function createInlineFourEngineModel(options = {}) {
  const root = new THREE.Group();
  root.name = 'inline-four-engine';
  const nodes = {};
  const meshes = {};

  // ---------- 材质 ----------
  const M = {
    block: new THREE.MeshStandardMaterial({ color: 0x969ca4, metalness: 0.7, roughness: 0.55 }),
    head: new THREE.MeshStandardMaterial({ color: 0xc8ccd1, metalness: 0.8, roughness: 0.4 }),
    cover: new THREE.MeshPhysicalMaterial({ color: 0xd8dadd, metalness: 0.85, roughness: 0.3, clearcoat: 0.3 }),
    intake: new THREE.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.3, roughness: 0.55 }),
    exhaust: new THREE.MeshStandardMaterial({ color: 0x5b4a40, metalness: 0.6, roughness: 0.7 }),
    plastic: new THREE.MeshStandardMaterial({ color: 0x1d1f22, metalness: 0.0, roughness: 0.65 }),
    pan: new THREE.MeshStandardMaterial({ color: 0x3d4148, metalness: 0.5, roughness: 0.5 }),
    piston: new THREE.MeshStandardMaterial({ color: 0xcfd2d6, metalness: 0.9, roughness: 0.3 }),
    rod: new THREE.MeshStandardMaterial({ color: 0x6f757c, metalness: 1.0, roughness: 0.4 }),
    crank: new THREE.MeshStandardMaterial({ color: 0x8d9399, metalness: 1.0, roughness: 0.35 }),
    flywheel: new THREE.MeshStandardMaterial({ color: 0x50555b, metalness: 1.0, roughness: 0.45 }),
    belt: new THREE.MeshStandardMaterial({ color: 0x151515, metalness: 0.0, roughness: 0.9 }),
    gasket: new THREE.MeshStandardMaterial({ color: 0x6a6a5a, metalness: 0.2, roughness: 0.8 }),
    filter: new THREE.MeshStandardMaterial({ color: 0x1f4fa0, metalness: 0.1, roughness: 0.35 }),
    cap: new THREE.MeshStandardMaterial({ color: 0xe8b100, metalness: 0.0, roughness: 0.45 }),
    coil: new THREE.MeshStandardMaterial({ color: 0x1a1a1a, metalness: 0.0, roughness: 0.55 }),
    connector: new THREE.MeshStandardMaterial({ color: 0x6b6b6b, metalness: 0.0, roughness: 0.6 }),
    steelDark: new THREE.MeshStandardMaterial({ color: 0x3a3e44, metalness: 1.0, roughness: 0.4 }),
  };

  // ---------- 工具 ----------
  const CYL_X = [-0.135, -0.045, 0.045, 0.135];
  const CRANK_Y = 0.17;
  const THROW = 0.04;
  const ROD_LEN = 0.15;
  const PIN_UP = [true, false, false, true]; // 1、4 缸上止点

  function mesh(geo, mat, parent, name) {
    const m = new THREE.Mesh(geo, mat);
    if (name) m.name = name;
    parent.add(m);
    return m;
  }
  function box(w, h, d, x, y, z, mat, parent) {
    const m = mesh(new THREE.BoxGeometry(w, h, d), mat, parent);
    m.position.set(x, y, z);
    return m;
  }
  // 沿 X 轴的圆柱，x 从 x0 到 x1
  function cylX(r, x0, x1, y, z, mat, parent, seg = 24) {
    const g = new THREE.CylinderGeometry(r, r, x1 - x0, seg);
    g.rotateZ(Math.PI / 2);
    const m = mesh(g, mat, parent);
    m.position.set((x0 + x1) / 2, y, z);
    return m;
  }
  function cylY(r, y0, y1, x, z, mat, parent, seg = 24) {
    const g = new THREE.CylinderGeometry(r, r, y1 - y0, seg);
    const m = mesh(g, mat, parent);
    m.position.set(x, (y0 + y1) / 2, z);
    return m;
  }
  function cylZ(r, z0, z1, x, y, mat, parent, seg = 24) {
    const g = new THREE.CylinderGeometry(r, r, z1 - z0, seg);
    g.rotateX(Math.PI / 2);
    const m = mesh(g, mat, parent);
    m.position.set(x, y, (z0 + z1) / 2);
    return m;
  }
  // 形状在 (z, y) 平面，沿 X 挤出，x 从 x0 到 x0+depth
  function extrudeYZ(shape, depth, x0, opts = {}) {
    const g = new THREE.ExtrudeGeometry(shape, Object.assign({ depth, bevelEnabled: false, curveSegments: 16 }, opts));
    g.rotateY(-Math.PI / 2);
    g.translate(x0 + depth, 0, 0);
    return g;
  }
  // 形状在 (x, -z) 平面，沿 +Y 挤出，y 从 y0 开始
  function extrudeY(shape, depth, y0, opts = {}) {
    const g = new THREE.ExtrudeGeometry(shape, Object.assign({ depth, bevelEnabled: false, curveSegments: 12 }, opts));
    g.rotateX(-Math.PI / 2);
    g.translate(0, y0, 0);
    return g;
  }
  function roundRect(cx, cy, hw, hh, r) {
    const s = new THREE.Shape();
    s.moveTo(cx - hw + r, cy - hh);
    s.lineTo(cx + hw - r, cy - hh);
    s.quadraticCurveTo(cx + hw, cy - hh, cx + hw, cy - hh + r);
    s.lineTo(cx + hw, cy + hh - r);
    s.quadraticCurveTo(cx + hw, cy + hh, cx + hw - r, cy + hh);
    s.lineTo(cx - hw + r, cy + hh);
    s.quadraticCurveTo(cx - hw, cy + hh, cx - hw, cy + hh - r);
    s.lineTo(cx - hw, cy - hh + r);
    s.quadraticCurveTo(cx - hw, cy - hh, cx - hw + r, cy - hh);
    return s;
  }
  // 圆的凸包 -> 点列（逆时针）
  function circleHull(circles, seg = 48) {
    const pts = [];
    circles.forEach(([cx, cy, r]) => {
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
    });
    pts.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [];
    for (const p of pts) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 1e-12) lower.pop();
      lower.push(p);
    }
    const upper = [];
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 1e-12) upper.pop();
      upper.push(p);
    }
    upper.pop();
    lower.pop();
    return lower.concat(upper).map((p) => new THREE.Vector2(p[0], p[1]));
  }
  function gearShape(rOut, rRoot, n, holes = []) {
    const s = new THREE.Shape();
    const step = (Math.PI * 2) / n;
    for (let i = 0; i < n; i++) {
      const a = i * step;
      const pts = [[rRoot, a], [rOut, a + step * 0.3], [rOut, a + step * 0.5], [rRoot, a + step * 0.8]];
      pts.forEach(([r, t], k) => {
        const x = Math.cos(t) * r, y = Math.sin(t) * r;
        if (i === 0 && k === 0) s.moveTo(x, y); else s.lineTo(x, y);
      });
    }
    s.closePath();
    holes.forEach(([x, y, r]) => {
      const h = new THREE.Path();
      h.absarc(x, y, r, 0, Math.PI * 2, true);
      s.holes.push(h);
    });
    return s;
  }
  // 封闭的管子：共用顶点的环 + 两端封口
  function closedTubeGeometry(curve, seg, r, radial) {
    const frames = curve.computeFrenetFrames(seg, false);
    const pos = [];
    const idx = [];
    for (let i = 0; i <= seg; i++) {
      const P = curve.getPointAt(i / seg);
      const N = frames.normals[i], B = frames.binormals[i];
      for (let j = 0; j < radial; j++) {
        const a = (j / radial) * Math.PI * 2;
        const c = Math.cos(a), sn = Math.sin(a);
        pos.push(P.x + r * (c * N.x + sn * B.x), P.y + r * (c * N.y + sn * B.y), P.z + r * (c * N.z + sn * B.z));
      }
    }
    for (let i = 0; i < seg; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * radial + j, b = i * radial + ((j + 1) % radial);
        const c2 = a + radial, d = b + radial;
        idx.push(a, c2, b, b, c2, d);
      }
    }
    const p0 = curve.getPointAt(0), p1 = curve.getPointAt(1);
    const c0 = pos.length / 3; pos.push(p0.x, p0.y, p0.z);
    const c1 = c0 + 1; pos.push(p1.x, p1.y, p1.z);
    const last = seg * radial;
    for (let j = 0; j < radial; j++) {
      const jn = (j + 1) % radial;
      idx.push(c0, j, jn);
      idx.push(c1, last + jn, last + j);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  function tubeWithCaps(points, r, mat, parent, seg = 48) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    mesh(closedTubeGeometry(curve, seg, r, 14), mat, parent);
    [points[0], points[points.length - 1]].forEach((p) => {
      const s = mesh(new THREE.SphereGeometry(r, 14, 10), mat, parent);
      s.position.set(p[0], p[1], p[2]);
    });
  }
  function labelTexture(text, w, h, bg, fg) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = fg;
    ctx.font = `bold ${Math.floor(h * 0.55)}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 2);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  function addNode(id, obj) {
    obj.name = id;
    nodes[id] = obj;
    root.add(obj);
    return obj;
  }

  // ---------- 缸体 ----------
  const block = addNode('block', new THREE.Group());
  {
    const s = new THREE.Shape();
    s.moveTo(-0.2, -0.112); s.lineTo(0.2, -0.112); s.lineTo(0.2, 0.112); s.lineTo(-0.2, 0.112); s.closePath();
    CYL_X.forEach((x) => {
      const h = new THREE.Path();
      h.absarc(x, 0, 0.04, 0, Math.PI * 2, true);
      s.holes.push(h);
    });
    meshes['block-body'] = mesh(extrudeY(s, 0.15, 0.24, { curveSegments: 20 }), M.block, block);
    // 曲轴箱侧板（裙部略外扩）
    [1, -1].forEach((sd) => {
      const side = new THREE.Shape();
      side.moveTo(-0.2, 0.09); side.lineTo(0.2, 0.09); side.lineTo(0.2, 0.24); side.lineTo(-0.2, 0.24); side.closePath();
      const g = new THREE.ExtrudeGeometry(side, { depth: 0.02, bevelEnabled: false });
      g.translate(0, 0, sd > 0 ? 0.092 : -0.112);
      mesh(g, M.block, block);
      // 底部油底壳结合面
      box(0.4, 0.012, 0.012, 0, 0.096, sd * 0.116, M.block, block);
      // 竖向加强筋
      [-0.09, 0, 0.09].forEach((x) => box(0.012, 0.27, 0.008, x, 0.235, sd * 0.115, M.block, block));
      // 缸筒外凸（侧面能看出 4 个缸）
      CYL_X.forEach((x) => box(0.06, 0.12, 0.006, x, 0.32, sd * 0.114, M.block, block));
    });
    // 两端端板（在曲轴上方，不挡曲轴）
    box(0.012, 0.025, 0.204, -0.194, 0.2275, 0, M.block, block);
    box(0.012, 0.025, 0.204, 0.194, 0.2275, 0, M.block, block);
    // 机油滤清器（+Z 侧）
    cylZ(0.03, 0.112, 0.125, 0.1, 0.17, M.block, block);
    const f = cylZ(0.037, 0.125, 0.2, 0.1, 0.17, M.filter, block, 32);
    meshes['oil-filter'] = f;
    cylZ(0.033, 0.2, 0.206, 0.1, 0.17, M.filter, block, 32);
    // 发动机号凸台
    box(0.06, 0.03, 0.008, -0.1, 0.17, 0.114, M.block, block);
  }

  // ---------- 缸盖 ----------
  const head = addNode('cylinder-head', new THREE.Group());
  {
    meshes['head-body'] = box(0.4, 0.12, 0.23, 0, 0.45, 0, M.head, head);
    box(0.402, 0.004, 0.232, 0, 0.392, 0, M.gasket, head);
    box(0.404, 0.008, 0.234, 0, 0.505, 0, M.head, head);
    // 侧面水平加强筋
    [1, -1].forEach((sd) => {
      box(0.404, 0.008, 0.006, 0, 0.405, sd * 0.117, M.head, head);
    });
    // 缸盖与缸体结合处的螺栓凸台
    [1, -1].forEach((sd) => {
      [-0.18, -0.09, 0, 0.09, 0.18].forEach((x) => box(0.018, 0.02, 0.008, x, 0.402, sd * 0.119, M.head, head));
    });
    // 前端凸轮轴承座
    [0.045, -0.045].forEach((z) => cylX(0.02, -0.204, -0.2, 0.51, z, M.head, head));
  }

  // ---------- 凸轮轴 ----------
  function camLobeShape(phase) {
    const pts = circleHull([[0, 0, 0.016], [Math.cos(phase) * 0.014, Math.sin(phase) * 0.014, 0.008]], 32);
    return new THREE.Shape(pts);
  }
  const firingPhase = [0, 270, 90, 180]; // 凸轮相位（度），点火顺序 1-3-4-2
  [['camshaft-intake', 0.045, 0], ['camshaft-exhaust', -0.045, 110]].forEach(([id, z, off]) => {
    const g = addNode(id, new THREE.Group());
    g.position.set(0, 0.51, z);
    cylX(0.011, -0.215, 0.195, 0, 0, M.crank, g, 20);
    CYL_X.forEach((x, i) => {
      const ph = THREE.MathUtils.degToRad(90 + firingPhase[i] + off);
      const sh = camLobeShape(ph);
      mesh(extrudeYZ(sh, 0.012, x - 0.024), M.crank, g);
      mesh(extrudeYZ(sh, 0.012, x + 0.012), M.crank, g);
      // 轴颈
      cylX(0.014, x + 0.034, x + 0.046, 0, 0, M.crank, g, 20);
    });
    cylX(0.014, -0.2, -0.185, 0, 0, M.crank, g, 20);
    // 链轮
    mesh(extrudeYZ(gearShape(0.036, 0.0335, 32), 0.014, -0.218), M.steelDark, g);
    cylX(0.012, -0.222, -0.218, 0, 0, M.crank, g, 20);
  });

  // ---------- 气门室盖 ----------
  const vc = addNode('valve-cover', new THREE.Group());
  {
    const s = roundRect(0, 0, 0.183, 0.093, 0.02);
    const g = extrudeY(s, 0.05, 0.513, { bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3 });
    meshes['valve-cover-body'] = mesh(g, M.cover, vc);
    // 周边固定螺栓
    [-0.17, -0.085, 0, 0.085, 0.17].forEach((x) => [0.098, -0.098].forEach((z) => cylY(0.006, 0.555, 0.566, x, z, M.crank, vc, 12)));
    // 纵向加强筋
    [0.078, -0.078].forEach((z) => box(0.34, 0.008, 0.01, 0, 0.578, z, M.cover, vc));
    // 点火线圈
    CYL_X.forEach((x) => {
      box(0.032, 0.04, 0.04, x, 0.594, 0, M.coil, vc);
      box(0.026, 0.012, 0.018, x, 0.62, 0.006, M.connector, vc);
      box(0.012, 0.006, 0.05, x, 0.578, 0.03, M.coil, vc);
    });
    // 线束槽
    box(0.32, 0.01, 0.012, 0, 0.58, 0.05, M.coil, vc);
    // 机油加注盖
    cylY(0.02, 0.574, 0.584, 0.09, -0.05, M.cap, vc, 28);
    box(0.03, 0.008, 0.006, 0.09, 0.588, -0.05, M.cap, vc);
    // 标牌 DOHC 16V
    const tex = labelTexture('DOHC 16V', 256, 64, '#c62828', '#ffffff');
    const plateMats = [M.cover, M.cover, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, metalness: 0.2 }), M.cover, M.cover, M.cover];
    const plate = mesh(new THREE.BoxGeometry(0.1, 0.004, 0.025), plateMats, vc);
    plate.position.set(-0.09, 0.578, -0.05);
    meshes['valve-cover-label'] = plate;
  }

  // ---------- 正时皮带 ----------
  const beltNode = addNode('timing-belt', new THREE.Group());
  {
    const outer = circleHull([[-0.045, 0.51, 0.0415], [0.045, 0.51, 0.0415], [0, CRANK_Y, 0.0235]]);
    const inner = circleHull([[-0.045, 0.51, 0.0365], [0.045, 0.51, 0.0365], [0, CRANK_Y, 0.0185]]);
    const s = new THREE.Shape(outer);
    s.holes.push(new THREE.Path(inner));
    mesh(extrudeYZ(s, 0.013, -0.2175), M.belt, beltNode);
    // 张紧轮
    cylX(0.012, -0.217, -0.205, 0.36, 0.055, M.crank, beltNode, 24);
    cylX(0.005, -0.205, -0.2, 0.36, 0.055, M.crank, beltNode, 12);
  }

  // ---------- 正时皮带罩 ----------
  const tc = addNode('timing-cover', new THREE.Group());
  {
    const pts = circleHull([[-0.045, 0.51, 0.055], [0.045, 0.51, 0.055], [0, CRANK_Y, 0.04]]);
    const s = new THREE.Shape(pts);
    meshes['timing-cover-body'] = mesh(extrudeYZ(s, 0.02, -0.245, { bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 }), M.plastic, tc);
    [0.27, 0.34, 0.41].forEach((y) => box(0.006, 0.006, 0.07, -0.251, y, 0, M.plastic, tc));
    [0.5].forEach((y) => box(0.006, 0.006, 0.14, -0.251, y, 0, M.plastic, tc));
    // 螺栓
    [[0.07, 0.53], [-0.07, 0.53], [0.05, 0.3], [-0.05, 0.3], [0.035, 0.18], [-0.035, 0.18]].forEach(([z, y]) => {
      cylX(0.006, -0.254, -0.249, y, z, M.crank, tc, 12);
    });
  }

  // ---------- 进气歧管 ----------
  const im = addNode('intake-manifold', new THREE.Group());
  {
    box(0.38, 0.06, 0.012, 0, 0.45, 0.121, M.intake, im);
    CYL_X.forEach((x) => {
      tubeWithCaps([[x, 0.45, 0.118], [x, 0.47, 0.16], [x, 0.465, 0.215], [x, 0.43, 0.25], [x, 0.37, 0.255]], 0.021, M.intake, im);
    });
    // 稳压腔
    const pl = cylX(0.046, -0.19, 0.165, 0.33, 0.25, M.intake, im, 32);
    meshes['intake-plenum'] = pl;
    const e1 = mesh(new THREE.SphereGeometry(0.05, 24, 16), M.intake, im); e1.position.set(0.165, 0.33, 0.25); e1.scale.set(0.4, 0.92, 0.92);
    // 稳压腔加强筋
    [-0.09, 0, 0.09].forEach((x) => cylX(0.049, x - 0.004, x + 0.004, 0.33, 0.25, M.intake, im, 32));
    // 节气门体
    cylX(0.055, -0.2, -0.19, 0.33, 0.25, M.intake, im, 32);
    cylX(0.034, -0.245, -0.2, 0.33, 0.25, M.head, im, 28);
    cylX(0.04, -0.252, -0.245, 0.33, 0.25, M.head, im, 28);
    box(0.02, 0.03, 0.02, -0.225, 0.37, 0.25, M.coil, im);
  }

  // ---------- 排气歧管 ----------
  const em = addNode('exhaust-manifold', new THREE.Group());
  {
    box(0.38, 0.055, 0.012, 0, 0.45, -0.121, M.exhaust, em);
    CYL_X.forEach((x) => {
      tubeWithCaps([[x, 0.45, -0.118], [x, 0.44, -0.16], [x * 0.75, 0.38, -0.195], [x * 0.35, 0.3, -0.2], [0, 0.255, -0.195]], 0.017, M.exhaust, em);
    });
    cylY(0.032, 0.17, 0.27, 0, -0.195, M.exhaust, em, 28);
    cylY(0.045, 0.16, 0.172, 0, -0.195, M.exhaust, em, 28);
    // 氧传感器
    cylZ(0.008, -0.24, -0.222, 0, 0.24, M.crank, em, 12);
  }

  // ---------- 油底壳 ----------
  const op = addNode('oil-pan', new THREE.Group());
  {
    meshes['oil-pan-body'] = mesh(extrudeY(roundRect(0, 0, 0.188, 0.106, 0.015), 0.038, 0.045), M.pan, op);
    mesh(extrudeY(roundRect(0, 0, 0.196, 0.118, 0.015), 0.007, 0.083), M.pan, op);
    const sump = extrudeY(roundRect(0.09, 0, 0.08, 0.075, 0.015), 0.035, 0.01, { bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 3 });
    mesh(sump, M.pan, op);
    cylZ(0.009, -0.092, -0.084, 0.15, 0.025, M.crank, op, 6);
    // 法兰螺栓
    [-0.16, -0.08, 0, 0.08, 0.16].forEach((x) => [0.114, -0.114].forEach((z) => cylY(0.005, 0.09, 0.095, x, z, M.crank, op, 10)));
    // 加强凸筋
    [-0.12, -0.06].forEach((x) => box(0.008, 0.03, 0.214, x, 0.065, 0, M.pan, op));
  }

  // ---------- 曲轴 ----------
  const crank = addNode('crankshaft', new THREE.Group());
  crank.position.set(0, CRANK_Y, 0);
  {
    const web = new THREE.Shape();
    web.moveTo(0.022, THROW);
    web.absarc(0, THROW, 0.022, 0, Math.PI, false);
    web.lineTo(-0.03, 0);
    web.absarc(0, 0, 0.062, THREE.MathUtils.degToRad(200), THREE.MathUtils.degToRad(340), false);
    web.lineTo(0.03, 0);
    web.closePath();
    CYL_X.forEach((x, i) => {
      [x - 0.027, x + 0.013].forEach((x0) => {
        const g = extrudeYZ(web, 0.014, x0, { curveSegments: 20 });
        if (!PIN_UP[i]) g.rotateX(Math.PI);
        mesh(g, M.crank, crank);
      });
      cylX(0.0125, x - 0.02, x + 0.02, PIN_UP[i] ? THROW : -THROW, 0, M.crank, crank, 20);
    });
    // 主轴颈
    const edges = [-0.205];
    CYL_X.forEach((x) => { edges.push(x - 0.027); edges.push(x + 0.027); });
    edges.push(0.2);
    for (let k = 0; k < edges.length; k += 2) cylX(0.017, edges[k], edges[k + 1], 0, 0, M.crank, crank, 24);
    // 前端轴头与曲轴链轮
    cylX(0.012, -0.224, -0.205, 0, 0, M.crank, crank, 20);
    mesh(extrudeYZ(gearShape(0.018, 0.0165, 20), 0.014, -0.218), M.steelDark, crank);
    // 后端法兰
    cylX(0.04, 0.2, 0.212, 0, 0, M.crank, crank, 32);
  }

  // ---------- 飞轮 ----------
  const fw = addNode('flywheel', new THREE.Group());
  fw.position.set(0.212, CRANK_Y, 0);
  {
    const holes = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      holes.push([Math.cos(a) * 0.075, Math.sin(a) * 0.075, 0.012]);
    }
    meshes['flywheel-disc'] = mesh(extrudeYZ(gearShape(0.125, 0.119, 90, holes), 0.02, 0, { curveSegments: 12 }), M.flywheel, fw);
    cylX(0.042, 0.02, 0.026, 0, 0, M.crank, fw, 32);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      cylX(0.006, 0.026, 0.031, Math.sin(a) * 0.03, Math.cos(a) * 0.03, M.steelDark, fw, 6);
    }
  }

  // ---------- 活塞连杆与连杆盖 ----------
  function rodUpperShape() {
    const s = new THREE.Shape();
    s.moveTo(0.036, -0.15);
    s.lineTo(0.036, -0.138);
    s.lineTo(0.026, -0.12);
    s.lineTo(0.011, -0.07);
    s.lineTo(0.009, -0.012);
    s.absarc(0, 0, 0.015, -0.93, Math.PI + 0.93, false);
    s.lineTo(-0.009, -0.012);
    s.lineTo(-0.011, -0.07);
    s.lineTo(-0.026, -0.12);
    s.lineTo(-0.036, -0.138);
    s.lineTo(-0.036, -0.15);
    s.lineTo(-0.0125, -0.15);
    s.absarc(0, -0.15, 0.0125, Math.PI, 0, true);
    s.lineTo(0.036, -0.15);
    return s;
  }
  function rodCapShape() {
    const s = new THREE.Shape();
    s.moveTo(-0.036, 0);
    s.lineTo(-0.0125, 0);
    s.absarc(0, 0, 0.0125, Math.PI, Math.PI * 2, false);
    s.lineTo(0.036, 0);
    s.lineTo(0.036, -0.012);
    s.absarc(0, -0.004, 0.03, -0.27, Math.PI + 0.27, true);
    s.lineTo(-0.036, 0);
    return s;
  }
  const pistonProfile = [
    [0, -0.036], [0.0385, -0.036], [0.039, -0.03], [0.039, 0.0], [0.0372, 0.0015], [0.0372, 0.0045],
    [0.039, 0.006], [0.039, 0.01], [0.0372, 0.0115], [0.0372, 0.0145], [0.039, 0.016], [0.039, 0.023],
    [0.0375, 0.025], [0.02, 0.0255], [0, 0.0255],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const pistonGeo = new THREE.LatheGeometry(pistonProfile, 36);
  const rodGeoTemplate = extrudeYZ(rodUpperShape(), 0.022, -0.011, { curveSegments: 16 });
  const capGeoTemplate = extrudeYZ(rodCapShape(), 0.022, -0.011, { curveSegments: 16 });
  CYL_X.forEach((x, i) => {
    const pinY = CRANK_Y + (PIN_UP[i] ? THROW : -THROW) + ROD_LEN;
    const p = addNode(`piston-${i + 1}`, new THREE.Group());
    p.position.set(x, pinY, 0);
    meshes[`piston-${i + 1}-crown`] = mesh(pistonGeo, M.piston, p);
    mesh(rodGeoTemplate, M.rod, p);
    const c = addNode(`rod-cap-${i + 1}`, new THREE.Group());
    c.position.set(x, pinY - ROD_LEN, 0);
    mesh(capGeoTemplate, M.rod, c);
    [0.03, -0.03].forEach((z) => cylY(0.0045, -0.026, 0.0, 0, z, M.steelDark, c, 8));
  });

  // ---------- 拆解数据 ----------
  const explode = {
    steps: [
      { label: '拆进气歧管和排气歧管', parts: [
        { id: 'intake-manifold', offset: [0, 0, 0.3] },
        { id: 'exhaust-manifold', offset: [0, 0, -0.28] },
      ] },
      { label: '拆气门室盖', parts: [{ id: 'valve-cover', offset: [0, 0.7, 0] }] },
      { label: '拆正时皮带罩和正时皮带', parts: [
        { id: 'timing-cover', offset: [-0.32, 0, 0] },
        { id: 'timing-belt', offset: [-0.17, 0, 0] },
      ] },
      { label: '拆凸轮轴', parts: [
        { id: 'camshaft-intake', offset: [0, 0.52, 0] },
        { id: 'camshaft-exhaust', offset: [0, 0.52, 0] },
      ] },
      { label: '拆缸盖', parts: [{ id: 'cylinder-head', offset: [0, 0.38, 0] }] },
      { label: '拆油底壳', parts: [{ id: 'oil-pan', offset: [0, -0.46, 0] }] },
      { label: '拆连杆盖，抽出活塞连杆', parts: [
        { id: 'rod-cap-1', offset: [0, -0.4, 0] },
        { id: 'rod-cap-2', offset: [0, -0.4, 0] },
        { id: 'rod-cap-3', offset: [0, -0.4, 0] },
        { id: 'rod-cap-4', offset: [0, -0.4, 0] },
        { id: 'piston-1', offset: [0, 0.25, 0] },
        { id: 'piston-2', offset: [0, 0.33, 0] },
        { id: 'piston-3', offset: [0, 0.33, 0] },
        { id: 'piston-4', offset: [0, 0.25, 0] },
      ] },
      { label: '拆曲轴和飞轮', parts: [
        { id: 'crankshaft', offset: [0, -0.24, 0] },
        { id: 'flywheel', offset: [0.14, -0.24, 0] },
      ] },
    ],
  };

  root.userData.sculptRuntime = { nodes, meshes, sockets: {}, explode };
  return root;
}
