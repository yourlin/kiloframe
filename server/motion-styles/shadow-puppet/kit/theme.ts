// 皮影戏的身份常量：染色、灯光、后期、字体。数字来自旧版引擎（gl.js、main.js、DEMO.md）。
export { DYE } from './carve';

/** 字体：平台只有 Noto Sans CJK SC */
export const FONT = { cjk: '"Noto Sans CJK SC", "Noto Sans SC", sans-serif' };

/** 灯和幕布合成的默认参数（ShadowScreen 用；单位：幕布单位 = 1080 高画面里的 1 像素） */
export const LIGHT = {
  sigB: 700,            // 宽光瓣 σ
  sigC: 120,            // 热点 σ
  amb: 0.3,             // 每盏灯的环境底光
  core: 0.95,           // 热点强度（相对光瓣）
  lcol: [1, 0.77, 0.46] as [number, number, number],    // 油灯光色（暖，不是白）
  hotcol: [1, 0.9, 0.62] as [number, number, number],   // 热点色
  expo1: 1.75,          // 曝光 = expo1 / √(亮灯总强度)
  bloom: 0.3,           // 辉光强度（一盏灯 .28，十盏灯 .48，点灯瞬间 .5）
  thr: 0.72,            // 辉光阈值
  bcol: [1, 0.82, 0.6] as [number, number, number],     // 辉光色
  vign: 0.45,           // 暖暗角强度（朝 .7,.47,.25 的褐色，不发灰）
  sat: 1.1,             // 饱和
  contrast: 0.15,       // S 曲线
  grain: 0.025,         // 颗粒
  fadeWarm: [1, 0.82, 0.55] as [number, number, number], // 闪暖白
};

/** 戏台和字幕的颜色 */
export const STAGE = {
  lacquer: '#2a0d08', lacquer2: '#46140c', gold: '#8a6430', backstage: '#0d0705',
  placardTop: 'rgba(46,22,14,.93)', placardMid: 'rgba(30,14,9,.93)', placardBot: 'rgba(22,10,7,.93)',
  placardLine: 'rgba(168,129,63,.8)', seal: '#b3261b', sealText: '#f6dcc0', cream: '#f3e2bf',
};
