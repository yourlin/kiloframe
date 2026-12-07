// 示范用线框模型：一辆城市电助力车（车架、车轮、下管里的电池、后轮毂电机、前碟刹）。只为示范，做片时按题材自己建模型。
import { WireBuilder, prepModel, normalizeModel, WireModel } from "../../kit/hologram-hud";

let cached: WireModel | null = null;
export function ebike(): WireModel {
  if (cached) return cached;
  const M = new WireBuilder("E-BIKE");
  const R = 0.35, RA = [-0.56, R, 0], FA = [0.56, R, 0];
  const BB = [-0.04, 0.29, 0], ST = [-0.24, 0.84, 0], HB = [0.4, 0.66, 0], HT = [0.35, 0.86, 0], SC = [-0.21, 0.76, 0];
  // 车架
  M.part("frame", { anchor: [0.1, 0.7, 0] });
  M.piece("frame-main");
  M.tube(BB, ST, 0.019, { rings: 9, seg: 10, longs: 4 });
  M.tube([-0.22, 0.79, 0], [0.37, 0.8, 0], 0.017, { rings: 10, seg: 10, longs: 4 });
  M.tube(HB, HT, 0.024, { rings: 4, seg: 12, longs: 6 });
  for (const s of [-1, 1]) {
    M.tube(BB, [RA[0] + 0.02, RA[1], 0.065 * s], 0.012, { rings: 8, seg: 8, longs: 3, zA: 0.03 * s });
    M.tube(SC, [RA[0] + 0.02, RA[1] + 0.02, 0.065 * s], 0.01, { rings: 8, seg: 8, longs: 3, zA: 0.012 * s });
  }
  for (const s of [-1, 1]) M.tube([0.4, 0.64, 0.045 * s], [FA[0], FA[1], 0.05 * s], 0.013, { rings: 7, seg: 8, longs: 3 });
  M.tube([0.4, 0.64, -0.05], [0.4, 0.64, 0.05], 0.018, { rings: 3, seg: 8, longs: 4 });
  M.tube(HT, [0.36, 0.97, 0], 0.013, { rings: 4, seg: 8, longs: 4 });
  M.tube([0.36, 0.97, 0], [0.43, 0.99, 0], 0.013, { rings: 3, seg: 8, longs: 4 });
  M.box([0.43, 0.99, 0], [0.04, 0.04, 0.07]);
  M.polyTube([[0.33, 1.0, -0.32], [0.4, 1.0, -0.18], [0.43, 0.99, 0], [0.4, 1.0, 0.18], [0.33, 1.0, 0.32]], 0.011, { seg: 8, longs: 3, ringsPer: 3 });
  for (const s of [-1, 1]) M.tube([0.335, 1.0, 0.3 * s], [0.32, 1.0, 0.4 * s], 0.017, { rings: 4, seg: 8, longs: 4 });
  M.tube(ST, [-0.27, 0.95, 0], 0.014, { rings: 4, seg: 8, longs: 4 });
  M.saddle([-0.29, 0.975, 0]);
  M.box([-0.27, 0.955, 0], [0.05, 0.024, 0.04]);
  for (const s of [-1, 1]) M.tube([-0.36, 0.966, 0.02 * s], [-0.19, 0.966, 0.02 * s], 0.004, { rings: 2, seg: 6, longs: 2 });
  M.fender(RA, R + 0.035, 0.05, 1.75, 3.35);
  M.fender(FA, R + 0.035, 0.05, 0.1, 1.65);
  for (const s of [-1, 1]) {
    M.tube([RA[0], RA[1], 0.03 * s], [RA[0] + Math.cos(2.6) * (R + 0.035), RA[1] + Math.sin(2.6) * (R + 0.035), 0.024 * s], 0.004, { rings: 2, seg: 6, longs: 2 });
    M.tube([FA[0], FA[1], 0.05 * s], [FA[0] + Math.cos(0.35) * (R + 0.035), FA[1] + Math.sin(0.35) * (R + 0.035), 0.024 * s], 0.004, { rings: 2, seg: 6, longs: 2 });
  }
  M.tube([0.4, 0.64, 0], [0.43, 0.72, 0], 0.006, { rings: 2, seg: 6, longs: 2 });
  M.tube([SC[0], SC[1], 0], [-0.3, 0.74, 0], 0.006, { rings: 2, seg: 6, longs: 2 });
  M.tube([0.355, 0.87, 0], [0.44, 0.88, 0], 0.007, { rings: 3, seg: 6, longs: 3 });
  M.tube([0.44, 0.88, 0], [0.49, 0.88, 0], 0.028, { rings: 3, seg: 12, longs: 6 });
  M.disc([0.495, 0.88, 0], [1, 0, 0], 0.028, { rings: [0.028, 0.018, 0.008], seg: 16 });
  // 传动
  M.piece("drive");
  M.ring(BB, [0, 0, 1], 0.095, 32, 0.04);
  M.ring(BB, [0, 0, 1], 0.08, 32, 0.04);
  M.ring([RA[0], RA[1], 0.04], [0, 0, 1], 0.05, 24);
  M.beltLines([BB[0], BB[1], 0.04], 0.095, [RA[0], RA[1], 0.04], 0.05);
  for (const s of [-1, 1]) {
    const ang = s > 0 ? -1.15 : 1.99;
    const tip = [BB[0] + Math.cos(ang) * 0.17, BB[1] + Math.sin(ang) * 0.17, 0.08 * s];
    M.tube([BB[0], BB[1], 0.06 * s], tip, 0.011, { rings: 4, seg: 6, longs: 3 });
    M.box([tip[0], tip[1], tip[2] + 0.05 * s], [0.1, 0.018, 0.09]);
  }
  M.tube([BB[0], BB[1], -0.07], [BB[0], BB[1], 0.07], 0.024, { rings: 3, seg: 12, longs: 6 });
  // 车轮
  for (const [id, c] of [["wheel-r", RA], ["wheel-f", FA]] as [string, number[]][]) {
    M.part(id, { anchor: c });
    M.piece(id);
    M.wheel(c, R, { hub: id === "wheel-f" ? 0.03 : 0, spokes: id === "wheel-f" ? 24 : 18, spokeFrom: id === "wheel-f" ? 0.03 : 0.095 });
  }
  // 电池：下管上半固定，下盖沿下管滑出，电芯留在原地发白
  M.part("battery", { anchor: [0.19, 0.485, 0.05], tagDir: -1 });
  const dA = [BB[0] + 0.03, BB[1] + 0.03, 0], dB = [HB[0] - 0.01, HB[1] - 0.01, 0];
  M.piece("battery-shell");
  M.tube(dA, dB, 0.045, { rings: 14, seg: 14, longs: 6, arc: [0.58, 0.92] });
  M.piece("battery-cover", { explode: [-0.2, -0.165, 0.07] });
  M.tube(dA, dB, 0.047, { rings: 14, seg: 10, longs: 5, arc: [-0.08, 0.58] });
  M.piece("battery-cells", { internal: true, hot: true });
  M.cells(dA, dB, 0.03, 10, 2);
  M.piece("battery-bms", { internal: true });
  M.board(dA, dB, 0.3, 0.62);
  // 后轮毂电机：轴向拆开（盖 / 转子 / 定子 / 盖）
  M.part("motor", { anchor: [RA[0], RA[1], 0.045], center: [RA[0], RA[1], 0.06] });
  M.piece("motor-capL", { explode: [0, 0, -0.11] });
  M.hubCap([RA[0], RA[1], -0.035], -1);
  M.piece("motor-rotor", { explode: [0, 0, 0.1], axis: { c: RA, d: [0, 0, 1] }, internal: true });
  M.magnetRing(RA, 0.088, 0.075, 0.05, 28);
  M.piece("motor-stator", { explode: [0, 0, 0.2], axis: { c: RA, d: [0, 0, 1] }, internal: true });
  M.stator(RA, 0.066, 0.03, 0.036, 24);
  M.piece("motor-capR", { explode: [0, 0, 0.31] });
  M.hubCap([RA[0], RA[1], 0.035], 1);
  // 前碟刹
  M.part("brakes", { anchor: [FA[0] - 0.033, FA[1] + 0.066, 0.09], center: [FA[0] - 0.036, FA[1] + 0.078, 0.08] });
  M.piece("brake-rotor", { box: false, explode: [0, 0, 0.01], axis: { c: [FA[0], FA[1], 0.06], d: [0, 0, 1] } });
  M.rotor([FA[0], FA[1], 0.06], 0.08);
  const RC = 0.074, AC = 2.03, ZR = 0.06;
  M.piece("brake-caliperA", { explode: [0, 0, 0.1] }); M.caliperHalf(FA, RC, AC, ZR, 1);
  M.piece("brake-pistonsA", { explode: [0, 0, 0.078], hot: true }); M.pistons(FA, RC, AC, ZR, 1);
  M.piece("brake-padA", { explode: [0, 0, 0.045] }); M.pad(FA, RC, AC, ZR, 1);
  M.piece("brake-caliperB", { explode: [0, 0, -0.06] }); M.caliperHalf(FA, RC, AC, ZR, -1);
  M.piece("brake-pistonsB", { explode: [0, 0, -0.043], hot: true }); M.pistons(FA, RC, AC, ZR, -1);
  M.piece("brake-padB", { explode: [0, 0, -0.025] }); M.pad(FA, RC, AC, ZR, -1);
  M.piece("brake-line", { explode: [0, 0, 0.1], box: false });
  M.polyTube([[FA[0] - 0.04, FA[1] + 0.085, 0.08], [0.47, 0.6, 0.07], [0.43, 0.75, 0.07], [0.4, 0.92, 0.08], [0.36, 0.99, 0.2], [0.34, 1.0, 0.27]], 0.006, { seg: 6, longs: 2, ringsPer: 3 });
  M.lever([0.34, 1.0, 0.27]);
  cached = normalizeModel(prepModel(M.toJSON()));
  return cached;
}
