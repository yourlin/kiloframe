// 粒子：彩纸喷泉、落地白烟、开书闪光、灯光里的浮尘。全部是 (粒子号, 秒) 的纯函数，带种子。
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { cv } from './paper';
import { mulberry, TAU, eo } from './motion';
import { useStage } from './Stage';

type V3 = [number, number, number];
export type ParticleKind = 'confetti' | 'puff' | 'sparkle' | 'motes' | 'stars';

const texCache: Record<string, THREE.Texture> = {};
function spriteTex(key: string, fn: (x: CanvasRenderingContext2D, n: number) => void, n = 64) {
  if (texCache[key]) return texCache[key];
  const c = cv(n, n), x = c.getContext('2d'); fn(x, n);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; texCache[key] = t; return t;
}
const glowTex = () => spriteTex('glow', (x, n) => { const g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, n, n); });
const starTex = () => spriteTex('star', (x, n) => { x.translate(n / 2, n / 2); x.fillStyle = '#fff'; x.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, r = i % 2 ? n * 0.1 : n * 0.48; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.closePath(); x.fill(); const g = x.createRadialGradient(0, 0, 0, 0, 0, n * 0.3); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(-n / 2, -n / 2, n, n); }, 128);
const puffTex = () => spriteTex('puff', (x, n) => { for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU, cx = n / 2 + Math.cos(a) * n * 0.15, cy = n / 2 + Math.sin(a) * n * 0.15, g = x.createRadialGradient(cx, cy, 0, cx, cy, n * 0.3); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, n, n); } }, 128);

export const CONFETTI_COLORS = ['#ff5a5a', '#ffd23f', '#5ac8ff', '#7ee07a', '#ff8fd0', '#ffffff'];

type P = { x: number; y: number; z: number; rx?: number; ry?: number; rz?: number; s: number; col?: string } | null;

export type PaperParticlesProps = {
  kind: ParticleKind;
  /** 发射点（书页坐标，米） */
  at: V3;
  /** 开始秒数 */
  t0: number;
  /** 持续多久（秒）：confetti 是喷发窗口（默认 1.6），puff 默认 0.55，sparkle 默认 2.8，motes 一直在 */
  dur?: number;
  /** 粒子数 */
  count?: number;
  /** 大小倍数 */
  scale?: number;
  seed?: number;
  colors?: string[];
};

/**
 * confetti：彩纸片向上喷、受重力落下、翻转（鲸鱼喷水、庆祝）；
 * puff：一圈白烟（落地、变身）；sparkle：金色闪光向上飘（开书、魔法时刻），加色混合；
 * motes：台灯光束里慢慢飘的浮尘（真实书桌镜头）；stars：一圈星星向外散开（踩、撞）
 */
export const PaperParticles: React.FC<PaperParticlesProps> = ({ kind, at, t0, dur, count, scale = 1, seed = 1, colors = CONFETTI_COLORS }) => {
  const { t, cam } = useStage();
  const n = count ?? { confetti: 90, puff: 7, sparkle: 80, motes: 90, stars: 8 }[kind];
  const im = useMemo(() => {
    let geo: THREE.BufferGeometry, mat: THREE.Material;
    if (kind === 'confetti') { geo = new THREE.PlaneGeometry(0.0026, 0.0017); mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 }); }
    else if (kind === 'puff') { geo = new THREE.PlaneGeometry(1, 1); mat = new THREE.MeshBasicMaterial({ map: puffTex(), transparent: true, depthWrite: false, color: '#fffaf0' }); }
    else if (kind === 'stars') { geo = new THREE.PlaneGeometry(1, 1); mat = new THREE.MeshBasicMaterial({ map: starTex(), transparent: true, depthWrite: false, color: '#ffe35a' }); }
    else { geo = new THREE.PlaneGeometry(1, 1); mat = new THREE.MeshBasicMaterial({ map: kind === 'sparkle' ? starTex() : glowTex(), color: kind === 'sparkle' ? new THREE.Color(2.2, 2.0, 1.3) : new THREE.Color(1.2, 1.0, 0.75), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }); }
    const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false;
    if (kind === 'confetti') m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
    return m;
  }, [kind, n]);
  const fn = (i: number): P => {
    const R = mulberry(i * 11 + 2 + seed * 101);
    if (kind === 'confetti') {
      const span = dur ?? 1.6, s0 = t0 + R() * span, life = 1.3 + R() * 0.6, k = (t - s0) / life; if (k < 0 || k > 1) return null;
      const vx = (R() - 0.5) * 0.06, vy = 0.09 + R() * 0.06, vz = (R() - 0.5) * 0.03, tt = k * life;
      return { x: at[0] + vx * tt, y: at[1] + vy * tt - 0.16 * tt * tt, z: at[2] + vz * tt, rx: tt * 9 + i, ry: tt * 7, rz: tt * 5, s: scale, col: colors[i % colors.length] };
    }
    if (kind === 'puff') {
      const k = (t - t0) / (dur ?? 0.55); if (k < 0 || k > 1) return null;
      const a = (i / n) * TAU, r = 0.012 * scale * eo(k);
      return { x: at[0] + Math.cos(a) * r, y: at[1] + 0.004 * scale + Math.abs(Math.sin(a)) * r * 0.6, z: at[2] + Math.sin(a) * r * 0.3, s: 0.012 * scale * (0.6 + k) * (1 - k * k) };
    }
    if (kind === 'stars') {
      const k = (t - t0) / (dur ?? 0.7); if (k < 0 || k > 1) return null;
      const a = (i / n) * TAU + 0.3, r = 0.035 * scale * eo(k);
      return { x: at[0] + Math.cos(a) * r, y: at[1] + Math.sin(a) * r * 0.8 - k * k * 0.02, z: at[2], rz: k * 6, s: 0.007 * scale * (1 - k * 0.5) };
    }
    if (kind === 'sparkle') {
      const span = dur ?? 2.8, s0 = t0 + R() * span * 0.7, life = 0.8 + R() * 0.8, k = (t - s0) / life; if (k < 0 || k > 1) return null;
      const x0 = at[0] + (R() - 0.5) * 0.36 * scale, z0 = at[2] + (R() - 0.5) * 0.22 * scale;
      return { x: x0 + Math.sin(k * 6 + i) * 0.004, y: at[1] + k * (0.06 + R() * 0.08) * scale, z: z0, rz: k * 3, s: 0.006 * scale * Math.sin(k * Math.PI) * (0.6 + R() * 0.8) };
    }
    // motes：慢慢飘的浮尘
    const x0 = at[0] + (R() - 0.5) * 0.5 * scale, y0 = at[1] + R() * 0.35 * scale, z0 = at[2] + (R() - 0.5) * 0.4 * scale, sp = 0.004 + R() * 0.006, ph = R() * TAU;
    const tw = 0.5 + 0.5 * Math.sin(t * (0.6 + R()) + ph);
    return { x: x0 + Math.sin(t * 0.2 + ph) * 0.02, y: y0 + ((t * sp + R()) % 1) * 0.03, z: z0 + Math.cos(t * 0.17 + ph) * 0.02, s: 0.0025 * scale * tw };
  };
  const d = useMemo(() => new THREE.Object3D(), []);
  const col = useMemo(() => new THREE.Color(), []);
  const billboard = kind !== 'confetti';
  for (let i = 0; i < n; i++) {
    const p = fn(i);
    if (!p || p.s <= 0) { d.position.set(0, -10, 0); d.scale.setScalar(1e-5); d.rotation.set(0, 0, 0); }
    else {
      d.position.set(p.x, p.y, p.z);
      if (billboard) { d.quaternion.copy(cam.quaternion); d.rotateZ(p.rz || 0); } else d.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0);
      d.scale.setScalar(p.s);
      if (p.col && im.instanceColor) im.setColorAt(i, col.set(p.col));
    }
    d.updateMatrix(); im.setMatrixAt(i, d.matrix);
  }
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  return <primitive object={im} />;
};
