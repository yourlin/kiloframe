// 示范片的镜头（旧版 film.js 的时间线搬迁，t 用旧片的秒；D1–D3 各取一段映射过来）。
import { g, W, H, rect, line, circle, text, font, over, inkA, layer, lerp, seg, ss, eio, eo, ei, clamp, mulberry } from "../../kit/risograph";
import { PAL, riderBike, pigeon, baguette } from "./rider";
import { river, RIVER, street, ST, bakeryBuilding, park, PARK } from "./world";

const cam = (z, px, py, dx = 0, dy = 0) => g.setTransform(z, 0, 0, z, px * (1 - z) + dx, py * (1 - z) + dy);
const step = t => Math.floor(t * 12) / 12;          // 角色表演 on twos
const RS = .7;                                       // 街道段人物比例
const riderAt = (x, y, s, o) => layer(() => riderBike(x, y, s, { shadow: false, ...o }), o.halo ?? 5);

// ───────── 各镜头 ─────────
export const SHOT = {
  street(t) {
    const v = 240, cx = (t - 2) * v, tt = step(t);
    street({ cx, light: 0, sun: 0 });
    const wa = cx / (96 * RS), crank = wa / 2.2;
    const yawn = tt > 3.2 && tt < 4.3;
    riderAt(760, ST.RY, RS, { crank, wa, lean: .22, expr: yawn ? 'yawn' : (tt > 6.8 ? 'calm' : 'sleepy'), headO: { tilt: yawn ? -.12 : 0 }, ph: tt, scarfAmt: .7, bob: Math.sin(crank * 2) * 2 });
    // 片名（只印在蓝版上），2.0 起由左往右刷出，5.5 拍点撤下
    if (t >= 2 && t < 5.5) {
      g.save(); g.beginPath(); g.rect(0, 0, lerp(300, 1700, eo(seg(t, 2, 2.45))), H); g.clip();
      text('SUNDAY RIDE', 960, 215, font(900, 190), [1, 0, 0], 'center', 'alphabetic', 8);
      text('周日骑行 · 三块版印出来的早晨', 960, 285, font(500, 40), [1, 0, 0], 'center', 'alphabetic', 8);
      g.restore();
    }
    return {};
  },
  bakery(t) {
    const Z = 1.3, v = 240, bb = bakeryBuilding(), doorX = bb.x + bb.w - 56;
    const cx12 = doorX - 710, cx = cx12 + (t - 12) * v, tt = step(t);
    const light = ss(seg(t, 8, 8.4));
    cam(Z, 760, ST.RY);
    street({ cx, light, sun: ss(seg(t, 8.2, 15)), lamps: 1 - seg(t, 13, 15) });
    // 面包师的手（从门里伸出）
    const ext = ss(seg(tt, 10.8, 11.5)) * (1 - ss(seg(tt, 12.4, 12.9)));
    const hx = doorX - cx + ext * 120, hy = ST.FB - 100 - ext * 110;
    if (ext > .01) {
      line([[doorX - cx - 20, ST.FB - 96], [hx, hy]], 36, [1, 0, .3]);
      line([[doorX - cx - 20, ST.FB - 96], [hx, hy]], 26, [0, .0, .0]);
      line([[doorX - cx - 20, ST.FB - 96], [lerp(doorX - cx - 20, hx, .4), lerp(ST.FB - 96, hy, .4)]], 26, [.3, 0, .1]);
      circle(hx + 6, hy, 13, PAL.skin);
      if (tt < 12) baguette(hx + 8, hy - 20, 210, -1.1);
    }
    // 骑车人
    const wa = cx / (96 * RS), crank = wa / 2.2;
    const hand = [(hx + 8 - 760) / RS, (hy - 8 - ST.RY) / RS];
    let o: any = { crank, wa, lean: .2, ph: tt, scarfAmt: .8, expr: 'calm', bob: Math.sin(crank * 2) * 2 };
    const inB = () => baguette(200, -330, 200, -1.15);
    if (tt >= 11.0 && tt < 12) { o.expr = tt > 11.5 ? 'surprise' : 'look'; o.headO = { tilt: -.15 }; o.armBend = 1; const k = ss(seg(tt, 11.2, 11.9)); o.armN = [lerp(42, hand[0] - 8, k), lerp(-306, hand[1] + 6, k)]; }
    else if (tt >= 12 && tt < 14.4) {
      const up = ss(seg(tt, 12, 12.4)), down = ss(seg(tt, 13.6, 14.4));
      o.headFlip = tt > 12.3 && tt < 13.3; o.expr = 'joy'; o.armBend = -1;
      const pUp = [-30, -560], pBk = [190, -330];
      o.armN = [lerp(lerp(hand[0], pUp[0], up), pBk[0], down), lerp(lerp(hand[1], pUp[1], up), pBk[1], down)];
      o.hand = w => { baguette(w[0] + 2, w[1] - 30 + down * 20, 200, lerp(-1.25, -1.15, down)); circle(w[0], w[1], 11, PAL.skin); };
      if (tt >= 12.9 && tt < 13.3) o.gripF = [50, -318];   // 另一只手按铃
    } else if (tt >= 14.4) { o.inBasket = inB; o.expr = 'calm'; }
    riderAt(760, ST.RY, RS, o);
    g.setTransform(1, 0, 0, 1, 0, 0);
    return {};
  },
  park(t) {
    const tt = step(t);
    park({ cx: 0, t });
    // 静止大全景：人物从左入画（塔蒂式：人小、景大）
    const x = lerp(-180, 520, seg(t, 16, 19)), s = .52;
    const wa = x / (96 * s), crank = wa / 2.2;
    riderAt(x, PARK.path + 20, s, { crank, wa, lean: .2, ph: tt, scarfAmt: .8, expr: 'calm', inBasket: () => baguette(200, -330, 200, -1.15), halo: 4 });
    // 小径右侧啄食的鸽子（伏笔）
    for (let i = 0; i < 5; i++) pigeon(1150 + i * 110 + (i % 2) * 30, PARK.path + 18 - (i % 2) * 10, .5, { pose: (Math.floor(tt * 2) + i) % 3 ? 'peck' : 'walk', step: tt * 2 + i * .3, flip: i % 2 === 1 });
    return {};
  },
  pigeons(t) {
    const tt = step(t);
    // 低机位：地平线压低，草地只露一条，天占大半
    cam(1.25, 960, 1080, 0, 0);
    park({ cx: 300 + (t - 19) * 60, t });
    g.setTransform(1, 0, 0, 1, 0, 0);
    // 车从左后方驶入
    const bx = lerp(-260, 820, seg(t, 19, 21.5)), s = .78;
    const wa = bx / (96 * s), crank = wa / 2.2;
    const gy = 1000;
    riderAt(bx, gy - 30, s, { crank, wa, lean: .2, ph: tt, scarfAmt: .8, expr: tt > 19.9 ? 'surprise' : 'calm', inBasket: () => baguette(200, -330, 200, -1.15), gripF: tt > 19.4 && tt < 19.8 ? [50, -318] : undefined });
    // 前景鸽群
    const R = mulberry(77);
    const birds = [];
    for (let i = 0; i < 16; i++) birds.push({ x: 150 + R() * 1700, y: gy + 20 + R() * 60, s: 1.2 + R() * 1.2, ph: R(), dx: (R() - .3) * 900, dy: -(700 + R() * 700), delay: R() * .35, fl: R() < .5 });
    birds.sort((a, b) => a.s - b.s);
    const flock = [];
    for (const b of birds) {
      const tb = t - 20 - b.delay;
      if (tb < 0) {
        if (b.y < gy + 20 + 60 && b.s < 2.6) pigeon(b.x, b.y - 30 * b.s, b.s * .9, { pose: (Math.floor(tt * 2 + b.ph * 5)) % 3 ? 'peck' : 'walk', step: tt * 2 + b.ph, flip: b.fl, tilt: t > 19.6 ? -.3 : 0 });
      } else flock.push(b);
    }
    // 起飞的鸽群：叠印（翅膀的蓝叠在粉花、黄天上 → 紫、绿）
    layer(() => {
      for (const b of flock) {
        const tb = t - 20 - b.delay, k = eo(clamp(tb / 1.4));
        const x = b.x + b.dx * k, y = b.y - 30 * b.s + b.dy * (tb * .9 - tb * tb * .08), s = b.s * (1 + tb * .35);
        pigeon(x, y, s * .85, { pose: 'fly', frame: Math.floor(tt * 12 / 1 + b.ph * 4), flip: b.dx < 0, rot: -.35 * Math.sign(b.dx) });
      }
    }, 3);
    return {};
  },
  passenger(t) {
    const tt = step(t), sc = 1.25, X = 640, Y = 1135;
    const cx = 900 + (t - 21.5) * 200;
    cam(1.7, 960, 820, 0, 0);
    park({ cx, t });
    g.setTransform(1, 0, 0, 1, 0, 0);
    const wa = cx / (96 * sc), crank = wa / 2.2;
    const land = seg(tt, 21.5, 22.05);
    const o: any = { crank, wa, lean: .2, ph: tt, scarfAmt: .8, bob: Math.sin(crank * 2) * 2, inBasket: () => baguette(200, -330, 200, -1.15) };
    o.expr = tt < 22.2 ? 'calm' : tt < 22.9 ? 'surprise' : 'joy';
    if (tt >= 22.2 && tt < 23.6) { o.headDX = 8; o.headO = { tilt: .3, lookX: 2, lookY: 3 }; }
    riderAt(X, Y, sc, o);
    // 鸽子落在车筐边（法棍旁）
    const px = X + 250 * sc, py = Y - 345 * sc;
    layer(() => {
      if (land < 1) pigeon(lerp(px + 620, px, eo(land)), lerp(py - 460, py, eo(land)), 1.3, { pose: 'fly', frame: Math.floor(tt * 12), flip: true });
      else pigeon(px, py, 1.3, { pose: 'stand', flip: true, tilt: tt > 22.6 && tt < 23.4 ? .45 : 0, look: tt > 22.6 && tt < 23.4 ? 'back' : undefined });
    }, 4);
    return {};
  },
  sun(t) {
    // 24.0–24.6：粉色圆从车筐那里长大吞没整个画面；24.6 画面底下换成河边；24.6–25.4 缩回成河上的太阳
    const grow = t < 24.6;
    let r, cxs, cys;
    if (grow) { SHOT.passenger(t); r = lerp(20, 2300, ei(seg(t, 24.0, 24.6))); cxs = 640 + 250 * 1.25; cys = 1135 - 400 * 1.25; }
    else {
      SHOT.riverRide(t);
      const k = eio(seg(t, 24.6, 25.5));
      r = lerp(2300, 330, k); cxs = lerp(960, 1000, k); cys = lerp(540, 500, k);
    }
    over(() => { g.beginPath(); g.arc(cxs, cys, r, 0, 7); g.fillStyle = inkA([0, 0, 1]); g.fill(); });
    return grow ? {} : { water: waterFx(t) };
  },
  riverRide(t) {
    const tt = step(t);
    river({ cx: 0 });
    const s = .98, y = RIVER.quay + 4;
    const x = lerp(260, 860, eo(seg(t, 24.6, 26.0)));
    const wa = x / (96 * s), crank = wa / 2.2;
    riderAt(x, y, s, { crank, wa, lean: .18, ph: tt, scarfAmt: .6, expr: 'calm', inBasket: () => baguette(200, -330, 200, -1.15) });
    layer(() => pigeon(x + 205 * s, y - (304 + 36) * s, s * 1.15, { pose: 'stand', flip: true }), 4);
    return { water: waterFx(t) };
  },
  stop(t) {
    const tt = step(t);
    river({ cx: 0 });
    const s = .98, x = 860, y = RIVER.quay + 4;
    const fd = ss(seg(tt, 26, 26.3));
    const o: any = { crank: .4, wa: 860 / (96 * s), lean: lerp(.18, .03, fd), ph: tt, scarfAmt: lerp(.6, .25, fd), expr: tt > 27.1 && tt < 27.25 ? 'blink' : 'calm', inBasket: () => baguette(200, -330, 200, -1.15) };
    if (fd > 0) { o.footDown = [lerp(-10, 30, fd), 0]; o.hip = [lerp(-88, -52, fd), lerp(-290, -252, fd)]; }
    if (tt > 26.6) o.headO = { tilt: .18, lookY: 2 };   // 低头看水
    riderAt(x, y, s, o);
    const ptilt = [0, .35, -.2, .4, 0, -.3][Math.floor((t - 26) * 2) % 6];
    layer(() => pigeon(x + 205 * s, y - (304 + 36) * s, s * 1.15, { pose: 'stand', flip: true, tilt: ptilt }), 4);
    return { water: waterFx(t) };
  },
};
export function waterFx(t) {
  const br = t >= 26 && t < 28 ? ss(seg(t, 26.05, 27.8)) : (t >= 28 && t < 28.4 ? 1 - seg(t, 28, 28.15) : 0);
  return { y: RIVER.horizon, b: RIVER.quay, amp: 6 + br * 12, t, sep: .3 + br * 1.4, refl: .6 };
}
