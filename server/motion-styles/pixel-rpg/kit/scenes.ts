// scenes.ts — 现成的环境（全部是程序化像素画，按 t 秒画一帧）：
// 横向卷轴走廊（四层视差）、大门正面（整数像素仰摇）、4 色村庄（半分辨率）、8-bit 篝火夜、16-bit 战斗、缩略图、片名和片尾卡。
// 这些是旧版示范片的环境，做片时可以直接用、换色或照着写新的。
// @ts-nocheck 逐像素绘制代码；对外接口的类型见文件末尾
import { FB, C, T, GBI, bayer, bayer8, hash, vnoise, clamp, cyc, mod, sprFromRows } from './px';
import { drawChar, scarfTail, scarfTailBack, kidHero, kidMage, kidMagePoint } from './sprites';
import { crystal, halo, pedestal, door } from './props';
import { glow, LIGHT, DARK, shadowBlob, torch, torchGlow, warmLight } from './light';
import { text, textW, textOutlined, Ink } from './font';
import { win } from './ui';
let W = 320, H = 180;
const dims = (fb) => { W = fb.w; H = fb.h; };

// ————————————————————— 走廊（世界坐标，地面 y = 128）—————————————————————
export let FLOOR = 128;
export const CORR = { crystalX: 331, heroStop: 295, doorFar: 297 };
function farWall(fb, cam, t) {
  const off = Math.round(cam * .35);
  for (let y = 0; y < FLOOR; y++) for (let x = 0; x < W; x++) {
    const wx = x + off, row = Math.floor(y / 9), o2 = row % 2 ? 7 : 0, ly = y % 9;
    const mort = ly === 8 || (wx + o2) % 14 === 0;
    let c = mort ? C.ink : ly === 0 ? C.dslate : C.night;
    if (!mort && hash(Math.floor((wx + o2) / 14), row, 11) < .12) c = C.dslate;
    fb.d[y * W + x] = c;
  }
  // 拱窗（每 96 px），窗外夜空 + 星 + 月
  for (let k = Math.floor(off / 96) - 1; k <= Math.floor((off + W) / 96) + 1; k++) {
    const wx0 = k * 96 + 30; if (wx0 + 30 > CORR.doorFar) continue;
    const x0 = wx0 - off, top = 20, bot = 98, ww = 26, cx = x0 + ww / 2;
    for (let y = top; y < bot; y++) for (let x = x0; x < x0 + ww; x++) {
      const inArch = y > top + 12 || Math.hypot((x + .5 - cx) * 1.0, (y - (top + 13)) * 1.0) < ww / 2 - 0 && Math.abs(x + .5 - cx) < ww / 2;
      const pointed = y > top + 12 || (Math.abs(x + .5 - cx) < (y - top) * .95);
      if (!(inArch && pointed)) continue;
      const v = (y - top) / (bot - top);
      let c = bayer(x, y) < v * 1.4 ? C.dslate : C.night; if (v > .75 && bayer(x, y) < (v - .75) * 3) c = C.slate;
      if (hash(x + off, y, 5) < .012) c = C.silver;
      if (x === x0 || x === x0 + ww - 1 || (!pointed)) c = C.ink;
      fb.px(x, y, c);
    }
    // 窗棂 + 窗台
    fb.vline(Math.round(cx), top + 4, bot - 1, C.ink); fb.hline(x0, x0 + ww - 1, 60, C.ink);
    fb.rect(x0 - 3, bot, ww + 6, 3, C.slate); fb.hline(x0 - 3, x0 + ww + 2, bot, C.steel); fb.hline(x0 - 3, x0 + ww + 2, bot + 3, C.ink);
    // 月亮（只在一扇窗里）
    if (k === 2) { const mx = x0 + 18, my = top + 22; fb.disc(mx, my, 5, C.silver); fb.disc(mx + 2, my - 1, 4, C.night); for (let yy = my - 5; yy < my + 6; yy++) for (let xx = mx - 5; xx < mx + 6; xx++) { const i = yy * W + xx; if (xx >= 0 && xx < W && fb.d[i] === C.silver && Math.hypot(xx - mx, yy - my) > 4.2) fb.d[i] = C.white; } }
  }
}
// 月光斜束（窗 → 地面），在墙、柱之后叠加提亮
function moonShafts(fb, cam) {
  const off = Math.round(cam * .35);
  for (let k = Math.floor(off / 96) - 1; k <= Math.floor((off + W) / 96) + 1; k++) {
    const wx0 = k * 96 + 30; if (wx0 + 30 > CORR.doorFar) continue;
    const x0 = wx0 - off;
    for (let y = 62; y < FLOOR + 30; y++) {
      const sx = x0 + 4 + Math.round((y - 62) * .62), w = 18;
      for (let x = 0; x < w; x++) {
        const X = sx + x; if (X < 0 || X >= W || y >= H) continue;
        const edge = x < 2 || x > w - 3, fade = y > FLOOR ? 1 - (y - FLOOR) / 30 : 1;
        const on = edge ? ((X + y) % 4 === 0) : ((X + y) % 2 === 0);
        if (on && hash(X, y, 9) < fade) { const i = y * W + X; fb.d[i] = LIGHT[fb.d[i]]; }
      }
    }
  }
}
function colonnade(fb, cam, t, torchLit = 1) {
  const off = Math.round(cam * .7);
  for (let k = Math.floor(off / 72) - 1; k <= Math.floor((off + W) / 72) + 1; k++) {
    const wx = k * 72; if (wx > 420) continue;
    const x0 = wx - off, pw = 16;
    for (let y = 8; y < FLOOR; y++) for (let x = 0; x < pw; x++) {
      const u = x / (pw - 1); let c = u < .1 ? C.steel : u < .22 ? C.slate : u > .82 ? C.night : C.dslate;
      if (Math.abs(u - .45) < .04 || Math.abs(u - .65) < .04) c = C.night;
      fb.px(x0 + x, y, c);
    }
    for (const yy of [8, FLOOR - 7]) { fb.rect(x0 - 2, yy, pw + 4, 6, C.slate); fb.hline(x0 - 2, x0 + pw + 1, yy, C.steel); fb.hline(x0 - 2, x0 + pw + 1, yy + 5, C.ink); }
    // 拱（柱间上方）
    for (let x = x0 + pw; x < x0 + 72; x++) { const u = (x - x0 - pw) / (72 - pw), h = Math.round(18 * Math.sin(u * Math.PI)); for (let y = 0; y < 26 - h; y++) fb.px(x, y, y === 25 - h ? C.slate : y === 26 - h - 2 ? C.night : C.ink); }
    // 横幅（隔一个柱间一面）
    if (((k % 2) + 2) % 2 === 0) {
      const bx = x0 + pw + 20, sway = Math.round(Math.sin(t * 1.3 + k) * .6);
      for (let y = 22; y < 70; y++) for (let x = 0; x < 16; x++) {
        const tail = y > 62 && Math.abs(x - 7.5) < (y - 62) * 1.1; if (tail) continue;
        const X = bx + x + (y > 40 ? sway : 0);
        let c = x === 0 || x === 15 ? C.umber : x < 3 ? C.crimson : x > 12 ? C.umber : C.crimson;
        if (x > 2 && x < 13 && (y === 26 || y === 58)) c = C.amber;
        fb.px(X, y, c);
      }
      // 徽记：一颗水晶
      const ex = bx + 8 + sway, ey = 42;
      for (let d = 0; d < 6; d++) { fb.hline(ex - Math.floor(d / 2), ex + Math.floor(d / 2) - 1 + 1, ey - 5 + d, C.amber); fb.hline(ex - Math.floor(d / 2), ex + Math.floor(d / 2), ey + 5 - d, C.amber); }
      fb.hline(bx - 1, bx + 16, 21, C.dbrown); fb.px(bx - 2, 21, C.amber); fb.px(bx + 17, 21, C.amber);
    }
    // 火把（每根柱子）
    torch(fb, x0 + pw / 2, 64, t + k, torchLit);
  }
}
function colonnadeGlow(fb, cam, t, torchLit = 1) {
  const off = Math.round(cam * .7);
  for (let k = Math.floor(off / 72) - 1; k <= Math.floor((off + W) / 72) + 1; k++) { const wx = k * 72; if (wx > 420) continue; torchGlow(fb, wx - off + 8, 64, t + k, torchLit); }
}
function floor(fb, cam) {
  const off = Math.round(cam);
  for (let y = FLOOR; y < H; y++) {
    const dz = (y - FLOOR) / (H - FLOOR);
    for (let x = 0; x < W; x++) {
      const wx = x + off, band = Math.floor(Math.sqrt((y - FLOOR) * 3.2)), lb = Math.sqrt((y - FLOOR) * 3.2) % 1;
      const sp = 24 * (1 + dz * 1.6), jx = ((wx - (off + W / 2)) * (1 / (1 + dz * 1.6)) + off + W / 2);
      const joint = lb < .12 || ((jx % 24) + 24) % 24 < 1.1;
      let c = joint ? C.ink : (band % 2 ? C.night : C.dslate);
      if (!joint && hash(Math.floor(jx / 24), band, 3) < .2) c = C.night;
      if (y === FLOOR) c = C.slate; else if (y === FLOOR + 1) c = C.ink;
      fb.d[y * W + x] = c;
    }
  }
}
function fgPillars(fb, cam) {
  const off = Math.round(cam * 1.6);
  for (const wx of [150, 470]) {
    const x0 = wx - off; if (x0 > W || x0 < -30) continue;
    for (let y = 0; y < H; y++) for (let x = 0; x < 24; x++) { const c = x === 23 ? C.night : C.ink; fb.px(x0 + x, y, c); }
  }
}
// 水晶厅：门（远景层）+ 石台 + 水晶
function chamberBack(fb, cam, t) {
  const off = Math.round(cam * .35), dx = CORR.doorFar - off;
  if (dx < W) door(fb, dx, -150, 196, FLOOR + 150, 0, t, 1);
}
export function corridor(fb: FB, t: number, cam: number, hero: CorridorHero | null, o: { floor?: number } = {}): void {
  dims(fb); FLOOR = o.floor ?? H - 52;
  farWall(fb, cam, t);
  chamberBack(fb, cam, t);
  moonShafts(fb, cam);
  colonnade(fb, cam, t, 1);
  colonnadeGlow(fb, cam, t, 1);
  floor(fb, cam);
  // 水晶
  const cx = CORR.crystalX - Math.round(cam), cyc = FLOOR - 26 + Math.round(Math.sin(t * 2) * 1.2);
  if (cx > -30 && cx < W + 30) {
    pedestal(fb, cx, FLOOR + 1);
    halo(fb, cx, cyc, 20 + Math.round(hero.flare || 0), .9 + (hero.flare || 0) * .05);
    const xs = crystal(Math.floor(t * 8)); fb.blit(xs, cx - (xs.w >> 1), cyc - (xs.h >> 1));
    glow(fb, cx, FLOOR + 2, 16, .6, .3);
  }
  // 主角
  if (hero) {
    const hx = Math.round(hero.x - cam), spr = drawChar(hero.who || 'hero', hero.pose, { t });
    shadowBlob(fb, hx, FLOOR, 7);
    scarfTail(fb, hx - 2, FLOOR - 25 + (hero.pose === 'walk1' || hero.pose === 'walk3' ? -1 : 0), t, hero.wind ?? .55, 1, 16);
    fb.blit(spr, hx - spr.ox, FLOOR - spr.oy);
  }
  fgPillars(fb, cam);
}

// ————————————————————— 最终之门（正面，仰摇）—————————————————————
// 世界 y：门底 = 132（地面）；门高 440；camY < 0 表示镜头上移
export const DOOR = { floor: 134, w: 200, h: 452 };
export function doorScene(fb: FB, t: number, camY: number, o: DoorState): void {
  dims(fb);
  DOOR.floor = o.floor ?? H - 46;
  const top = DOOR.floor - DOOR.h, cy = Math.round(camY);
  const litT = o.torch || 0;                         // 0..1 火把依次点燃
  // 墙
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const wy = y + cy, row = Math.floor((wy + 900) / 9), o2 = row % 2 ? 7 : 0, ly = ((wy + 900) % 9);
    const mort = ly === 8 || (x + o2) % 14 === 0;
    let c = mort ? C.ink : ly === 0 ? C.dslate : C.night;
    if (!mort && hash(Math.floor((x + o2) / 14), row, 13) < .12) c = C.dslate;
    fb.d[y * W + x] = c;
  }
  // 两侧高处的横幅
  for (const bx of [Math.round(W / 2) - 138, Math.round(W / 2) + 122]) for (let k = 0; k < 3; k++) {
    const by = DOOR.floor - 120 - k * 110 - cy; if (by > H || by < -80) continue;
    for (let y = 0; y < 60; y++) for (let x = 0; x < 16; x++) { if (y > 52 && Math.abs(x - 7.5) < (y - 52) * 1.1) continue; fb.px(bx + x, by + y, x === 0 || x === 15 ? C.umber : x < 3 ? C.crimson : x > 12 ? C.umber : C.crimson); if (x > 2 && x < 13 && (y === 4 || y === 48)) fb.px(bx + x, by + y, C.amber); }
  }
  // 门上方的圆形玫瑰窗（仰摇到顶才看得到）
  { const rx = Math.round(W / 2), ry = top - 34 - cy, R = 26;
    if (ry > -R - 4 && ry < H + R) for (let y = -R - 3; y <= R + 3; y++) for (let x = -R - 3; x <= R + 3; x++) {
      const d = Math.hypot(x, y); if (d > R + 3) continue; const X = rx + x, Y = ry + y;
      if (d > R) { fb.px(X, Y, d > R + 2 ? C.ink : C.steel); continue; }
      const a = Math.atan2(y, x), seg = Math.floor((a + Math.PI) / (Math.PI / 6)), spoke = Math.abs(((a + Math.PI) / (Math.PI / 6)) % 1 - .5) > .42;
      let c = spoke || Math.abs(d - R * .55) < .8 ? C.ink : d < R * .55 ? (d < 5 ? C.amber : C.crimson) : [C.navy, C.plum, C.blue, C.crimson][seg % 4];
      if (!spoke && c !== C.ink && bayer(X, Y) < .15) c = LIGHT[c];
      fb.px(X, Y, c);
    } }
  // 门
  door(fb, Math.round(W / 2) - 100, top - cy, DOOR.w, DOOR.h, o.open || 0, t, o.runes ?? 1);
  // 火把（左右各 3 支，自下而上依次点燃）
  const tl = Math.round(W / 2) - 120, tr = Math.round(W / 2) + 120;
  const torches = [[tl, 70], [tr, 70], [tl, 190], [tr, 190], [tl, 310], [tr, 310]];
  torches.forEach(([x, h], i) => { const y = DOOR.floor - h - cy; const lit = clamp(litT * 6 - i * .8, 0, 1); if (y > -20 && y < H + 20) torch(fb, x, y, t + i, lit); });
  torches.forEach(([x, h], i) => { const y = DOOR.floor - h - cy; const lit = clamp(litT * 6 - i * .8, 0, 1); if (y > -40 && y < H + 40) torchGlow(fb, x, y, t + i, lit); });
  // 门缝的光洒在地面
  const fy = DOOR.floor - cy;
  for (let y = fy; y < H; y++) for (let x = 0; x < W; x++) {
    const d = y - fy; let c = d === 0 ? C.slate : d === 1 ? C.ink : (Math.floor(Math.sqrt(d * 4)) % 2 ? C.night : C.dslate);
    fb.px(x, y, c);
    const gw = (o.open || 0) * 90;
    if (gw > 0) { const f = 1 - Math.abs(x - W / 2) / (gw + d * 1.8); if (f > 0 && bayer(x, y) < f * .9) { const i = y * W + x; fb.d[i] = LIGHT[LIGHT[fb.d[i]]]; } }
  }
  // 主角（背面）
  if (o.hero) {
    const hx = o.hero.x ?? Math.round(W / 2), hy = o.hero.y - cy, spr = drawChar(o.hero.who || 'hero', o.hero.pose, { t });
    shadowBlob(fb, hx, hy, 7);
    fb.blit(spr, hx - spr.ox, hy - spr.oy);
    const neckY = hy - 22 - (o.hero.pose === 'backlook' ? 1 : 0) + (o.hero.pose === 'backpush' ? 1 : 0);
    scarfTailBack(fb, hx, neckY, t, o.hero.wind ?? .4, 14);
    if (o.hero.sil) { for (let y = 0; y < spr.h; y++) for (let x = 0; x < spr.w; x++) { if (spr.d[y * spr.w + x] === T) continue; const X = hx - spr.ox + x, Y = hy - spr.oy + y; if (bayer(X, Y) < o.hero.sil) fb.px(X, Y, o.hero.sil > .7 ? C.white : C.ink); } }
  }
}

// ———————————————— 回忆一：4 色村庄（半分辨率 160×90）————————————————
const [K, D, Lg, Wt] = GBI;
export function village(t: number, lt: number, o: { walkEnd?: number; sunAt?: number } = {}): FB {      // lt = 本段内时间；返回 160×90 的半分辨率缓冲
  const f = new FB(160, 90); f.clear(Wt);
  const walkEnd = o.walkEnd ?? 4.667, kx = 58 + Math.min(lt, walkEnd) * 27;      // 小孩世界 x（半分辨率）
  const cam = Math.round(clamp(kx - 62, 0, 150));
  // 天：晨雾抖动 + 太阳（指向远方后升起一点）
  for (let y = 0; y < 30; y++) for (let x = 0; x < 160; x++) if (bayer(x, y) < (1 - y / 30) * .45) f.px(x, y, Lg);
  const rise = clamp((lt - (o.sunAt ?? 5.25)) / 1.5, 0, 1), sx = 136 - Math.round(cam * .1), sy = 40 - Math.round(rise * 6);
  f.disc(sx - 0, sy, 7, Wt); for (let a = 0; a < 6.3; a += .22) f.px(Math.round(sx + Math.cos(a) * 8), Math.round(sy + Math.sin(a) * 8), Lg);
  if (rise > 0) for (let k = 0; k < 8; k++) { const a = -Math.PI + k * Math.PI / 7; for (let r = 11; r < 11 + rise * 7; r++) if ((r + k) % 2) f.px(Math.round(sx + Math.cos(a) * r), Math.round(sy + Math.sin(a) * r), Lg); }
  // 远山（视差 0.3）
  for (let x = 0; x < 160; x++) { const wx = x + cam * .3, top = Math.round(40 + 5 * Math.sin(wx * .05) + 3 * Math.sin(wx * .13)); for (let y = top; y < 56; y++) f.px(x, y, y === top ? D : Lg); }
  // 村庄（视差 0.8）：房子、树、炊烟
  const vo = Math.round(cam * .8);
  const house = (hx, w, h) => {
    const x0 = hx - vo, base = 58;
    for (let y = base - h; y < base; y++) for (let x = x0; x < x0 + w; x++) f.px(x, y, (x === x0 || x === x0 + w - 1) ? K : Wt);
    for (let i = 0; i < w / 2 + 2; i++) f.hline(x0 - 1 + i, x0 + w - i, base - h - 1 - i, i === 0 ? K : (i % 2 ? D : K));
    f.rect(x0 + 2, base - h + 3, 2, 2, K); f.rect(x0 + w - 5, base - 5, 3, 5, D);
    const cxm = x0 + w - 4; f.rect(cxm, base - h - w / 2 + 1, 2, 4, K);
    for (let k = 0; k < 4; k++) { const ph = (t * .6 + k * .25) % 1; f.px(cxm + Math.round(Math.sin(ph * 6 + k) * 1.5), base - h - w / 2 - 2 - Math.round(ph * 10), Lg); }
  };
  house(8, 14, 9); house(30, 18, 11); house(58, 12, 8);
  const tree = (tx, r) => { const x0 = tx - vo; f.disc(x0, 50, r, D); for (let a = 0; a < 6.3; a += .3) f.px(Math.round(x0 + Math.cos(a) * r), Math.round(50 + Math.sin(a) * r), K); f.vline(x0, 50 + r, 58, K); };
  tree(-4, 5); tree(50, 4); tree(78, 5);
  // 木栅门 + 路牌（1.0）
  for (let x = 88; x < 104; x += 3) { f.vline(x - cam, 50, 58, K); f.px(x - cam, 49, D); }
  f.hline(87 - cam, 104 - cam, 52, K); f.hline(87 - cam, 104 - cam, 55, K);
  f.rect(108 - cam, 46, 12, 5, D); f.rect(109 - cam, 47, 10, 3, Lg); f.vline(113 - cam, 51, 58, K);
  // 地面 + 小路 + 山坡
  for (let x = 0; x < 160; x++) {
    const wx = x + cam, hill = wx > 175 ? Math.round(Math.min(6, (wx - 175) * .12)) : 0, top = 58 - hill;
    for (let y = top; y < 90; y++) f.px(x, y, y === top ? K : (y < top + 3 ? Lg : (bayer(x + cam, y) < .28 ? K : D)));
    if (hash(wx, 3) < .12) f.px(x, top - 1, D);
  }
  // 小孩：同伴在后、主角在前（面向右），走路 8 fps 两帧；登顶后同伴指向太阳
  const hillAt = wx => wx > 175 ? Math.round(Math.min(6, (wx - 175) * .12)) : 0;
  const walking = lt < walkEnd, fr = walking ? Math.floor(lt * 8) : 0;
  const wx = Math.round(kx - 10 - cam), ax = Math.round(kx - cam);
  const wy = 58 - hillAt(kx - 10 + cam * 0 + 0) , ay = 58 - hillAt(kx);
  // 围巾（同伴的，比人还长）
  const ph = Math.floor(t * 8) % 3;
  for (let i = 1; i < 10; i++) f.px(wx + 3 - i, wy - 6 + Math.round(i * .25 + Math.sin(ph * 2 - i * .8) * .8), i % 4 === 0 ? K : D);
  f.blit(lt > (o.sunAt ?? 5.25) ? kidMagePoint() : kidMage(fr), wx, wy - 13);
  f.blit(kidHero(fr + 1), ax, ay - 13);
  return f;
}


// ———————————————— 回忆二：8-bit 篝火 ————————————————
const S8 = { k: C.ink, h: C.dbrown, H: C.brown, s: C.skin, c: C.navy, C: C.blue, d: C.dslate, b: C.umber, r: C.scarf, R: C.scarfD, g: C.green, G: C.dgreen, o: C.rust, O: C.clay };
const A8 = sprFromRows([
  '....kkkk......',
  '...kHHHHk.....',
  '..kHhhhhhk....',
  '..khhhssk.....',
  '..khhskssk....',
  '...khssssk....',
  '....kkssk.....',
  '...kcCCCk.....',
  '..kcCCCCCk....',
  '..kcCCCsssk...',
  '..kccccCkk....',
  '..kddddddkkk..',
  '..kddddddddbk.',
  '...kkkkkkkkbk.',
  '..........kbk.',
  '..........kbbk',
  '..........kkkk',
], S8);
const W8s = sprFromRows([
  '....kkkk......',
  '...kOOOOk.....',
  '..kOoooook....',
  '.kooooossk....',
  '.koooskssk....',
  '.kooosssk.....',
  '.ko.kksk......',
  '.k.kRrrRk.....',
  '..kgggggk.....',
  '..kgggssk.....',
  '..kggggsk.....',
  '..kGGGGGGkkk..',
  '..kGGGGGGGGbk.',
  '...kkkkkkkkbk.',
  '..........kbk.',
  '..........kbbk',
  '..........kkkk',
], S8);
export function campfire(fb: FB, t: number, lt: number, o: { wrapAt?: number; starAt?: number } = {}): void {
  dims(fb);
  // 天：黑 + 星（4 fps 闪）
  fb.clear(C.ink);
  for (let i = 0; i < 90; i++) { const x = Math.floor(hash(i, 1) * W), y = Math.floor(hash(i, 2) * 80); if (Math.floor(t * 4 + i) % 7 === 0) continue; fb.px(x, y, hash(i, 3) < .25 ? C.white : C.steel); }
  fb.disc(262, 26, 7, C.sand); fb.disc(265, 24, 6, C.ink);
  const ss = lt - (o.starAt ?? 6.0); if (ss > 0 && ss < .6) { const x = 40 + ss * 300, y = 14 + ss * 50; for (let k = 0; k < 14; k++) fb.px(Math.round(x - k * 2.2), Math.round(y - k * .4), k < 3 ? C.white : C.steel); }
  // 松林剪影（两层）
  for (let k = 0; k < 18; k++) {
    const tx = k * 20 - 8 + Math.round(hash(k, 4) * 8), th = 30 + Math.round(hash(k, 5) * 26), base = 96;
    for (let y = 0; y < th; y++) { const hw = Math.round((y / th) * 8 + (y % 5 < 2 ? 1 : 0)); fb.hline(tx - hw, tx + hw, base - th + y, C.teal); }
  }
  for (let y = 90; y < 100; y++) fb.hline(0, W - 1, y, C.teal);
  // 地面（深绿，火光照亮）
  for (let y = 100; y < H; y++) for (let x = 0; x < W; x++) fb.px(x, y, y === 100 ? C.green : (bayer(x, y) < .25 ? C.teal : C.dgreen));
  // 圆木凳
  const logY = 130;
  fb.rect(92, logY - 7, 86, 8, C.dbrown); fb.hline(92, 177, logY - 7, C.brown); fb.rect(92, logY - 7, 4, 8, C.tan); fb.px(93, logY - 4, C.dbrown); fb.hline(92, 177, logY, C.umber);
  // 篝火（3 帧）
  const fx = 222, fy = 136, fr = Math.floor(t * 8) % 3;
  for (let k = -2; k <= 2; k++) fb.line(fx - 11, fy + 1 + k * .5, fx + 11, fy - 1 - k * .5, k % 2 ? C.dbrown : C.brown);
  for (let k = 0; k < 7; k++) fb.px(fx - 12 + k * 4, fy + 3, C.slate);
  const flame = [[8, 8, 7, 7, 6, 5, 4, 4, 3, 2, 2, 1, 1], [8, 7, 7, 6, 6, 5, 5, 4, 3, 2, 1, 1, 0], [8, 8, 7, 6, 5, 5, 4, 3, 3, 2, 1, 1, 1]][fr];
  flame.forEach((w, i) => { const sxo = [0, 1, -1][fr] * (i > 6 ? 1 : 0); for (let dx = -w; dx <= w; dx++) fb.px(fx + dx + sxo, fy - 2 - i, i < 4 ? (Math.abs(dx) < w - 2 ? C.yellow : C.orange) : i < 8 ? (Math.abs(dx) < w - 1 ? C.amber : C.red) : C.red); });
  for (let k = 0; k < 6; k++) { const ph = (t * .9 + k * .21) % 1; fb.px(fx + Math.round(Math.sin(ph * 9 + k) * 5), fy - 16 - Math.round(ph * 36), ph < .5 ? C.amber : C.red); }
  // 暖光：地面的绿在火光里变成暖棕，靠近火变成锈红（不是普通提亮）
  warmLight(fb, fx, fy, 74 + (fr === 1 ? 2 : 0));
  // 两人（8-bit：同一骨架、去高光阶）
  const wrap = clamp((lt - (o.wrapAt ?? 1e9)) / 1.4, 0, 1), close = wrap >= 1;
  const ax = 124 + (close ? 3 : 0), wxp = 150;
  const aS = drawChar('hero', close ? 'sitlean' : 'sit', { t, flat: true, scarf: close }), wS = drawChar('mage', 'sit', { t, flat: true });
  fb.blit(aS, ax - aS.ox, logY - 6 - aS.oy + 6);
  for (let i = 1; i < 11; i++) fb.px(wxp - 2 - Math.round(i * .45), logY - 25 + i, i % 3 ? C.scarf : C.scarfD);
  fb.blit(wS, wxp - wS.ox, logY - 6 - wS.oy + 6);
  // 围巾的另一端沿弧线绕到他脖子上
  const n0 = [wxp - 1, logY - 25], n1 = [ax + 1, logY - 26];
  if (wrap > 0 && !close) {
    const steps = 22, m = Math.round(steps * wrap);
    for (let i = 0; i <= m; i++) { const u = i / steps, x = n0[0] + (n1[0] - n0[0]) * u, y = n0[1] - Math.sin(u * Math.PI) * 9; fb.px(Math.round(x), Math.round(y), C.scarf); fb.px(Math.round(x), Math.round(y) + 1, C.scarfD); }
  }
  if (close) for (let x = n1[0]; x <= n0[0]; x++) { const y = n1[1] + 1 + Math.round(Math.sin((x - n1[0]) / (n0[0] - n1[0]) * Math.PI) * 2); fb.px(x, y, C.scarf); fb.px(x, y + 1, C.scarfD); }
}

// ———————————————— 回忆三：16-bit 战斗 ————————————————
export const BATTLE = { ground: 110, heroX: 228, allyX0: 258, allyX1: 196 };
function shadeBeast(fb, t, charge, hit) {
  const cx = 70, cy = 72, br = Math.sin(t * 3) * 1.5;
  const R = (x, y) => {       // 形体：几团噪声圆的并集
    const blobs = [[0, 8, 34], [-18, -6, 20], [16, -12, 22], [-26, 24, 16], [24, 22, 18], [0, -26, 16]];
    let v = -1e9;
    for (const [bx, by, r] of blobs) { const d = r + br - Math.hypot(x - bx, (y - by) * 1.1); v = Math.max(v, d); }
    return v + (hash(Math.round(x / 2), Math.round(y / 2), Math.floor(t * 8)) - .5) * 3;
  };
  for (let y = -56; y < 48; y++) for (let x = -56; x < 60; x++) {
    const v = R(x, y); if (v < 0) continue;
    const X = cx + x, Y = cy + y;
    let c = v < 1.5 ? C.plum : v < 3 ? C.night : C.ink;
    if (v > 3 && bayer(X, Y) < .12 && y < 0) c = C.night;
    fb.px(X, Y, c);
  }
  // 角
  for (let i = 0; i < 12; i++) { fb.px(cx - 12 - i, cy - 36 - Math.round(i * .9), C.night); fb.px(cx - 11 - i, cy - 36 - Math.round(i * .9), C.ink); fb.px(cx + 14 + i, cy - 38 - Math.round(i * .8), C.night); fb.px(cx + 13 + i, cy - 38 - Math.round(i * .8), C.ink); }
  // 眼：红色、闪
  const eye = Math.floor(t * 5) % 9 === 0 ? C.crimson : C.hot;
  for (const ex of [cx + 6, cx + 20]) { fb.hline(ex - 3, ex + 3, cy - 18, eye); fb.hline(ex - 2, ex + 2, cy - 17, C.red); }
  glow(fb, cx + 13, cy - 18, 14, .6);
  // 嘴：一道锯齿獠牙缝
  for (let x = -10; x <= 16; x++) { const y = cy - 6 + Math.round(Math.abs(x - 3) * .12); fb.px(cx + 8 + x, y, C.crimson); if (x % 4 === 0) { fb.px(cx + 8 + x, y + 1, C.silver); fb.px(cx + 8 + x, y + 2, C.steel); } if (x % 4 === 2) fb.px(cx + 8 + x, y - 1, C.silver); }
  // 爪
  for (const [bx, dir] of [[cx - 22, -1], [cx + 30, 1]]) for (let k = 0; k < 3; k++) for (let i = 0; i < 6; i++) fb.px(bx + k * 4 * dir + Math.round(i * .5 * dir), cy + 40 + i, i > 3 ? C.silver : C.night);
  // 蓄力：嘴前暗红能量球
  if (charge > 0) {
    const ox = cx + 34, oy = cy - 4, r = 3 + charge * 10;
    for (let y = -r - 3; y <= r + 3; y++) for (let x = -r - 3; x <= r + 3; x++) { const d = Math.hypot(x, y); if (d > r) { if (d < r + 2.5 && Math.floor(d * 2 - t * 30) % 3 === 0) fb.px(ox + x, oy + y, C.hot); continue; } fb.px(ox + x, oy + y, d < r * .45 ? C.pink : d < r * .75 ? C.hot : C.crimson); }
    glow(fb, ox, oy, r * 3, .8);
  }
}
function wardShield(fb, x, y, t, k) {       // 六边形护盾（施放 k 0..1）
  const R = 20 * k;
  for (let a = 0; a < 6; a++) {
    const a0 = a * Math.PI / 3 + Math.PI / 6, a1 = a0 + Math.PI / 3;
    fb.line(x + Math.cos(a0) * R * .6, y + Math.sin(a0) * R, x + Math.cos(a1) * R * .6, y + Math.sin(a1) * R, Math.floor(t * 12 + a) % 3 ? C.cyan : C.white);
  }
  for (let yy = -R; yy <= R; yy++) for (let xx = -R * .6; xx <= R * .6; xx++) { const X = Math.round(x + xx), Y = Math.round(y + yy); if (bayer(X, Y) < .12 * k && (X + Y) % 2 === 0) { const i = Y * W + X; fb.d[i] = LIGHT[fb.d[i]]; } }
}
export function battle(fb: FB, t: number, lt: number, st: BattleState): void {
  dims(fb);    // st: {allyState, blast, scarfOnly, uiHide}
  // 天：黄昏
  const skyC = [C.plum, C.plum, C.rose, C.pink, C.orange, C.amber, C.yellow];
  for (let y = 0; y < BATTLE.ground; y++) { const v = y / 96 * (skyC.length - 1), b = Math.min(skyC.length - 2, Math.floor(v)), f = v - b; for (let x = 0; x < W; x++) fb.d[y * W + x] = y > 96 ? C.yellow : skyC[bayer(x, y) < f ? b + 1 : b]; }
  fb.disc(250, 84, 16, C.yellow); fb.disc(250, 84, 12, C.white);
  // 远处废墟城堡剪影（慢漂）
  const drift = Math.round(lt * 1.5);
  const towers = [[150, 40, 16], [172, 26, 12], [196, 48, 20], [226, 34, 12], [262, 54, 22], [292, 30, 14], [312, 60, 12]];
  for (const [x, y, w] of towers) { const X = x - drift; fb.rect(X, y, w, BATTLE.ground - y, C.umber); fb.vline(X, y, BATTLE.ground, C.dbrown); for (let c = 0; c < w; c += 4) fb.rect(X + c, y - 3, 2, 3, C.umber); if (hash(x, 1) < .6) fb.rect(X + w / 2 - 1, y + 8, 2, 4, C.orange); }
  for (let x = 0; x < W; x++) { const h = Math.round(92 + 5 * Math.sin((x + drift) * .04)); for (let y = h; y < BATTLE.ground; y++) fb.px(x, y, y === h ? C.plum : C.umber); }
  // 地面：石板
  for (let y = BATTLE.ground; y < H; y++) for (let x = 0; x < W; x++) {
    const d = y - BATTLE.ground, row = Math.floor(Math.sqrt(d * 5)), joint = (Math.sqrt(d * 5) % 1) < .15 || ((x + row * 13) % 30 === 0);
    fb.px(x, y, d === 0 ? C.tan : joint ? C.umber : (row % 2 ? C.dbrown : C.brown));
  }
  // 余烬（调色板循环）
  for (let k = 0; k < 26; k++) { const ph = (lt * .35 + hash(k, 7)) % 1, x = Math.round(hash(k, 8) * W + Math.sin(lt * 2 + k) * 6), y = Math.round(BATTLE.ground + 10 - ph * 120); fb.px(x, y, [C.yellow, C.amber, C.orange, C.red][(k + Math.floor(lt * 10)) % 4]); }
  if (st.enemy !== false) shadeBeast(fb, t, st.charge || 0);
  // 队伍（面向左 = 翻转）
  const g = BATTLE.ground;
  const ap = st.heroPose || 'ready', aspr = drawChar(st.heroWho || 'hero', ap, { t, scarf: false });
  shadowBlob(fb, BATTLE.heroX, g, 7);
  fb.blit(aspr, BATTLE.heroX - (aspr.w - aspr.ox), g - aspr.oy, true);
  if (st.allyX !== undefined && st.allyVis) {
    const wp = st.allyPose || 'idle', wspr = drawChar(st.allyWho || 'mage', wp, { t });
    const wx = Math.round(st.allyX);
    shadowBlob(fb, wx, g, 7);
    scarfTail(fb, wx + 3, g - (wp === 'kneel' ? 19 : 24), t, .7, -1, 13);
    if (!st.blink) fb.blit(wspr, wx - (wspr.w - wspr.ox), g - wspr.oy, true);
  }
  if (st.scarfOnly) {       // 地上只剩她的围巾
    const x0 = BATTLE.allyX1;
    const rows = ['....rrr.....', '..rrRRrrr...', '.rRrrrrRrr..', 'rRr..rrrRrrr', 'R.......RrR.'];
    rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (r[x] !== '.') fb.px(x0 - 6 + x, g - 5 + y, r[x] === 'r' ? C.scarf : C.scarfD); });
  }
  if (st.ward > 0) wardShield(fb, BATTLE.allyX1 - 16, g - 16, t, st.ward);
  if (st.beam > 0) {       // 冲击光束
    for (let y = -7; y <= 7; y++) for (let x = 104; x < 200; x++) { const f = 1 - Math.abs(y) / 8; if (bayer(x, y + 64) < f * st.beam) fb.px(x, g - 18 + y, Math.abs(y) < 3 ? C.white : C.hot); }
  }
}
// 战斗底部窗（名字 + HP）；队伍名字用 NAMES（setPartyNames 改）
export const NAMES = ['HERO', 'MAGE'];
export function setPartyNames(a: string, b: string): void { NAMES[0] = a; NAMES[1] = b; }
export function battleUI(fb: FB, hpW: number, allyKO = false, heroHp = '188/350'): void {
  dims(fb);
  win(fb, 8, H - 46, W - 16, 42);
  text(fb, NAMES[0], 20, H - 36, C.white, C.night); text(fb, 'HP', 70, H - 36, C.silver, C.night); text(fb, heroHp, 88, H - 36, C.white, C.night);
  const wc = allyKO ? C.slate : C.white;
  text(fb, NAMES[1], 20, H - 22, wc, allyKO ? null : C.night); text(fb, 'HP', 70, H - 22, allyKO ? C.slate : C.silver, allyKO ? null : C.night);
  text(fb, (hpW < 10 ? ' ' : '') + hpW + '/280', 88, H - 22, allyKO ? C.slate : hpW < 30 ? C.red : C.white, allyKO ? null : C.night);
  // 右侧：行动栏（装饰）
  text(fb, 'FIGHT', W - 106, H - 36, C.steel, C.night); text(fb, 'MAGIC', W - 106, H - 22, C.steel, C.night); text(fb, 'ITEM', W - 58, H - 36, C.steel, C.night); text(fb, 'RUN', W - 58, H - 22, C.slate, C.night);
}

// ———————————————— 缩略图（40×22）————————————————
export function thumbVillage(fb: FB, x0: number, y0: number): void {
  const f = new FB(20, 11); f.clear(Wt);
  f.disc(14, 4, 2, Wt); for (let a = 0; a < 6.3; a += .5) f.px(Math.round(14 + Math.cos(a) * 3), Math.round(4 + Math.sin(a) * 3), Lg);
  for (let x = 0; x < 20; x++) { const tp = Math.round(6 + Math.sin(x * .4)); for (let y = tp; y < 11; y++) f.px(x, y, y === tp ? D : Lg); }
  for (let x = 0; x < 20; x++) for (let y = 8; y < 11; y++) f.px(x, y, y === 8 ? K : D);
  f.rect(2, 4, 4, 4, Wt); f.hline(1, 6, 3, K); f.px(3, 5, K);
  f.px(9, 6, K); f.px(9, 7, K); f.px(11, 6, K); f.px(11, 7, D);
  for (let y = 0; y < 11; y++) for (let x = 0; x < 20; x++) fb.rect(x0 + x * 2, y0 + y * 2, 2, 2, f.d[y * 20 + x]);
}
export function thumbCamp(fb: FB, x0: number, y0: number): void {
  fb.rect(x0, y0, 40, 22, C.ink);
  for (let i = 0; i < 10; i++) fb.px(x0 + Math.floor(hash(i, 21) * 40), y0 + Math.floor(hash(i, 22) * 10), C.white);
  for (let k = 0; k < 6; k++) { const tx = x0 + k * 8 + 2; for (let y = 0; y < 8; y++) fb.hline(tx - Math.round(y / 3), tx + Math.round(y / 3), y0 + 8 + y, C.dgreen); }
  fb.rect(x0, y0 + 16, 40, 6, C.teal);
  fb.px(x0 + 27, y0 + 15, C.yellow); fb.px(x0 + 27, y0 + 14, C.amber); fb.px(x0 + 26, y0 + 16, C.red); fb.px(x0 + 28, y0 + 16, C.red); fb.px(x0 + 27, y0 + 13, C.red);
  fb.rect(x0 + 14, y0 + 13, 2, 3, C.navy); fb.px(x0 + 14, y0 + 12, C.dbrown); fb.rect(x0 + 18, y0 + 13, 2, 3, C.green); fb.px(x0 + 18, y0 + 12, C.rust); fb.hline(x0 + 15, x0 + 18, y0 + 13, C.scarf);
}
export function thumbBattle(fb: FB, x0: number, y0: number): void {
  for (let y = 0; y < 22; y++) for (let x = 0; x < 40; x++) fb.px(x0 + x, y0 + y, y < 5 ? C.plum : y < 9 ? (bayer(x, y) < .5 ? C.rose : C.plum) : y < 13 ? C.pink : y < 15 ? C.orange : C.brown);
  for (const [x, y, w] of [[22, 6, 3], [27, 4, 2], [31, 8, 4], [36, 5, 2]]) fb.rect(x0 + x, y0 + y, w, 15 - y, C.umber);
  for (let y = 0; y < 10; y++) for (let x = 0; x < 12; x++) if (Math.hypot(x - 6, (y - 5) * 1.1) < 5.5) fb.px(x0 + 3 + x, y0 + 5 + y, C.ink);
  fb.px(x0 + 7, y0 + 8, C.hot); fb.px(x0 + 10, y0 + 8, C.hot);
  fb.rect(x0 + 26, y0 + 13, 2, 3, C.green); fb.px(x0 + 26, y0 + 12, C.rust); fb.px(x0 + 25, y0 + 13, C.scarf);
  fb.rect(x0 + 31, y0 + 13, 2, 3, C.navy); fb.px(x0 + 31, y0 + 12, C.dbrown);
}
export function thumbNow(fb: FB, x0: number, y0: number, t = 0): void {      // 新存档：现在（褪色）
  for (let y = 0; y < 22; y++) for (let x = 0; x < 40; x++) fb.px(x0 + x, y0 + y, y > 15 ? C.dslate : C.night);
  for (let x = 4; x < 40; x += 12) fb.rect(x0 + x, y0 + 2, 3, 14, C.slate);
  fb.rect(x0 + 18, y0 + 11, 2, 5, C.navy); fb.px(x0 + 18, y0 + 10, C.dbrown); fb.px(x0 + 17, y0 + 12, C.scarf); fb.px(x0 + 16, y0 + 12, C.scarf);
  fb.px(x0 + 26, y0 + 10, C.xc); fb.px(x0 + 26, y0 + 11, C.xb); fb.px(x0 + 26, y0 + 9, C.xw);
}

// ———————————————— 片名 / 结尾卡 ————————————————
const titleCol = (y) => y < 2 ? C.white : y < 4 ? C.silver : y < 6 ? C.steel : C.slate;
export function titleCard(fb: FB, alpha: number, lines: string[] = ['TITLE'], y0 = 22, col: Ink = titleCol): void {          // alpha 0..1：按 Bayer 显现
  dims(fb);
  const tmp = new FB(W, H); tmp.clear(T);
  lines.forEach((s, k) => textOutlined(tmp, s, Math.round((W - textW(s, 2)) / 2), y0 + k * 20 + (k ? k * 4 : 0) * (lines.some(l => /[^\x00-\x7f]/.test(l)) ? 1 : 0), col, C.ink, 2));
  for (let i = 0; i < tmp.d.length; i++) { const c = tmp.d[i]; if (c === T) continue; const x = i % W, y = (i / W) | 0; if (bayer(x, y) < alpha) fb.d[i] = c; }
}
export function endCard(fb: FB, t: number, lt: number, o: { title?: string; prompt?: string; line1?: string; line2?: string; scarf?: boolean } = {}): void {
  dims(fb);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) fb.d[y * W + x] = bayer(x, y) < y / H * .8 ? C.night : C.ink;
  for (let i = 0; i < 60; i++) { const x = Math.floor(hash(i, 31) * W), y = Math.floor(hash(i, 32) * H); if (Math.floor(t * 3 + i) % 5) fb.px(x, y, hash(i, 33) < .3 ? C.silver : C.slate); }
  const mx = Math.round(W / 2), xs = crystal(Math.floor(t * 8)); halo(fb, mx, 38, 16, .9); fb.blit(xs, mx - (xs.w >> 1), 38 - (xs.h >> 1));
  const c2 = y => y < 2 ? C.white : y < 4 ? C.yellow : y < 6 ? C.amber : C.orange;
  const s1 = o.title ?? 'THE END';
  textOutlined(fb, s1, Math.round((W - textW(s1, 2)) / 2), 64, c2, C.ink, 2);
  const cont = o.prompt ?? 'CONTINUE';
  if (lt > .6) { text(fb, cont, mx - Math.round(textW(cont) / 2) + 4, 94, C.white, C.navy); if (Math.floor(t * 2.5) % 2 === 0) text(fb, '▶', mx - Math.round(textW(cont) / 2) - 8, 94, C.yellow); }
  const l1 = o.line1 ?? '', l2 = o.line2 ?? '';
  text(fb, l1, Math.round((W - textW(l1)) / 2), 132, C.steel, C.ink);
  text(fb, l2, Math.round((W - textW(l2)) / 2), 146, C.silver, C.ink);
  // 一条红围巾随风从左下飘过
  if (o.scarf === false) return;
  const u = lt / 4.1, sx = -20 + u * 360, sy = 170 - u * 150 + Math.sin(u * 9) * 6;
  for (let i = 0; i < 16; i++) { const x = Math.round(sx - i * 1.4), y = Math.round(sy + i * .6 + Math.sin(t * 7 - i * .7) * 1.6); fb.px(x, y, i % 5 === 0 ? C.scarfL : C.scarf); fb.px(x, y + 1, C.scarfD); }
}

// —— 对外接口（类型）——
/** 走廊里的角色：x 世界坐标（摄像机前），pose 姿势名，who 角色 id，flare 水晶光晕加大（存档时的闪光），wind 围巾风力 */
export type CorridorHero = { x: number; pose: string; who?: string; flare?: number; wind?: number };
/** 大门：open 0..1、torch 0..1（火把自下而上依次点燃）、runes 符文亮度、hero 背面角色（y = 脚底的世界 y，sil 0..1 溶成白剪影）、floor 地面 y */
export type DoorState = { open?: number; torch?: number; runes?: number; floor?: number; hero?: { x?: number; y: number; pose: string; who?: string; wind?: number; sil?: number } };
/** 战斗：主角（右，面向左）、同伴走位、蓄力 / 护盾 / 光束、KO 闪烁 */
export type BattleState = {
  heroPose?: string; heroWho?: string;
  allyX?: number; allyVis?: boolean; allyPose?: string; allyWho?: string; blink?: boolean; scarfOnly?: boolean;
  ward?: number; charge?: number; beam?: number; enemy?: boolean;
};
