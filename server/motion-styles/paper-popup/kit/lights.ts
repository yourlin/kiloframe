// 灯光状态：故事里的“纸太阳”（方向光）、台灯（聚光 + 灯泡）、半球天光、环境光。可以按时间混合。
export type LightSpec = {
  /** 纸太阳强度（0～2.6） */
  sun: number;
  /** 纸太阳颜色 */
  sunColor: string;
  /** 台灯强度（0～1.6；真实世界的主光） */
  lamp: number;
  /** 半球天光 */
  hemi: number;
  /** 房间环境光（反光、填充） */
  env: number;
  /** 曝光，默认 1 */
  exposure: number;
};

/** 旧版 lightsAt() 的几个典型状态 */
export const LIGHTS: Record<'day' | 'dusk' | 'night' | 'room' | 'lampOn', LightSpec> = {
  /** 书里的白天：纸太阳为主，台灯很弱 */
  day: { sun: 2.6, sunColor: '#fff3e0', lamp: 0.12, hemi: 0.7, env: 0.35, exposure: 1 },
  /** 傍晚：太阳变橙、变弱 */
  dusk: { sun: 1.0, sunColor: '#ffae6b', lamp: 0.12, hemi: 0.45, env: 0.3, exposure: 0.92 },
  /** 夜里：冷蓝弱光，台灯保持暖色 */
  night: { sun: 0.5, sunColor: '#9fb4ff', lamp: 0.3, hemi: 0.22, env: 0.1, exposure: 0.95 },
  /** 真实书桌：台灯是主光 */
  room: { sun: 0, sunColor: '#fff3e0', lamp: 1.0, hemi: 0.15, env: 0.42, exposure: 1 },
  /** “另一盏灯亮了”：故事里台灯照进书页 */
  lampOn: { sun: 1.0, sunColor: '#ffae6b', lamp: 1.22, hemi: 0.45, env: 0.3, exposure: 0.92 },
};

const hex = (c: string) => { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const toHex = (v: number[]) => '#' + v.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');

/** 在两种灯光之间混合，k = 0～1 */
export function mixLights(a: LightSpec, b: LightSpec, k: number): LightSpec {
  const m = (x: number, y: number) => x + (y - x) * k;
  const ca = hex(a.sunColor), cb = hex(b.sunColor);
  return { sun: m(a.sun, b.sun), sunColor: toHex(ca.map((v, i) => m(v, cb[i]))), lamp: m(a.lamp, b.lamp), hemi: m(a.hemi, b.hemi), env: m(a.env, b.env), exposure: m(a.exposure, b.exposure) };
}
