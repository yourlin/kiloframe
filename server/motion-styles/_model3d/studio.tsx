// ---------- 影棚（3D 图片和视频里的三维素材共用）----------
type V3 = [number, number, number];
type Panel = { w: number; h: number; pos: V3; rgb: V3 };
type Lamp = { dir: V3; color: number; intensity: number };
type Look = {
  background: string; skyTop: V3; skyBottom: V3; panels: Panel[]; exposure: number; env: number;
  hemi: [number, number, number]; key: Lamp; others: Lamp[]; floor: "shadow" | "pool" | "none"; floorColor: number; shadowOpacity: number;
};
// 面板的位置是相对相机的：+Z 朝相机，+X 在相机右手边，+Y 向上；rgb 可以大于 1（发光强度）
const LOOKS: Record<string, Look> = {
  // 实体产品：浅灰无缝影棚。四周压暗、柔光箱保持亮，金属和车漆的反射才有明暗对比（全亮的“柔光棚”会把镀铬拍成发白的塑料）
  product: {
    background: "radial-gradient(ellipse 82% 76% at 50% 46%, #f7f8fa 0%, #e6e9ee 42%, #c4cad3 100%)",
    skyTop: [0.34, 0.36, 0.40], skyBottom: [0.10, 0.10, 0.11],
    panels: [
      { w: 6, h: 4, pos: [-4, 6, 5], rgb: [6.0, 5.9, 5.7] },      // 主柔光箱（左上前）
      { w: 5, h: 3, pos: [6, 1.5, 5], rgb: [1.6, 1.65, 1.75] },   // 右前补光板
      { w: 7, h: 7, pos: [0, 10, 0], rgb: [1.8, 1.8, 1.9] },      // 顶
      { w: 1.2, h: 8, pos: [6, 2, -4], rgb: [3.0, 3.0, 3.1] },    // 右后轮廓条
      { w: 1.2, h: 8, pos: [-6, 2, -4], rgb: [3.0, 3.0, 3.1] },   // 左后轮廓条
      { w: 30, h: 30, pos: [0, -3, 0], rgb: [0.42, 0.42, 0.44] }, // 地面反弹
    ],
    exposure: 0.92, env: 1.0, hemi: [0xffffff, 0xb9bec8, 0.28],
    key: { dir: [-0.45, 0.85, 0.6], color: 0xfff6ec, intensity: 2.2 },
    others: [{ dir: [0.7, 0.3, 0.6], color: 0xe8f0ff, intensity: 0.45 }, { dir: [0.5, 0.5, -0.75], color: 0xffffff, intensity: 1.1 }],
    floor: "shadow", floorColor: 0xd6dae0, shadowOpacity: 0.32,
  },
  // 动画素材：深蓝渐变棚，冷暖两条轮廓光，脚下一块光池
  animation: {
    background: "radial-gradient(ellipse 70% 75% at 50% 42%, #50678a 0%, #33445e 38%, #1b2433 72%, #0d121a 100%)",
    skyTop: [0.10, 0.13, 0.19], skyBottom: [0.035, 0.035, 0.04],
    panels: [
      { w: 6, h: 4, pos: [-4, 6, 5], rgb: [5.0, 4.8, 4.5] },      // 主柔光箱（左上前）
      { w: 1.0, h: 8, pos: [6, 2, -4], rgb: [1.6, 2.2, 3.4] },    // 右后冷轮廓条
      { w: 1.0, h: 8, pos: [-6, 2, -3], rgb: [3.2, 2.2, 1.4] },   // 左后暖轮廓条
      { w: 5, h: 3, pos: [6, 1, 5], rgb: [0.7, 0.75, 0.85] },     // 右前补光板
      { w: 8, h: 8, pos: [0, 10, 0], rgb: [0.9, 0.9, 0.95] },     // 顶
      { w: 30, h: 30, pos: [0, -3, 0], rgb: [0.10, 0.09, 0.08] }, // 地面反弹
    ],
    exposure: 1.0, env: 0.9, hemi: [0xbfd4ff, 0x30281e, 0.25],
    key: { dir: [-0.28, 0.52, 0.40], color: 0xfff4e8, intensity: 2.6 },
    others: [{ dir: [0.5, 0.18, 0.45], color: 0xcfe0ff, intensity: 0.55 }, { dir: [0.55, 0.35, -0.6], color: 0x9cc4ff, intensity: 2.2 },
             { dir: [-0.6, 0.30, -0.5], color: 0xffc48a, intensity: 1.6 }],
    floor: "pool", floorColor: 0x3b4a60, shadowOpacity: 0.3,
  },
};
// 比对用：白底、没有地面和阴影
LOOKS.plain = { ...LOOKS.product, background: "#ffffff", floor: "none" };

const _studioCam = new THREE.PerspectiveCamera();
function quatLookingAt(pos: THREE.Vector3, target: THREE.Vector3): [number, number, number, number] {
  _studioCam.position.copy(pos);
  _studioCam.up.set(0, 1, 0);
  _studioCam.lookAt(target);
  _studioCam.updateMatrixWorld(true);
  const q = _studioCam.quaternion;
  return [q.x, q.y, q.z, q.w];
}

// 发光面板搭的影棚，烘成环境光照（不读任何文件）：金属、车漆、玻璃有柔光箱可以反射
function envScene(look: Look) {
  const s = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true }));
  const p = sky.geometry.getAttribute("position");
  const col: number[] = [];
  const top = new THREE.Color(...look.skyTop), bot = new THREE.Color(...look.skyBottom), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { c.copy(bot).lerp(top, (p.getY(i) / 20) * 0.5 + 0.5); col.push(c.r, c.g, c.b); }
  sky.geometry.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  s.add(sky);
  for (const pn of look.panels) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(pn.w, pn.h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...pn.rgb), side: THREE.DoubleSide }));
    m.position.set(...pn.pos);
    m.lookAt(0, 0, 0);
    s.add(m);
  }
  return s;
}

// 环境、色调映射、阴影的设置都在画第一帧之前同步做好（useLayoutEffect）；环境跟着相机的水平角转（turn，弧度）
const StudioEnv: React.FC<{ look: Look; turn: number; shadows: boolean }> = ({ look, turn, shadows }) => {
  const { gl, scene } = useThree();
  React.useLayoutEffect(() => {
    gl.toneMapping = THREE.NeutralToneMapping;
    gl.toneMappingExposure = look.exposure;
    gl.setClearColor(0x000000, 0);
    gl.shadowMap.enabled = shadows;
    gl.shadowMap.type = THREE.PCFShadowMap;
    const pm = new THREE.PMREMGenerator(gl);
    const tex = pm.fromScene(envScene(look), 0, 0.1, 100).texture;
    scene.environment = tex;
    scene.environmentIntensity = look.env;
    return () => { scene.environment = null; tex.dispose(); pm.dispose(); };
  }, [gl, scene, look, shadows]);
  React.useLayoutEffect(() => { scene.environmentRotation.set(0, turn, 0); }, [scene, turn]);
  return null;
};

// 灯架：主光带软阴影，其余是补光和轮廓光。灯的目标点都在架子中心（模型包围盒中心），整个架子跟着相机转
function makeRig(look: Look, R: number, shadows: boolean) {
  const g = new THREE.Group();
  const add = (lamp: Lamp, shadow: boolean) => {
    const l = new THREE.DirectionalLight(lamp.color, lamp.intensity);
    l.position.copy(new THREE.Vector3(...lamp.dir).normalize().multiplyScalar(R * 5));
    const t = new THREE.Object3D();
    g.add(t);
    l.target = t;
    if (shadow) {
      l.castShadow = true;
      l.shadow.mapSize.set(2048, 2048);
      const c = l.shadow.camera as THREE.OrthographicCamera;
      c.left = -R * 1.35; c.right = R * 1.35; c.top = R * 1.35; c.bottom = -R * 1.35; c.near = R; c.far = R * 9.5;
      c.updateProjectionMatrix();
      l.shadow.bias = -0.00015;
      l.shadow.normalBias = R * 0.004;
      l.shadow.radius = 4;
    }
    g.add(l);
  };
  add(look.key, shadows);
  for (const o of look.others) add(o, false);
  return g;
}

function poolAlpha() {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  const x = cv.getContext("2d")!;
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, "#fff"); g.addColorStop(0.35, "#bbb"); g.addColorStop(1, "#000");
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(cv);
}

// 不透明的网格投影、也接收阴影；透明的（玻璃、光效）不投影
function markShadows(m: THREE.Object3D) {
  m.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const solid = mats.every((x) => x && !(x as THREE.Material).transparent);
    mesh.castShadow = solid;
    mesh.receiveShadow = solid;
  });
  return m;
}

// 影棚的地面：shadow 只叠阴影（下面是什么都行），pool 是一块中间亮、边上淡出的光池
const StudioFloor: React.FC<{ look: Look; kind: "shadow" | "pool" | "none"; center: THREE.Vector3; y: number; R: number }> = ({ look, kind, center, y, R }) => {
  const pool = React.useMemo(() => (kind === "pool" ? poolAlpha() : null), [kind]);
  if (kind === "shadow") {
    return (
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[center.x, y, center.z]} receiveShadow>
        <planeGeometry args={[R * 80, R * 80]} />
        <shadowMaterial transparent opacity={look.shadowOpacity} />
      </mesh>
    );
  }
  if (kind === "pool") {
    return (
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[center.x, y, center.z]} receiveShadow>
        <planeGeometry args={[R * 9, R * 9]} />
        <meshStandardMaterial color={look.floorColor} roughness={0.55} metalness={0} transparent alphaMap={pool} depthWrite={false} />
      </mesh>
    );
  }
  return null;
};
