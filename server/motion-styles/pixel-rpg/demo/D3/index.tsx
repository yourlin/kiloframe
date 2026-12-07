// D3 8-bit 篝火（同一骨架去掉高光阶，过 LUT.nes）→ 遇敌旋涡 → 16-bit 战斗（顶部战报窗、底部 HP 窗、屏幕震动）
import React from "react";
import {
  PixelStage, campfire, battle, battleUI, battleMsg, dialog, text, snap, encounterSwirl, shake,
  portraitMage8, setPartyNames, whiten, LUT, C, FB, BATTLE, clamp, eo, cyc,
} from "../../kit/pixel-rpg";

setPartyNames("HERO", "MAGE");
const SWIRL = 3.1, FIGHT = 3.9;
function camp(fb: FB, t: number) {
  campfire(fb, t, t, { starAt: 2.2 });
  text(fb, "FILE 2 · EMBER RIDGE · 23:48", 6, 5, C.white);
  if (t > 0.5) dialog(fb, { skin: "nes", portrait: portraitMage8(), text: "冷吗？围巾分你一半。", t: t - 0.5 });
}

export default function D3() {
  return (
    <PixelStage
      draw={({ fb, t, W, H }) => {
        if (t < SWIRL) { camp(fb, t); return { lut: LUT.nes }; }
        if (t < FIGHT) {
          // 旋涡开始时篝火画面放慢到 0.3 倍
          const a = snap(W, H, (f) => camp(f, SWIRL + (t - SWIRL) * 0.3), LUT.nes);
          return { u32: encounterSwirl(a, W, H, (t - SWIRL) / (FIGHT - SWIRL)) };
        }
        const lt = t - FIGHT;
        // 同伴跳上前施法（0.3 秒 easeOut），之后敌人蓄力
        const hop = clamp((lt - 0.5) / 0.3, 0, 1);
        const allyX = BATTLE.allyX0 + (BATTLE.allyX1 - BATTLE.allyX0) * eo(hop);
        battle(fb, t, lt, {
          heroPose: lt > 1.3 && lt < 1.6 ? "hurt" : "ready", allyVis: true, allyX,
          allyPose: hop > 0 && hop < 1 ? "walk" + cyc(t, 12, 4) : hop >= 1 ? "cast" : "idle",
          ward: lt > 0.85 ? clamp((lt - 0.85) / 0.2, 0, 1) : 0, charge: clamp((lt - 0.6) / 0.7, 0, 1) * (lt < 1.3 ? 1 : 0),
          beam: lt >= 1.3 && lt < 1.5 ? 1 - (lt - 1.3) / 0.2 : 0,
        });
        battleMsg(fb, lt < 0.9 ? "影兽出现了！" : "MAGE 使用了守护！", lt < 0.9 ? lt : lt - 0.9);
        battleUI(fb, 214, false, "188/350");
        return { lut: lt >= 1.3 && lt < 1.39 ? whiten(LUT.full, 1) : LUT.full, post: (u, w, h) => shake(u, w, h, lt - 1.3) };
      }}
    />
  );
}
