// 真实世界（程序化）：木纹桌面、虚化的房间背景、台灯、茶杯、铅笔。旧版用全景照片和实物模型，这里全部用代码生成。
import * as THREE from 'three';
import { cv } from './paper';
import { mulberry, TAU } from './motion';
import { texOf } from './book';

/** 台灯灯头位置（世界坐标，米）：聚光灯和灯泡都在这里 */
export const LAMP_HEAD = new THREE.Vector3(-0.28, 0.375, 0.44);

function woodCanvas(tint: string) {
  const w = 2048, h = 1024, c = cv(w, h), x = c.getContext('2d'), R = mulberry(17);
  x.fillStyle = tint; x.fillRect(0, 0, w, h);
  // 木板接缝 + 年轮条纹（沿 x 方向）
  for (let b = 0; b < 5; b++) {
    const y0 = (b * h) / 5, y1 = ((b + 1) * h) / 5, tone = (R() - 0.5) * 0.14;
    x.fillStyle = tone > 0 ? `rgba(255,230,200,${tone})` : `rgba(60,30,10,${-tone})`; x.fillRect(0, y0, w, y1 - y0);
    for (let i = 0; i < 70; i++) {
      const yy = y0 + R() * (y1 - y0), a = 0.04 + R() * 0.1, ph = R() * TAU, amp = 3 + R() * 10, fr = 0.002 + R() * 0.004;
      x.beginPath(); x.moveTo(0, yy);
      for (let xx = 0; xx <= w; xx += 32) x.lineTo(xx, yy + Math.sin(xx * fr + ph) * amp + Math.sin(xx * fr * 3.1 + ph) * amp * 0.3);
      x.lineWidth = 1 + R() * 3; x.strokeStyle = `rgba(70,35,15,${a})`; x.stroke();
    }
    x.fillStyle = 'rgba(40,20,8,.35)'; x.fillRect(0, y1 - 2, w, 2);
  }
  return c;
}

function roomCanvas() {
  // 房间背景：暖墙、亮窗、书架色块和散景圆斑，整体再糊一遍（已经在焦外）
  const w = 2048, h = 1024, src = cv(w, h), x = src.getContext('2d'), R = mulberry(23);
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#3a2c22'); g.addColorStop(0.45, '#7a5a40'); g.addColorStop(0.62, '#a3805e'); g.addColorStop(1, '#4a3626');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  // 窗（偏暖的天光）
  const wx = w * 0.62, wy = h * 0.2;
  x.fillStyle = '#f6e6c8'; x.fillRect(wx, wy, 260, 300); x.fillStyle = '#ffeed2'; x.fillRect(wx + 290, wy, 260, 300);
  // 书架
  for (let i = 0; i < 40; i++) { const bx = w * 0.08 + i * 18 + R() * 6, bh = 90 + R() * 60; x.fillStyle = ['#7b3b2a', '#2f4f5f', '#8a7a3a', '#5a3a5a', '#3a5a3a', '#a86a3a'][(R() * 6) | 0]; x.fillRect(bx, h * 0.42 - bh, 15, bh); }
  x.fillStyle = '#4a3020'; x.fillRect(w * 0.06, h * 0.42, 780, 16);
  // 植物剪影
  x.fillStyle = '#3e5a32'; for (let i = 0; i < 9; i++) { x.beginPath(); x.ellipse(w * 0.9 + (R() - 0.5) * 120, h * 0.38 + (R() - 0.5) * 120, 40, 90, R() * 3, 0, TAU); x.fill(); }
  // 散景
  for (let i = 0; i < 60; i++) { const px = R() * w, py = h * (0.15 + R() * 0.5), r = 10 + R() * 40; const gg = x.createRadialGradient(px, py, 0, px, py, r); gg.addColorStop(0, `rgba(255,215,160,${0.25 + R() * 0.3})`); gg.addColorStop(1, 'rgba(255,215,160,0)'); x.fillStyle = gg; x.fillRect(px - r, py - r, r * 2, r * 2); }
  const out = cv(w, h), y = out.getContext('2d'); y.filter = 'blur(18px)'; y.drawImage(src, 0, 0); y.filter = 'none';
  return out;
}

export type RoomOpts = {
  /** 桌面颜色（木纹的底色），默认 #c9a88a */
  wood?: string;
  lamp?: boolean;
  mug?: boolean;
  pencil?: boolean;
};

/** 建一次：返回 group（桌面、背景球、道具）和要每帧调的灯泡材质 */
export function makeRoom(o: RoomOpts = {}) {
  const root = new THREE.Group();
  const wtex = texOf(woodCanvas(o.wood ?? '#c9a88a'));
  wtex.wrapS = wtex.wrapT = THREE.RepeatWrapping;
  const desk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.04, 1.7), new THREE.MeshStandardMaterial({ map: wtex, roughness: 0.55, envMapIntensity: 0.8 }));
  desk.position.set(0, -0.02, 0.25); desk.receiveShadow = true; root.add(desk);
  const rtex = texOf(roomCanvas());
  rtex.mapping = THREE.EquirectangularReflectionMapping;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(6, 48, 24), new THREE.MeshBasicMaterial({ map: rtex, side: THREE.BackSide, toneMapped: true }));
  sky.rotation.y = 2.3; root.add(sky);
  let bulbMat: THREE.MeshStandardMaterial | null = null;
  if (o.lamp !== false) {
    const metal = new THREE.MeshStandardMaterial({ color: '#2d3a3f', roughness: 0.35, metalness: 0.8 });
    const lamp = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.018, 40), metal); base.position.y = 0.009;
    const a1 = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.3, 12), metal); a1.position.set(0.04, 0.15, 0); a1.rotation.z = -0.28;
    const a2 = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.22, 12), metal); a2.position.set(0.14, 0.33, 0); a2.rotation.z = 1.1;
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.08, 40, 1, true), new THREE.MeshStandardMaterial({ color: '#2f4a52', roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide }));
    shade.position.set(0.24, 0.39, 0); shade.rotation.z = 0.7;
    bulbMat = new THREE.MeshStandardMaterial({ color: '#fff4dc', emissive: new THREE.Color('#ffd9a0'), emissiveIntensity: 6 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.018, 24, 12), bulbMat); bulb.position.set(0.255, 0.37, 0);
    lamp.add(base, a1, a2, shade, bulb);
    // 台灯不投影：它在聚光灯的位置上，投影会在背景板上留下一块硬边灰影
    lamp.position.set(-0.52, 0, 0.44); root.add(lamp);
  }
  if (o.mug) {
    const cer = new THREE.MeshStandardMaterial({ color: '#e9e2d4', roughness: 0.3 });
    const mug = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.036, 0.09, 40, 1, true), cer); body.position.y = 0.045;
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.036, 40), cer); bottom.rotation.x = -Math.PI / 2; bottom.position.y = 0.002;
    const tea = new THREE.Mesh(new THREE.CircleGeometry(0.038, 40), new THREE.MeshStandardMaterial({ color: '#7a3e1a', roughness: 0.1 })); tea.rotation.x = -Math.PI / 2; tea.position.y = 0.075;
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 12, 30, Math.PI * 1.2), cer); handle.position.set(0.042, 0.048, 0); handle.rotation.z = -Math.PI * 0.6;
    mug.add(body, bottom, tea, handle);
    mug.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    mug.position.set(0.36, 0, 0.12); root.add(mug);
  }
  if (o.pencil) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.16, 6), new THREE.MeshStandardMaterial({ color: '#f2b632', roughness: 0.5 }));
    const wood = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0008, 0.018, 6), new THREE.MeshStandardMaterial({ color: '#e8c79a', roughness: 0.8 })); wood.position.y = 0.089;
    const eras = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.012, 12), new THREE.MeshStandardMaterial({ color: '#e88a8a', roughness: 0.7 })); eras.position.y = -0.086;
    g.add(body, wood, eras); g.traverse((m) => { if ((m as THREE.Mesh).isMesh) m.castShadow = true; });
    g.rotation.set(Math.PI / 2, 0, 1.2); g.position.set(0.3, 0.0038, 0.38); root.add(g);
  }
  return { root, bulbMat, roomTex: rtex };
}
