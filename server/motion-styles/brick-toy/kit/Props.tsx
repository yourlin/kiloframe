// 真实道具（按真实尺寸，1 米 = 125 单位）和积木布景件。真实世界保持自然、低饱和：木头、纸、陶瓷。
// 道具都是程序化建模，坐标是底面中心。
import React, { useMemo } from "react";
import * as THREE from "three";
import { TeapotGeometry } from "three/examples/jsm/geometries/TeapotGeometry.js";
import { Brick, Plate } from "./Bricks.tsx";
import { brickGeo, plastic, roundGeo } from "./bricks";
import { BRICK, BrickColor, PLATE, REAL } from "./theme";
import { seeded, Vec3 } from "./motion";

const ceramic = (c: string) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.1 });
const matte = (c: string, r = 0.75) => new THREE.MeshStandardMaterial({ color: c, roughness: r });

type At = { position?: Vec3; rotY?: number; scale?: number };

/** 白瓷茶壶（约 15 厘米高 ≈ 19 单位）：玩具尺度里是一座山 */
export const Teapot: React.FC<At & { color?: string }> = ({ position = [0, 0, 0], rotY = 0, scale = 1, color = REAL.ceramic }) => {
  const { geo, lift } = useMemo(() => {
    const g = new TeapotGeometry(9, 10);
    g.computeBoundingBox();
    return { geo: g, lift: -g.boundingBox!.min.y };
  }, []);
  const mat = useMemo(() => ceramic(color), [color]);
  return (
    <group position={position} rotation={[0, rotY, 0]} scale={scale}>
      <mesh geometry={geo} material={mat} position={[0, lift, 0]} castShadow receiveShadow />
    </group>
  );
};

/** 马克杯（约 9.5 厘米高 ≈ 12 单位），可选杯身颜色 */
export const Mug: React.FC<At & { color?: string }> = ({ position = [0, 0, 0], rotY = 0, scale = 1, color = REAL.ceramic }) => {
  const geo = useMemo(() => {
    const pts = [
      [0, 0], [4.6, 0], [5, 0.4], [5, 11.8], [4.6, 12], [4.3, 11.6], [4.3, 0.9], [0, 0.9],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    return new THREE.LatheGeometry(pts, 48);
  }, []);
  const handle = useMemo(() => new THREE.TorusGeometry(2.7, 0.65, 12, 32, Math.PI * 1.15), []);
  const mat = useMemo(() => ceramic(color), [color]);
  return (
    <group position={position} rotation={[0, rotY, 0]} scale={scale}>
      <mesh geometry={geo} material={mat} castShadow receiveShadow />
      <mesh geometry={handle} material={mat} position={[5, 6, 0]} rotation={[0, 0, -Math.PI * 0.575]} castShadow />
    </group>
  );
};

/** 一摞精装书（布面 + 书页）：玩具尺度里是高台、月亮的底座。返回总高用 booksHeight() */
export const BOOKS_DEFAULT: [number, number, number][] = [
  [34, 4.2, 25],
  [31, 3.4, 23],
  [33, 5, 24],
  [28, 3.6, 21],
];
export const booksHeight = (books = BOOKS_DEFAULT) => books.reduce((s, b) => s + b[1], 0);
export const Books: React.FC<At & { books?: [number, number, number][]; colors?: string[]; seed?: number }> = ({
  position = [0, 0, 0],
  rotY = 0,
  books = BOOKS_DEFAULT,
  colors = REAL.cloth as unknown as string[],
  seed = 11,
}) => {
  const R = seeded(seed);
  let y = 0;
  return (
    <group position={position} rotation={[0, rotY, 0]}>
      {books.map(([w, h, d], i) => {
        const by = y;
        y += h;
        return (
          <group key={i} position={[0, by, 0]} rotation={[0, (R() - 0.5) * 0.25, 0]}>
            <mesh position={[0, h / 2, 0]} material={matte(colors[i % colors.length])} castShadow receiveShadow>
              <boxGeometry args={[w, h, d]} />
            </mesh>
            <mesh position={[0.4, h / 2, 0]} material={matte(REAL.paper, 0.9)} castShadow receiveShadow>
              <boxGeometry args={[w - 0.6, h - 0.7, d - 0.3]} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
};

/** 六棱铅笔（约 18 厘米），躺在桌上 */
export const Pencil: React.FC<At> = ({ position = [0, 0, 0], rotY = 0 }) => (
  <group position={[position[0], position[1] + 0.95, position[2]]} rotation={[0, rotY, 0]}>
    <group rotation={[0, 0, Math.PI / 2]}>
      <mesh material={matte("#f3b61f", 0.45)} castShadow receiveShadow>
        <cylinderGeometry args={[0.95, 0.95, 22, 6]} />
      </mesh>
      <mesh position={[0, 12.3, 0]} material={matte("#e9c89a", 0.8)} castShadow>
        <coneGeometry args={[0.95, 2.6, 6]} />
      </mesh>
      <mesh position={[0, 14, 0]} material={matte("#2b2b2b", 0.4)}>
        <coneGeometry args={[0.3, 0.8, 12]} />
      </mesh>
      <mesh position={[0, -11.7, 0]} castShadow>
        <cylinderGeometry args={[1, 1, 1.4, 16]} />
        <meshStandardMaterial color="#b9bcc0" metalness={1} roughness={0.3} />
      </mesh>
      <mesh position={[0, -13.2, 0]} material={matte("#e88a8a", 0.8)} castShadow>
        <cylinderGeometry args={[0.95, 0.95, 1.6, 16]} />
      </mesh>
    </group>
  </group>
);

/** 积木底板（哑光，高 0.3）：w×d 凸点 */
export const Baseplate: React.FC<At & { w: number; d: number; color?: BrickColor }> = ({ position = [0, 0, 0], rotY = 0, w, d, color = REAL.baseplate }) => (
  <mesh geometry={brickGeo(w, d, 0.3)} material={plastic(color, { matte: true })} position={position} rotation={[0, rotY, 0]} castShadow receiveShadow />
);
export const BASEPLATE_TOP = 0.3;

/** 黑黄警示条（光面 1×1 交替） */
export const HazardStrip: React.FC<At & { n: number }> = ({ position = [0, 0, 0], rotY = 0, n }) => (
  <group position={position} rotation={[0, rotY, 0]}>
    {Array.from({ length: n }, (_, i) => (
      <Plate key={i} w={1} d={1} tile color={i % 2 ? "black" : "yellow"} position={[i - (n - 1) / 2, 0, 0]} />
    ))}
  </group>
);

/** 积木月亮：灰色圆板堆的高地 + 一圈圆砖 + 陨石坑（放在书顶上就是"月亮"） */
export const BrickMoon: React.FC<At & { radius?: number; seed?: number }> = ({ position = [0, 0, 0], radius = 10.5, seed = 11 }) => {
  const R = seeded(seed);
  const rim = Array.from({ length: 26 }, (_, i) => {
    const a = (i / 26) * Math.PI * 2 + R() * 0.2, r = radius - 1.5 + R() * 1.5, h = PLATE * (2 + Math.floor(R() * 3));
    return { a, r, h, big: R() < 0.5, dark: R() < 0.3 };
  });
  const k = radius / 10.5;
  return (
    <group position={position}>
      <mesh position={[0, PLATE, 0]} material={plastic("lgray")} castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius + 0.3, PLATE * 2, 48]} />
      </mesh>
      {rim.map((m, i) => (
        <mesh key={i} geometry={roundGeo(m.big ? 1 : 0.5, m.h)} material={plastic(m.dark ? "dgray" : "lgray")} position={[Math.cos(m.a) * m.r, 0, Math.sin(m.a) * m.r]} castShadow receiveShadow />
      ))}
      {(
        [
          [4, 3, 1.6],
          [-5, -2, 1.1],
          [2, -6, 0.9],
          [-3, 6, 0.8],
        ] as Vec3[]
      ).map(([x, z, r], i) => (
        <group key={i} position={[x * k, PLATE * 2, z * k]}>
          <mesh position={[0, 0.1, 0]} material={plastic("dgray")} receiveShadow>
            <cylinderGeometry args={[r, r * 0.9, 0.25, 32]} />
          </mesh>
          <mesh position={[0, 0.2, 0]} rotation={[Math.PI / 2, 0, 0]} material={plastic("lgray")} castShadow>
            <torusGeometry args={[r, 0.22, 8, 32]} />
          </mesh>
        </group>
      ))}
    </group>
  );
};
export const MOON_TOP = PLATE * 2;

/** 一堆散落的备用零件：在 center 周围 radius 内，避开 avoid 圆（[x, z, r]） */
export const PartsPile: React.FC<{
  center?: Vec3;
  radius?: number;
  count?: number;
  seed?: number;
  colors?: BrickColor[];
  avoid?: [number, number, number][];
}> = ({ center = [0, 0, 0], radius = 14, count = 20, seed = 7, colors, avoid = [] }) => {
  const parts = useMemo(() => {
    const R = seeded(seed);
    const PAL: BrickColor[] = colors ?? ["red", "blue", "yellow", "green", "white", "orange", "lgray", "azure", "black", "tan"];
    const spots: [number, number, number][] = [...avoid];
    const out: { x: number; z: number; w: number; d: number; h: number; c: BrickColor; ry: number; side: boolean }[] = [];
    for (let i = 0; i < 400 && out.length < count; i++) {
      const a = R() * Math.PI * 2, r = Math.sqrt(R()) * radius;
      const x = center[0] + Math.cos(a) * r, z = center[2] + Math.sin(a) * r;
      if (spots.some(([sx, sz, sr]) => Math.hypot(sx - x, sz - z) < sr)) continue;
      spots.push([x, z, 2.6]);
      const [w, d] = ([[2, 4], [2, 2], [1, 2], [1, 4], [2, 3], [1, 1], [2, 6]] as [number, number][])[Math.floor(R() * 7)];
      out.push({ x, z, w, d, h: R() < 0.3 ? PLATE : BRICK, c: PAL[Math.floor(R() * PAL.length)], ry: R() * Math.PI, side: R() < 0.2 });
    }
    return out;
  }, [center, radius, count, seed, colors, avoid]);
  return (
    <group>
      {parts.map((p, i) => (
        <Brick
          key={i}
          w={p.w}
          d={p.d}
          h={p.h}
          color={p.c}
          position={[p.x, center[1] + (p.side ? p.w / 2 : 0), p.z]}
          rotation={[0, p.ry, p.side ? Math.PI / 2 : 0]}
        />
      ))}
    </group>
  );
};

/** 接触阴影斑：主光影子落在物体背后时，镜头这一侧补一点暗 */
export const ContactShadow: React.FC<{ position: Vec3; size: [number, number]; rotY?: number; opacity?: number }> = ({ position, size, rotY = 0, opacity = 0.55 }) => {
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d")!;
    const g = x.createRadialGradient(64, 64, 10, 64, 64, 64);
    g.addColorStop(0, "rgba(0,0,0,1)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }, []);
  return (
    <mesh position={[position[0], position[1] + 0.02, position[2]]} rotation={[-Math.PI / 2, 0, rotY]}>
      <planeGeometry args={size} />
      <meshBasicMaterial map={tex} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
};


