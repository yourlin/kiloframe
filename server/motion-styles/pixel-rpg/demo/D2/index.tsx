// D2 存档位 → 缩略图放大 + 马赛克 → 4 色回忆（半分辨率 160×90 原生画，×2 贴回）；对话框换成 4 色皮肤
import React from "react";
import {
  PixelStage, corridor, fileList, village, blitDouble, win, text, dialog, snap, thumbExpand,
  thumbVillage, thumbCamp, thumbBattle, LUT, LIST, GBI, CORR, FB, clamp, eo, SaveFile,
} from "../../kit/pixel-rpg";

const FILES: SaveFile[] = [
  { label: "FILE 1", place: "HOLLOWMERE", time: "00:12", thumb: thumbVillage, lut: LUT.gb4 },
  { label: "FILE 2", place: "EMBER RIDGE", time: "23:48", thumb: thumbCamp, lut: LUT.nes },
  { label: "FILE 3", place: "ASHFALL KEEP", time: "51:09", thumb: thumbBattle, lut: LUT.full },
];
const LINE = "那年夏天，我们第一次走出村口。";

// 现在：走廊 + 从左滑入的存档位列表（0.3 秒 easeOut，整数像素）
function present(fb: FB, t: number) {
  corridor(fb, t, 99, { x: CORR.heroStop, pose: "idle" });
  const dx = Math.round(-190 * (1 - eo(clamp(t / 0.3, 0, 1))));
  const regs = fileList(fb, FILES, 0, t, { bob: t < 1.0, x: LIST.x + dx });
  return regs;
}
// 回忆：4 色村庄，lt = 回忆内秒数
function memory(fb: FB, t: number, lt: number) {
  // 存档标签和场景一起画在半分辨率上（字也是 2 倍像素），中文对话框画在全分辨率上（12 px 中文才读得清）
  const half = village(t, lt + 1.2, { walkEnd: 4.4, sunAt: 4.6 });
  win(half, 2, 2, 62, 13, "gb"); text(half, "FILE 1 00:12", 6, 5, GBI[0]);
  blitDouble(fb, half);
  if (lt > 0.9) dialog(fb, { skin: "gb", text: LINE, t: lt - 0.9 });
}

export default function D2() {
  return (
    <PixelStage
      draw={({ fb, t, W, H }) => {
        if (t < 0.9) {
          const regs = present(fb, t);
          return { lut: LUT.faded, regions: regs };
        }
        if (t < 1.65) {
          const a = snap(W, H, (f) => present(f, 0.9), LUT.faded);
          const b = snap(W, H, (f) => memory(f, t, 0), LUT.gb4);
          return { u32: thumbExpand(a, b, W, H, (t - 0.9) / 0.75, { x: LIST.x + 20, y: LIST.y + 17, w: LIST.thumbW, h: LIST.thumbH }) };
        }
        memory(fb, t, t - 1.65);
        return { lut: LUT.gb4 };
      }}
    />
  );
}
