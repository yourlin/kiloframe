// 纸片角色：平面纸卡，按姿势重画（量化到 1/40，姿势不变不重画）。放在 <PopupBook> 里（书页坐标，米）。
import React, { useMemo } from 'react';
import { makePip, makeCrumple, makeFold, makeWhale, makeBoat } from './actors';
import { clamp, seg, TAU } from './motion';
import { useStage } from './Stage';

type V3 = [number, number, number];

/** 角色姿势：walk 步相（弧度）、stride 0/1 是否在走、armL/armR 手臂角（弧度）、flap 翅膀、eyes、mouth、look [x,y] −1～1、blink 0～1、lean 前倾 */
export type KidPose = {
  walk?: number; stride?: number; armL?: number; armR?: number; flap?: number;
  eyes?: 'open' | 'happy' | 'wide' | 'closed' | 'dizzy';
  mouth?: 'smile' | 'open' | 'o' | 'grin' | 'worried' | 'determined';
  look?: [number, number]; blink?: number; lean?: number;
};

/** 走路：按走过的距离（米）推进步相，脚不打滑；返回姿势和弹跳高度 */
export function walkPose(dist: number, moving: boolean): { pose: KidPose; bounce: number } {
  const ph = (dist / 0.018) * Math.PI;
  return {
    pose: { walk: ph, stride: moving ? 1 : 0, armL: 0.25 + Math.sin(ph) * 0.5 * (moving ? 1 : 0), armR: 0.25 - Math.sin(ph) * 0.5 * (moving ? 1 : 0) },
    bounce: moving ? Math.abs(Math.sin(ph)) * 0.0012 : 0,
  };
}
/** 每 3.7 秒眨一次眼（0.15 秒） */
export const blinkAt = (t: number, offset = 0) => { const p = ((t + offset) % 3.7) / 0.15; return p < 1 ? Math.sin(p * Math.PI) : 0; };
/** 跳：t0～t1 抛物线，高 h（米）；squash 是起跳 / 落地的压扁量 0～1 */
export function hop(t: number, t0: number, t1: number, h: number) {
  const u = seg(t, t0, t1);
  const y = u > 0 && u < 1 ? 4 * h * u * (1 - u) : 0;
  const pre = seg(t, t0 - 0.12, t0) * (1 - seg(t, t0, t0 + 0.06));
  const land = seg(t, t1, t1 + 0.06) * (1 - seg(t, t1 + 0.06, t1 + 0.2));
  return { y, squash: Math.max(pre, land) };
}

export type PaperKidProps = {
  /** 书页坐标（米），脚底 */
  position: V3;
  pose?: KidPose;
  /** 朝向：1 朝右、−1 朝左（左右翻面，转身时在 0.2 秒里从 1 过渡到 −1），默认 1 */
  facing?: number;
  /** 显示背面（从身后看） */
  backView?: boolean;
  /** 身高（米），默认 0.036 */
  height?: number;
  /** 压扁 0～1（起跳、落地） */
  squash?: number;
  /** 绕 z 轴倾斜（坐船时跟着船摇） */
  roll?: number;
  /** 脚下的软影子，默认有 */
  shadow?: boolean;
  /** 影子所在的高度（默认页面 0） */
  groundY?: number;
};
/** 小纸人：叶子帽、蓝衣、透明翅膀（平台示范角色，做片时可以照它的画法重画自己的角色） */
export const PaperKid: React.FC<PaperKidProps> = ({ position, pose = {}, facing = 1, backView = false, height = 0.036, squash = 0, roll = 0, shadow = true, groundY = 0 }) => {
  const kid = useMemo(() => makePip(height), [height]);
  kid.pose(pose);
  const f = Math.abs(facing) < 0.02 ? 0.02 * Math.sign(facing || 1) : facing;
  kid.body.scale.set(f * (1 + squash * 0.18), 1 - squash * 0.22, 1);
  const lift = position[1] - groundY;
  kid.shadow.scale.setScalar(clamp(1 - lift * 12, 0.3, 1));
  return (
    <>
      <primitive object={kid.root} position={position} rotation={[0, backView ? Math.PI : 0, roll]} />
      {shadow ? <primitive object={kid.shadow} position={[position[0], groundY + 0.0004, position[2]]} /> : null}
    </>
  );
};

/** 纸团怪：皱巴巴的笔记本纸团。mood 'angry' | 'dizzy' | 'calm'；roll = 滚动角 */
export const PaperCrumple: React.FC<{ position: V3; mood?: string; blink?: number; mouthOpen?: number; roll?: number; size?: number }> = ({ position, mood = 'angry', blink = 0, mouthOpen = 0, roll = 0, size = 0.042 }) => {
  const c = useMemo(() => makeCrumple(size), [size]);
  c.pose({ mood, blink, mouthOpen });
  c.spin.rotation.z = roll;
  return (
    <>
      <primitive object={c.root} position={position} />
      <primitive object={c.shadow} position={[position[0], 0.0004, position[2]]} />
    </>
  );
};

/** 纸飞机：四个三角绕机身铰接，机头朝 +x。fold 0 = 摊平的纸，1 = 折好；mood 'happy' | 'sleep'；yaw 航向、roll 侧倾、pitch 抬头（弧度） */
export const PaperPlane: React.FC<{ position: V3; yaw?: number; roll?: number; pitch?: number; fold?: number; mood?: string; blink?: number; size?: number }> = ({ position, yaw = 0, roll = 0, pitch = 0, fold = 1, mood = 'happy', blink = 0, size = 0.052 }) => {
  const p = useMemo(() => makeFold(size), [size]);
  p.fold(clamp(fold));
  const key = mood + Math.round(blink * 4);
  useMemo(() => p.drawFace(mood, blink), [p, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group position={position} rotation={[0, yaw, 0]}>
      <group rotation={[roll, 0, pitch]}>
        <primitive object={p.root} />
      </group>
    </group>
  );
};

/** 纸鲸鱼：happy 时眯眼笑（喷彩纸时用）。原点 = 底边中点 */
export const PaperWhale: React.FC<{ position: V3; happy?: boolean; roll?: number; width?: number }> = ({ position, happy = false, roll = 0, width = 0.1 }) => {
  const w = useMemo(() => makeWhale(width), [width]);
  w.setHappy(happy);
  return <primitive object={w.root} position={position} rotation={[0, 0, roll]} />;
};
/** 鲸鱼背上喷水孔的高度（相对鲸鱼原点，米） */
export const whaleSpoutY = (width = 0.1) => width * (800 / 1400) * (1 - 178 / 800);

/** 小纸船：船帆在后（z −3 mm）、船身在前（z +2 mm），children 放在两者之间（坐船的角色放 z≈0） */
export const PaperBoat: React.FC<{ position: V3; roll?: number; width?: number; children?: React.ReactNode }> = ({ position, roll = 0, width = 0.062, children }) => {
  const b = useMemo(() => makeBoat(width), [width]);
  return (
    <group position={position} rotation={[0, 0, roll]}>
      <primitive object={b} />
      {children}
    </group>
  );
};
export { TAU };
