// 低多边形道具：都是基本体拼装（方盒、棱柱、少段数的圆柱和圆锥、0 细分的二十面体）。
// 每个道具自带出场：at = 落定 / 长出的时刻（秒，镜头内）；不给 at = 第 0 帧就在。
// 发光件（窗户、灯、灯室）每个物体用自己的材质，可以一盏一盏地亮。
import React, { useMemo } from "react";
import * as THREE from "three";
import { useIsland } from "./context";
import { beamGeo, gableEndsGeo, gableGeo, hullGeo, sailGeo, wingGeo } from "./geom";
import { flat, glowTexture, newFlat } from "./materials";
import { clamp01, dropY, hash, ping, popS, seg, ss, TAU } from "./motion";
import { SEA_U, waveH } from "./sea";
import { BEAT, PAL, S16 } from "./theme";

export type V3 = [number, number, number];
const NEVER = -1e9; // 没给 at：很久以前就落定了
const at0 = (at?: number) => (at === undefined ? NEVER : at);

const G = {
  box: new THREE.BoxGeometry(0.92, 0.62, 0.92),
  win: new THREE.PlaneGeometry(0.17, 0.23),
  door: new THREE.PlaneGeometry(0.2, 0.36),
  roof: gableGeo(0.92, 0.92, 0.5),
  ends: gableEndsGeo(0.91, 0.91, 0.5),
  chimney: new THREE.BoxGeometry(0.12, 0.3, 0.12),
  pineTrunk: new THREE.CylinderGeometry(0.06, 0.08, 0.3, 5),
  pine1: new THREE.ConeGeometry(0.36, 0.62, 6),
  pine2: new THREE.ConeGeometry(0.26, 0.5, 6),
  palmTrunk: new THREE.CylinderGeometry(0.045, 0.07, 0.9, 5),
  frond: new THREE.ConeGeometry(0.09, 0.6, 3),
  roundTrunk: new THREE.CylinderGeometry(0.06, 0.08, 0.34, 5),
  crown: new THREE.IcosahedronGeometry(0.36, 0),
  millTower: new THREE.CylinderGeometry(0.24, 0.36, 1.2, 6),
  millCap: new THREE.ConeGeometry(0.33, 0.4, 6),
  hub: new THREE.CylinderGeometry(0.06, 0.06, 0.1, 6),
  spar: new THREE.BoxGeometry(0.04, 0.78, 0.03),
  millSail: new THREE.BoxGeometry(0.18, 0.5, 0.015),
  hull: hullGeo(),
  rim: new THREE.BoxGeometry(0.7, 0.04, 0.36),
  mast: new THREE.CylinderGeometry(0.018, 0.022, 0.9, 5),
  sail: sailGeo(),
  boatLamp: new THREE.BoxGeometry(0.07, 0.09, 0.07),
  gal: new THREE.CylinderGeometry(0.46, 0.46, 0.06, 8),
  glass: new THREE.CylinderGeometry(0.26, 0.26, 0.34, 8),
  lhCap: new THREE.ConeGeometry(0.36, 0.34, 8),
  ball: new THREE.IcosahedronGeometry(0.05, 0),
  buoyBase: new THREE.CylinderGeometry(0.34, 0.4, 0.2, 8),
  buoyBand: new THREE.CylinderGeometry(0.2, 0.3, 0.3, 8),
  buoyTop: new THREE.CylinderGeometry(0.06, 0.2, 0.34, 8),
  buoyLight: new THREE.IcosahedronGeometry(0.085, 0),
  plank: new THREE.BoxGeometry(0.54, 0.07, 0.62),
  post: new THREE.CylinderGeometry(0.04, 0.04, 0.9, 5),
  lampPost: new THREE.CylinderGeometry(0.025, 0.03, 0.55, 5),
  lampHead: new THREE.OctahedronGeometry(0.07, 0),
  flower: new THREE.IcosahedronGeometry(0.045, 0),
  puff: new THREE.IcosahedronGeometry(0.07, 0),
  wing: wingGeo(),
  gullBody: new THREE.ConeGeometry(0.045, 0.26, 4),
  drop: new THREE.TetrahedronGeometry(0.09, 0),
  plinth: new THREE.CylinderGeometry(0.56, 0.62, 0.14, 8),
};
const LH_RINGS: [number, number][] = [
  [0.5, 0.45],
  [0.45, 0.41],
  [0.41, 0.37],
  [0.37, 0.34],
];
const LH_H = 0.44;
const lhRingGeo = LH_RINGS.map(([rb, rt]) => new THREE.CylinderGeometry(rt, rb, LH_H, 8));
/** 灯塔灯室中心离塔底的高度（光束从这里出发） */
export const LIGHTHOUSE_LAMP_Y = 4 * LH_H + 0.23;

/** 发光精灵：朝相机的柔和光点。size 是像素直径（@1080 高），夜里自动按辉光增益放大亮度 */
export const Glow: React.FC<{ pos: V3; size: number; color?: string; opacity?: number; onTop?: boolean }> = ({
  pos,
  size,
  color = "#ffd28c",
  opacity = 1,
  onTop = false,
}) => {
  const { px, glow } = useIsland();
  const m = useMemo(
    () => new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    [],
  );
  m.color.set(color);
  m.depthTest = !onTop;
  m.opacity = clamp01(opacity * (0.75 + 0.25 * glow));
  const s = px * size;
  return <sprite material={m} position={pos} scale={[s, s, 1]} visible={m.opacity > 0.002} renderOrder={onTop ? 9 : 6} />;
};

/** 下落部件：dropY 曲线 + 体积守恒的压扁 */
const Dropper: React.FC<{ t0: number; y: number; h0?: number; children: React.ReactNode }> = ({ t0, y, h0 = 2.4, children }) => {
  const { t } = useIsland();
  const d = dropY(t - t0, h0);
  if (!d) return null;
  const k = 1 / Math.sqrt(d.sy);
  return (
    <group position-y={y + d.y} scale={[k, d.sy, k]}>
      {children}
    </group>
  );
};

/** 弹出部件：popS 缩放 */
const Popper: React.FC<{ t0: number; s?: number; children: React.ReactNode }> = ({ t0, s = 1, children }) => {
  const { t } = useIsland();
  const k = popS(t - t0) * s;
  if (k <= 0) return null;
  return <group scale={k}>{children}</group>;
};

export type HouseProps = {
  pos: V3;
  rotY?: number;
  /** 层数（每层 0.62 高） */
  floors?: number;
  /** 墙色、屋顶色；不给就按 idx 从 PAL.walls / PAL.roofs 取 */
  wall?: string;
  roof?: string;
  idx?: number;
  /** 第一层落定的时刻；之后每层、屋顶各晚 step 秒（默认一个十六分音符 0.156 s） */
  at?: number;
  step?: number;
  /** 窗户亮度 0~1（黄昏起逐盏亮） */
  lit?: number;
  /** 一次闪亮（光束扫过），0~1，衰减自己算（ping） */
  flash?: number;
  chimney?: boolean;
  /** 夜里窗前放一盏暖色点光，照亮脚下的地（每栋多一盏灯，别超过 8 盏） */
  light?: boolean;
};

/** 方盒房子：每层一个盒子 + 四面窗户（底层正面是门），双坡屋顶挑檐 0.08，山墙同墙色 */
export const House: React.FC<HouseProps> = ({ pos, rotY = 0, floors = 2, wall, roof, idx = 0, at, step = S16, lit = 0, flash = 0, chimney = false, light = false }) => {
  const { night } = useIsland();
  const W = 0.92;
  const FH = 0.62;
  const wallC = wall ?? PAL.walls[idx % 8];
  const roofC = roof ?? PAL.roofs[idx % 8];
  const winM = useMemo(() => newFlat(PAL.win, { emissive: PAL.warm, roughness: 0.4 }), []);
  winM.emissiveIntensity = lit * (1.3 + night * 0.7) + flash * 4;
  const t0 = at0(at);
  const fl: React.ReactNode[] = [];
  for (let f = 0; f < floors; f++) {
    const wins: React.ReactNode[] = [];
    for (let s = 0; s < 4; s++) {
      const a = (s * Math.PI) / 2;
      const n = s === 0 && f === 0 ? 1 : 2;
      for (let j = 0; j < n; j++) {
        const off = n === 1 ? 0.2 : (j - 0.5) * 0.42;
        wins.push(
          <mesh
            key={s + "-" + j}
            geometry={G.win}
            material={winM}
            position={[Math.sin(a) * (W / 2 + 0.004) + Math.cos(a) * off, FH * 0.55, Math.cos(a) * (W / 2 + 0.004) - Math.sin(a) * off]}
            rotation-y={a}
          />,
        );
      }
      if (s === 0 && f === 0)
        wins.push(<mesh key="door" geometry={G.door} material={flat(PAL.woodDark)} position={[-0.18, 0.18, W / 2 + 0.004]} />);
    }
    fl.push(
      <Dropper key={f} t0={t0 + f * step} y={f * FH}>
        <mesh geometry={G.box} material={flat(wallC)} position-y={FH / 2} castShadow receiveShadow />
        {wins}
      </Dropper>,
    );
  }
  const roofT = t0 + floors * step;
  return (
    <group position={pos} rotation-y={rotY}>
      {fl}
      <Dropper t0={roofT} y={floors * FH}>
        <mesh geometry={G.roof} material={flat(roofC)} castShadow receiveShadow />
        <mesh geometry={G.ends} material={flat(wallC)} castShadow receiveShadow />
      </Dropper>
      {chimney ? (
        <group position={[0.22, floors * FH + 0.3, 0.15]}>
          <Popper t0={roofT + 0.08}>
            <mesh geometry={G.chimney} material={flat(PAL.chimney)} castShadow />
          </Popper>
        </group>
      ) : null}
      {light ? <pointLight color="#ffb766" intensity={lit * night * 1.4 + flash * 2.6} distance={4.2} decay={1.6} position={[0, 0.45, 0.75]} /> : null}
    </group>
  );
};
/** 房子屋顶的高度（放烟囱的烟用） */
export const houseTop = (floors: number) => floors * 0.62 + 0.5;

/** 树：pine 两层六棱锥松树、round 二十面体阔叶树、palm 三棱锥叶片的椰子树。at 时刻“啵”地长出 */
export const Tree: React.FC<{ pos: V3; kind?: "pine" | "round" | "palm"; at?: number; scale?: number; seed?: number }> = ({
  pos,
  kind = "round",
  at,
  scale = 1,
  seed = 0,
}) => {
  const rot = hash(seed * 3.7 + 1) * TAU;
  let body: React.ReactNode;
  if (kind === "pine")
    body = (
      <>
        <mesh geometry={G.pineTrunk} material={flat(PAL.trunk)} position-y={0.15} castShadow />
        <mesh geometry={G.pine1} material={flat(PAL.pine[0])} position-y={0.55} castShadow receiveShadow />
        <mesh geometry={G.pine2} material={flat(PAL.pine[1])} position-y={0.92} rotation-y={0.5} castShadow receiveShadow />
      </>
    );
  else if (kind === "palm")
    body = (
      <>
        <mesh geometry={G.palmTrunk} material={flat(PAL.palmTrunk)} position={[0.08, 0.45, 0]} rotation-z={-0.18} castShadow />
        {[0, 1, 2, 3, 4].map((k) => {
          const a = (k / 5) * TAU;
          return (
            <mesh
              key={k}
              geometry={G.frond}
              material={flat(PAL.leaf[k % 3])}
              position={[0.16 + Math.cos(a) * 0.22, 0.92, Math.sin(a) * 0.22]}
              rotation={[Math.sin(a) * 1.25, 0, -Math.cos(a) * 1.25]}
              castShadow
            />
          );
        })}
      </>
    );
  else
    body = (
      <>
        <mesh geometry={G.roundTrunk} material={flat(PAL.trunk)} position-y={0.17} castShadow />
        <mesh geometry={G.crown} material={flat(PAL.leaf[Math.floor(hash(seed) * 3) % 3])} position-y={0.6} rotation={[seed * 3, seed * 5, 0]} castShadow receiveShadow />
      </>
    );
  return (
    <group position={pos} rotation-y={rot}>
      <Popper t0={at0(at)} s={scale}>
        {body}
      </Popper>
    </group>
  );
};

/** 风车：六棱台塔身（at 落下）、红锥顶（再晚一个十六分）、四片风叶（再晚一个十六分弹出）。spin 弧度/秒，从 spinFrom 开始转 */
export const Mill: React.FC<{ pos: V3; rotY?: number; at?: number; spin?: number; spinFrom?: number }> = ({ pos, rotY = 0, at, spin = 1.6, spinFrom }) => {
  const { t } = useIsland();
  const t0 = at0(at);
  const sf = spinFrom ?? (at === undefined ? 0 : t0 + 0.6);
  const ang = -Math.max(0, t - sf) * spin * ss(seg(t, sf, sf + 1.2));
  return (
    <group position={pos} rotation-y={rotY}>
      <Dropper t0={t0} y={0}>
        <mesh geometry={G.millTower} material={flat("#f4efe4")} position-y={0.6} castShadow receiveShadow />
      </Dropper>
      <Dropper t0={t0 + S16} y={0}>
        <mesh geometry={G.millCap} material={flat("#c9504a")} position-y={1.4} castShadow />
      </Dropper>
      <group position={[0, 1.18, 0.34]}>
        <Popper t0={t0 + 2 * S16}>
          <group rotation-z={ang}>
            <mesh geometry={G.hub} material={flat(PAL.woodDark)} rotation-x={Math.PI / 2} />
            {[0, 1, 2, 3].map((k) => (
              <group key={k} rotation-z={(k * Math.PI) / 2}>
                <mesh geometry={G.spar} material={flat(PAL.wood)} position-y={0.4} castShadow />
                <mesh geometry={G.millSail} material={flat("#fbf6ea")} position={[0.1, 0.48, 0]} castShadow />
              </group>
            ))}
          </group>
        </Popper>
      </group>
    </group>
  );
};

/** 小船：随海浪起伏和摇摆（和海面同一个波函数）。at 时刻从上方落进水里；lamp 船灯亮度 0~1（夜里配 Glow） */
export const Boat: React.FC<{ x: number; z: number; yaw?: number; at?: number; lamp?: number; hull?: string }> = ({ x, z, yaw = 0, at, lamp = 0, hull = "#d9644a" }) => {
  const { t, amp } = useIsland();
  const lampM = useMemo(() => newFlat("#ffe6a8", { emissive: PAL.warm }), []);
  lampM.emissiveIntensity = lamp * 2.5;
  const t0 = at0(at);
  if (t < t0 - 0.3) return null;
  const drop = t < t0 ? 1 - seg(t, t0 - 0.3, t0) : 0;
  const wy = waveH(x, z, t, amp);
  return (
    <group position={[x, wy + 0.02 + drop * drop * 1.6, z]} rotation-y={-yaw}>
      <group rotation={[Math.sin(t * 2.1) * 0.08 * amp, 0, Math.sin(t * 1.7 + 1) * 0.06 * amp]}>
        <mesh geometry={G.hull} material={flat(hull)} position-y={0.1} castShadow />
        <mesh geometry={G.rim} material={flat("#f4efe4")} position={[-0.08, 0.23, 0]} castShadow />
        <mesh geometry={G.mast} material={flat(PAL.woodDark)} position={[-0.02, 0.66, 0]} castShadow />
        <mesh geometry={G.sail} material={flat("#fbf6ea", { side: THREE.DoubleSide })} position={[-0.04, 0.3, 0]} castShadow />
        <mesh geometry={G.boatLamp} material={lampM} position={[0.3, 0.32, 0]} />
        <Glow pos={[0.3, 0.32, 0]} size={40} opacity={lamp * 0.9} onTop />
      </group>
    </group>
  );
};

/** 灯塔：四节八棱台红白交替（at 起每拍落一节），深色回廊 + 发光灯室 + 红锥顶（第 3.5 拍落下）。ignite 点亮时刻 */
export const Lighthouse: React.FC<{ pos: V3; at?: number; ignite?: number; plinth?: boolean }> = ({ pos, at, ignite, plinth = true }) => {
  const { t } = useIsland();
  const t0 = at0(at);
  const glassM = useMemo(() => newFlat("#fff3cf", { emissive: "#ffe2a0", roughness: 0.3 }), []);
  const ig = ignite !== undefined && t >= ignite ? 1 : 0;
  const igF = ig ? 1 + 2.2 * Math.exp(-(t - (ignite ?? 0)) * 3) : 0;
  glassM.emissiveIntensity = ig * 3.2 * igF;
  const pY = plinth ? 0.14 : 0;
  return (
    <group position={pos}>
      {plinth ? <mesh geometry={G.plinth} material={flat(PAL.stone)} position-y={0.07} castShadow receiveShadow /> : null}
      <group position-y={pY}>
        {lhRingGeo.map((g, i) => (
          <Dropper key={i} t0={t0 + i * BEAT} y={i * LH_H} h0={2.6}>
            <mesh geometry={g} material={flat(i % 2 ? PAL.red : PAL.white)} position-y={LH_H / 2} castShadow receiveShadow />
          </Dropper>
        ))}
        <Dropper t0={t0 + 3.5 * BEAT} y={4 * LH_H} h0={2.6}>
          <mesh geometry={G.gal} material={flat(PAL.dark)} position-y={0.03} castShadow />
          <mesh geometry={G.glass} material={glassM} position-y={0.23} />
          <mesh geometry={G.lhCap} material={flat(PAL.red)} position-y={0.57} castShadow />
          <mesh geometry={G.ball} material={flat(PAL.dark)} position-y={0.76} />
        </Dropper>
        <Glow pos={[0, LIGHTHOUSE_LAMP_Y, 0]} size={60 * igF} opacity={ig * 0.9} />
        <pointLight color="#ffe2a0" intensity={ig * 6 * igF} distance={9} decay={1.5} position={[0, LIGHTHOUSE_LAMP_Y, 0]} />
      </group>
    </group>
  );
};

/** 灯塔光束：朝相机的柔边光带（横向高斯 × 根部亮远端淡）+ 宽 2.4 倍、强度 0.32 的外层光晕，向下倾 7° 在远处碰到海面；同时照亮水面 */
export const Beam: React.FC<{ origin: V3; phi: number; amt?: number; len?: number; color?: string }> = ({ origin, phi, amt = 1, len = 70, color = "#fff1c8" }) => {
  const { back } = useIsland();
  const geo = useMemo(() => beamGeo(len), [len]);
  const mk = (soft: number, gain: number) =>
    new THREE.ShaderMaterial({
      uniforms: { amt: { value: 0 }, len: { value: len }, soft: { value: soft }, gain: { value: gain }, col: { value: new THREE.Color(color) } },
      vertexShader:
        "attribute float across; varying float vA; varying float vX; void main(){ vA = across; vX = position.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader:
        "varying float vA; varying float vX; uniform float amt, len, soft, gain; uniform vec3 col; void main(){ float s = clamp(vX / len, 0., 1.);" +
        " float core = pow(1. - s, 1.7) * .42 + exp(-s * 10.) * .75; float dust = .86 + .14 * sin(vX * 1.3) * sin(vX * .37 + 1.7);" +
        " float a = exp(-vA * vA * soft) * core * dust * gain * amt * smoothstep(0., .012, s); gl_FragColor = vec4(col * a, a); }",
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
  const core = useMemo(() => mk(4.5, 1), []);
  const halo = useMemo(() => mk(2.2, 0.32), []);
  core.uniforms.amt.value = amt;
  halo.uniforms.amt.value = amt;
  // 光带的局部 x 沿光束方向，z 尽量朝相机
  const X = new THREE.Vector3(Math.cos(phi) * 0.993, -0.12, Math.sin(phi) * 0.993);
  const Z = back.clone().addScaledVector(X, -back.dot(X)).normalize();
  const Y = new THREE.Vector3().crossVectors(Z, X);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
  SEA_U.uBeam.value.set(phi, amt * 1.1, 0.085, 58);
  SEA_U.uBeamPos.value.set(origin[0], origin[2]);
  return (
    <group position={origin} quaternion={q} visible={amt > 0}>
      <mesh geometry={geo} material={core} renderOrder={5} frustumCulled={false} />
      <mesh geometry={geo} material={halo} scale={[1, 2.4, 1]} renderOrder={5} frustumCulled={false} />
    </group>
  );
};

/** 浮标：红底座、白腰带、红尖顶、顶上一颗灯。bells = 敲钟的时刻（灯随之一亮再衰减），平时慢闪 */
export const Buoy: React.FC<{ x: number; z: number; scale?: number; bells?: number[]; blink?: boolean }> = ({ x, z, scale = 1, bells = [], blink = true }) => {
  const { t, amp, night } = useIsland();
  const lm = useMemo(() => newFlat("#ffe8b0", { emissive: "#ffcf7a" }), []);
  const y = waveH(x, z, t, amp);
  const dx = waveH(x + 0.3, z, t, amp) - waveH(x - 0.3, z, t, amp);
  const dz = waveH(x, z + 0.3, t, amp) - waveH(x, z - 0.3, t, amp);
  const bl = bells.reduce((m, b, i) => Math.max(m, ping(t, b) * (i === 0 ? 1 : 0.8)), 0);
  const bk = blink ? 0.35 + 0.35 * (Math.sin(t * 2.2) > 0.6 ? 1 : 0) : 0;
  lm.emissiveIntensity = bl * 6 + bk * (1 - night * 0.2) + night * 1.2;
  return (
    <group position={[x, y - 0.08 * scale, z]} rotation={[dz * 1.2, 0, -dx * 1.2]} scale={scale}>
      <mesh geometry={G.buoyBase} material={flat(PAL.red)} position-y={0.05} castShadow />
      <mesh geometry={G.buoyBand} material={flat(PAL.white)} position-y={0.3} castShadow />
      <mesh geometry={G.buoyTop} material={flat(PAL.red)} position-y={0.62} castShadow />
      <mesh geometry={G.buoyLight} material={lm} position-y={0.84} />
      <Glow pos={[0, 0.84, 0]} size={30 * (1 + bl)} opacity={clamp01(bl * 0.9 + night * 0.4)} />
    </group>
  );
};

/** 海鸥：三只白色三角翅膀，绕 center 盘旋、上下起伏、扇翅 */
export const Gulls: React.FC<{ center?: [number, number]; n?: number; radius?: number; height?: number; scale?: number }> = ({
  center = [0, 0],
  n = 3,
  radius = 5.5,
  height = 3.6,
  scale = 1.3,
}) => {
  const { t } = useIsland();
  const wm = flat("#fbfbf6", { side: THREE.DoubleSide });
  return (
    <>
      {Array.from({ length: n }, (_, i) => {
        const ph = i * 2.1;
        const a = ph + t * (0.55 - i * 0.08);
        const f = Math.sin(t * 9 + ph * 3) * 0.55;
        return (
          <group
            key={i}
            position={[center[0] + Math.cos(a) * (radius + i * 1.6), height + i * 0.7 + Math.sin(t * 1.3 + ph) * 0.3, center[1] + Math.sin(a) * (radius + i * 1.6)]}
            rotation={[0, -a, Math.sin(t * 1.1 + ph) * 0.25]}
            scale={scale}
          >
            <mesh geometry={G.wing} material={wm} rotation-z={f} castShadow />
            <mesh geometry={G.wing} material={wm} scale-x={-1} rotation-z={-f} castShadow />
            <mesh geometry={G.gullBody} material={flat("#f4f4ee")} rotation-x={Math.PI / 2} />
          </group>
        );
      })}
    </>
  );
};

/** 码头：从 from 沿 angle（弧度，世界 xz 平面）铺 n 块木板，两色交替，每块在 at + i·step 落下 */
export const Dock: React.FC<{ from: [number, number]; angle: number; n?: number; at?: number; step?: number }> = ({ from, angle, n = 4, at, step = S16 }) => {
  const t0 = at0(at);
  return (
    <>
      {Array.from({ length: n }, (_, k) => {
        const d = 0.75 + k * 0.56;
        return (
          <group key={k} position={[from[0] + Math.cos(angle) * d, 0, from[1] + Math.sin(angle) * d]} rotation-y={-angle}>
            <Dropper t0={t0 + k * step} y={0} h0={1.6}>
              <mesh geometry={G.plank} material={flat(k % 2 ? PAL.wood : PAL.wood2)} position-y={0.42} castShadow receiveShadow />
              {[-1, 1].map((s) => (
                <mesh key={s} geometry={G.post} material={flat(PAL.woodDark)} position={[0.22, 0, s * 0.27]} castShadow />
              ))}
            </Dropper>
          </group>
        );
      })}
    </>
  );
};
/** 码头尽头的位置（停船用） */
export const dockEnd = (from: [number, number], angle: number, n = 4): [number, number] => {
  const d = 0.75 + (n - 1) * 0.56 + 0.55;
  return [from[0] + Math.cos(angle) * d, from[1] + Math.sin(angle) * d];
};

/** 灯柱：细杆 + 八面体灯头，at 弹出，lit 亮度 0~1 */
export const LampPost: React.FC<{ pos: V3; at?: number; lit?: number }> = ({ pos, at, lit = 0 }) => {
  const m = useMemo(() => newFlat("#fff0c8", { emissive: PAL.warm }), []);
  m.emissiveIntensity = lit * 2.2;
  return (
    <group position={pos}>
      <Popper t0={at0(at)}>
        <mesh geometry={G.lampPost} material={flat(PAL.dark)} position-y={0.27} castShadow />
        <mesh geometry={G.lampHead} material={m} position-y={0.6} />
        <Glow pos={[0, 0.6, 0]} size={26} opacity={lit * 0.8} />
      </Popper>
    </group>
  );
};

/** 花：在给定的点上撒小二十面体（白、黄、粉、紫），at 一起弹出 */
export const Flowers: React.FC<{ spots: V3[]; at?: number; seed?: number }> = ({ spots, at, seed = 0 }) => (
  <>
    {spots.map((p, i) => (
      <group key={i} position={p}>
        <Popper t0={at0(at)}>
          <mesh geometry={G.flower} material={flat(PAL.flowers[(i + seed) % 4])} position-y={0.03} />
        </Popper>
      </group>
    ))}
  </>
);
/** 在一块地上随机取 n 个点（给花、灯柱用）。top = 地块顶面世界坐标（onCell 的结果） */
export const scatter = (top: V3, n = 3, seed = 0, r0 = 0.55, r1 = 0.8): V3[] =>
  Array.from({ length: n }, (_, k) => {
    const a = hash(seed * 9 + k) * TAU;
    const r = r0 + hash(seed * 3 + k + 0.5) * (r1 - r0);
    return [top[0] + Math.cos(a) * r, top[1], top[2] + Math.sin(a) * r];
  });

/** 烟囱的烟：6 个小白二十面体循环上升、变大、变淡。on 0~1 控制整体量 */
export const Smoke: React.FC<{ from: V3; on?: number; seed?: number }> = ({ from, on = 1, seed = 0 }) => {
  const { t } = useIsland();
  const m = useMemo(() => newFlat("#f4f2ee", { transparent: true, opacity: 0.8 }), []);
  if (on <= 0) return null;
  return (
    <>
      {Array.from({ length: 6 }, (_, k) => {
        const ph = (t * 0.45 + k / 6 + seed * 0.3) % 1;
        const s = (0.5 + ph * 1.6) * (1 - ph) * on;
        return <mesh key={k} geometry={G.puff} material={m} position={[from[0] + ph * 0.5 + Math.sin(ph * 5 + k) * 0.08, from[1] + 0.2 + ph * 1.3, from[2] + ph * 0.2]} scale={s} />;
      })}
    </>
  );
};

/** 水花：at 时刻在 (x, z) 炸开一圈水滴（小船落水、东西掉进海里） */
export const Splash: React.FC<{ x: number; z: number; at: number; n?: number; size?: number }> = ({ x, z, at, n = 16, size = 1 }) => {
  const { t } = useIsland();
  const s = t - at + 0.12;
  if (s <= 0 || s >= 0.8) return null;
  const m = flat("#f4fdff", { emissive: "#f4fdff", emissiveIntensity: 0.6 });
  return (
    <>
      {Array.from({ length: n }, (_, k) => {
        const a = (k / n) * TAU;
        const yy = 2.6 * s - 7 * s * s;
        if (yy < 0) return null;
        return <mesh key={k} geometry={G.drop} material={m} position={[x + Math.cos(a) * (0.3 + s * 1.5) * size, yy * size, z + Math.sin(a) * (0.3 + s * 1.5) * size]} scale={(0.8 - s) * size} />;
      })}
    </>
  );
};

/** 石台：八棱台的米色石座（中心岩顶上空着的地基，以后放灯塔、地标） */
export const Plinth: React.FC<{ pos: V3; at?: number }> = ({ pos, at }) => (
  <group position={pos}>
    <Popper t0={at0(at)}>
      <mesh geometry={G.plinth} material={flat(PAL.stone)} position-y={0.07} castShadow receiveShadow />
    </Popper>
  </group>
);
