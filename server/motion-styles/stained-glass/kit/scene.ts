// 场景渲染：一个状态对象 → 一帧。相机是对墙面的仿射视图（cam = [x, y, 缩放]）；
// 地面由合成器按墙脚处一致的透视画出；光束和灰尘在 2D 里画（加色）。从旧引擎原样搬来，只把 1920×1080 写死的地方换成画面宽高。
import { mulberry, hash, RGB } from './lib';
import { Pass } from './glass';
import { FLOOR, LW, BOT, APEX, drawStone, drawTracery, drawLancet, drawRose, LTINT, WindowLayout, LancetState } from './window';
import type { Comp } from './comp';

/** 一帧的全部状态。时间用秒；坐标用世界单位（尖顶窗宽 300，墙脚 y = 900） */
export type SceneState = {
  /** 相机 [x, y, 缩放]：缩放 1 时 1 世界单位 = 1 像素（以 1080 短边为准，竖屏自动按短边换算） */
  cam: [number, number, number];
  /** 镜头内的秒数（光的闪烁、光束、灰尘飘动用） */
  time: number;
  /** 每扇尖顶窗的内容（下标和 makeWindow 的扇序一致） */
  lancets?: LancetState[];
  // —— 阳光（见 light.ts 的 SUN 预设） ——
  /** 光带中心的 x（世界单位）：光带照到哪扇窗，哪扇窗就亮 */
  sunU: number;
  /** 光带宽，默认 310（一扇窗宽 + 10）；刀口细光 18；整面都亮 3200 */
  bandW?: number;
  /** 光带边缘的柔和宽度，默认 24 */
  bandSoft?: number;
  /** 光带斜度（x + skew·y），默认 0.06 */
  skew?: number;
  sunI: number;
  sunCol: RGB;
  /** 投影方向：地面光斑相对窗户的水平偏移、伸进屋里的长度（太阳越低越长） */
  sx: number;
  sz: number;
  skyI?: number; skyCol?: RGB;
  roseI?: number; roseCol?: RGB;
  amb?: number; ambCol?: RGB;
  haze?: number;
  /** 0 = 只有墙；1 = 墙 + 透视地面；2 = 俯拍地面（topCam） */
  floorMode?: 0 | 1 | 2;
  floor?: { camD: number; eyeH: number };
  /** 俯拍相机 [X, Z, 缩放] */
  topCam?: [number, number, number];
  /** 投影贴图覆盖的地面范围 [x, z, 宽, 深] */
  pm?: [number, number, number, number];
  pmBlur?: number;
  patchK?: number;
  /** 点光源 [x, y, 半径, 强度, [r,g,b]]：故事里的灯、余烬、焊花、裂纹闪光 */
  pts?: [number, number, number, number, RGB][];
  /** 石腰线上的刻字：[文字, 字号, 竖向偏移, 透明度] */
  inscription?: [string, number, number, number?][];
  gild?: number;
  /** 扫过刻字的光 [x, 宽, 强度, y] */
  sweep?: [number, number, number, number];
  /** 每扇窗光束的颜色（默认按 LTINT） */
  tints?: RGB[];
  raysK?: number;
  expo?: number; bloom?: number; thr?: number; vign?: number; sat?: number; contrast?: number;
  /** 0～1 压黑（开场的黑、收尾的黑） */
  fade?: number;
  tint?: RGB;
  /** 叠加层（画在最上面，不进光影）：(ctx, M) */
  overlay?: (O: CanvasRenderingContext2D, M: DOMMatrix) => void;
};

const PMW = 1024, PMH = 768;
export type Layers = { G: CanvasRenderingContext2D; S: CanvasRenderingContext2D; R: CanvasRenderingContext2D; O: CanvasRenderingContext2D; P: CanvasRenderingContext2D };
export type LayerCanvases = { G: HTMLCanvasElement; S: HTMLCanvasElement; R: HTMLCanvasElement; O: HTMLCanvasElement; P: HTMLCanvasElement };

/** 画面宽高下的相机矩阵（cam 的缩放按短边 1080 换算） */
export function camMatrix(cam: number[], w = 1920, h = 1080) {
  const k = Math.min(w, h) / 1080;
  return new DOMMatrix().translate(w / 2, h / 2).scale(cam[2] * k).translate(-cam[0], -cam[1]);
}
/** 每扇窗被光带照到的比例 0～1 */
export function lancetLit(W: WindowLayout, st: { sunU: number; bandW?: number }) {
  const B = st.bandW ?? 310;
  return W.LX.map(cx => { const a = Math.max(cx - LW / 2, st.sunU - B / 2), b = Math.min(cx + LW / 2, st.sunU + B / 2); return Math.max(0, b - a) / LW; });
}
// 屋里一点（X 沿墙，H 离地高，Z 离墙）投到画面
function proj3(cam: number[], fl: { camD: number; eyeH: number }, X: number, H: number, Z: number, w: number, h: number): [number, number] {
  const s = cam[2], dist = fl.camD - Z, yb = (FLOOR - cam[1]) * s + h / 2, y0 = yb - s * fl.eyeH;
  return [w / 2 + (X - cam[0]) * s * fl.camD / dist, y0 + s * fl.camD * (fl.eyeH - H) / dist];
}

export function renderScene(Lc: Layers, L: LayerCanvases, comp: Comp, W: WindowLayout, st0: SceneState) {
  const { G, S, R, O, P } = Lc;
  const w = L.G.width, h = L.G.height, k = Math.min(w, h) / 1080;
  const st = st0;
  for (const c of [G, S, R, O]) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h); }
  const cam: [number, number, number] = [st.cam[0], st.cam[1], st.cam[2] * k], M = camMatrix(st.cam, w, h);
  const hw = w / 2 / cam[2], hh = h / 2 / cam[2], view = [cam[0] - hw, cam[1] - hh, cam[0] + hw, cam[1] + hh];
  const top = st.floorMode === 2;
  const LX = W.LX, ROSE = W.rose;
  const lit = lancetLit(W, st).map(v => v * (st.sunI > 0 ? 1 : 0));
  const lan = st.lancets || [];
  if (!top) {
    drawStone(S, W, M, view, { inscription: st.inscription, gild: st.gild });
    const Pz = new Pass(G, S); Pz.setTransform(M);
    for (let i = 0; i < LX.length; i++) {
      const cx = LX[i]; if (cx + LW / 2 + 40 < view[0] || cx - LW / 2 - 40 > view[2]) continue;
      Pz.setTransform(M); drawLancet(Pz, W, i, lan[i] || {});
    }
    if (ROSE && view[1] < ROSE.y + ROSE.r) { Pz.setTransform(M); drawRose(Pz, W); }
    drawTracery(S, W, M);
  }
  // 地面光斑贴图（平行阳光把玻璃投到地上）
  let pmRect: number[] | null = null;
  const fl = st.floor || { camD: 2600, eyeH: 300 };
  if ((st.floorMode || 0) > 0 && st.sunI > 0) {
    const rx = st.pm ? st.pm[0] : -1800, rz = st.pm ? st.pm[1] : 0, rw = st.pm ? st.pm[2] : 3600, rh = st.pm ? st.pm[3] : 2700;
    pmRect = [rx, rz, rw, rh];
    P.setTransform(1, 0, 0, 1, 0, 0); P.fillStyle = '#000'; P.fillRect(0, 0, PMW, PMH);
    const kx = PMW / rw, ky = PMH / rh, sx = st.sx, sz = st.sz;
    const PM = new DOMMatrix([kx, 0, -sx * kx, -sz * ky, (FLOOR * sx - rx) * kx, (FLOOR * sz - rz) * ky]);
    const Pp = new Pass(P, P, 'proj');
    for (let i = 0; i < LX.length; i++) {
      if (lit[i] <= .01) continue;
      P.save(); P.globalAlpha = Math.min(1, lit[i]); Pp.setTransform(PM);
      P.fillStyle = '#000';
      drawLancet(Pp, W, i, lan[i] || {}); P.restore();
    }
    P.setTransform(1, 0, 0, 1, 0, 0);
    P.filter = `blur(${st.pmBlur ?? 3}px)`; P.globalCompositeOperation = 'copy'; P.drawImage(L.P, 0, 0); P.filter = 'none'; P.globalCompositeOperation = 'source-over';
  }
  // 光束 + 灰尘
  const time = st.time || 0;
  if (!top && st.sunI > 0 && (st.raysK ?? 1) > 0) {
    R.globalCompositeOperation = 'lighter';
    for (let i = 0; i < LX.length; i++) {
      if (lit[i] <= .01) continue;
      const cx = LX[i], tint = (st.tints && st.tints[i]) || LTINT[i % LTINT.length], n = 14;
      for (let q = 0; q < n; q++) {
        const u0 = q / n, u1 = (q + 1) / n, xa = cx - LW / 2 + u0 * LW, xb = cx - LW / 2 + u1 * LW;
        const ytop = APEX + 60 + Math.abs((u0 + u1) / 2 - .5) * 200, ybot = BOT;
        const pr = (x: number, y: number) => { const H = FLOOR - y; return [proj3(cam, fl, x, H, 0, w, h), proj3(cam, fl, x + H * st.sx, 0, H * st.sz, w, h)]; };
        const [a0, a1] = pr(xa, ytop), [b0, b1] = pr(xb, ytop), [c0, c1] = pr(xb, ybot);
        const flick = .55 + .45 * Math.sin(q * 2.7 + time * .6 + hash(q + i * 9) * 6) * Math.sin(q * 1.3 + time * .23);
        const I = lit[i] * st.sunI * .05 * flick * (st.raysK ?? 1) * Math.min(1, .75 / Math.max(.5, st.cam[2]) + .15);
        const gr = R.createLinearGradient(a0[0], a0[1], a1[0], a1[1]);
        const col = (m: number) => `rgba(${Math.round(255 * Math.min(1, tint[0] * st.sunCol[0] * I * m))},${Math.round(255 * Math.min(1, tint[1] * st.sunCol[1] * I * m))},${Math.round(255 * Math.min(1, tint[2] * st.sunCol[2] * I * m))},1)`;
        gr.addColorStop(0, col(.08)); gr.addColorStop(.22, col(.8)); gr.addColorStop(.45, col(1)); gr.addColorStop(1, col(.3));
        R.fillStyle = gr; R.beginPath(); R.moveTo(a0[0], a0[1]); R.lineTo(b0[0], b0[1]); R.lineTo(c0[0], c0[1]); R.lineTo(c1[0], c1[1]); R.lineTo(b1[0], b1[1]); R.lineTo(a1[0], a1[1]); R.closePath(); R.fill();
      }
      const rnd = mulberry(77 + i);
      for (let q = 0; q < 90; q++) {
        const u = rnd(), v = (rnd() + time * .012 * (.5 + rnd())) % 1, yw = APEX + 80 + rnd() * (BOT - APEX - 80);
        const x = cx - LW / 2 + u * LW, H = FLOOR - yw, X = x + H * st.sx * v, Hh = H * (1 - v), Z = H * st.sz * v;
        const p = proj3(cam, fl, X + Math.sin(time * .7 + q) * 8, Hh + Math.cos(time * .5 + q * 1.7) * 6, Z, w, h);
        const tw = .5 + .5 * Math.sin(time * 2.2 + q * 3.1);
        const a = lit[i] * st.sunI * .16 * tw * (st.raysK ?? 1), r = (.8 + rnd() * 1.6) * Math.sqrt(cam[2]);
        R.fillStyle = `rgba(${Math.round(255 * Math.min(1, a))},${Math.round(235 * Math.min(1, a))},${Math.round(200 * Math.min(1, a))},1)`;
        R.beginPath(); R.arc(p[0], p[1], r, 0, 7); R.fill();
      }
    }
    R.globalCompositeOperation = 'source-over';
  }
  if (st.overlay) { O.setTransform(1, 0, 0, 1, 0, 0); st.overlay(O, M); }
  const lancets = LX.map((cx, i) => ({ rect: [cx - LW / 2, APEX, cx + LW / 2, BOT], I: lit[i] * st.sunI }));
  if (ROSE) lancets.push({ rect: [ROSE.x - ROSE.r, ROSE.y - ROSE.r, ROSE.x + ROSE.r, ROSE.y + ROSE.r], I: st.roseI || 0 });
  // 合成器的 uniform 数组固定 6 格：前 5 格是尖顶窗，第 6 格是玫瑰窗
  const L6 = lancets.slice(0, Math.min(5, LX.length));
  while (L6.length < 5) L6.push({ rect: [0, 0, 0, 0], I: 0 });
  L6.push(ROSE ? lancets[LX.length] : { rect: [0, 0, 0, 0], I: 0 });
  const tc = st.topCam ? [st.topCam[0], st.topCam[1], st.topCam[2] * k] : undefined;
  comp.render(L, {
    cam, sunU: st.sunU, bandW: st.bandW ?? 310, bandSoft: st.bandSoft ?? 24, skew: st.skew ?? .06, sunI: st.sunI, sunCol: st.sunCol,
    skyI: st.skyI ?? .16, skyCol: st.skyCol, roseI: st.roseI || 0, roseCol: st.roseCol || st.sunCol, roseC: ROSE ? [ROSE.x, ROSE.y] : [0, -99999], roseR: ROSE ? ROSE.r : 0,
    amb: st.amb ?? .18, ambCol: st.ambCol, haze: st.haze ?? .55, raysK: 1, lancets: L6, pts: st.pts || [],
    sweep: st.sweep, floorMode: st.floorMode || 0, floorY: FLOOR, camD: fl.camD, eyeH: fl.eyeH, patchK: st.patchK ?? 1.1, pmRect: pmRect || [0, 0, 1, 1], topCam: tc,
    expo: st.expo ?? 1.1, bloom: st.bloom ?? .55, thr: st.thr ?? .5, vign: st.vign ?? .4, sat: st.sat ?? 1.1, contrast: st.contrast ?? .12, fade: st.fade || 0, tint: st.tint, time,
  });
}
