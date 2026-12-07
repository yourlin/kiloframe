// D1 走廊横卷：褪色的"现在"，只有保护色（围巾红、水晶青）保留颜色；片名 Bayer 溶入溶出
import React from "react";
import { PixelStage, corridor, titleCard, LUT, darken, clamp, eio, cyc } from "../../kit/pixel-rpg";

export default function D1() {
  return (
    <PixelStage
      draw={({ fb, t }) => {
        // 镜头：0.3 秒后开始摇，5.5 秒 easeInOut 摇 99 px；主角 36 px/s 往右走，8 fps 四帧
        const cam = Math.round(99 * eio(clamp((t - 0.3) / 5.5, 0, 1)));
        corridor(fb, t, cam, { x: 70 + 36 * t, pose: "walk" + cyc(t, 8, 4) });
        if (t >= 0.6 && t < 3.6) {
          const a = t < 1.5 ? (t - 0.6) / 0.9 : t > 3.0 ? 1 - (t - 3.0) / 0.6 : 1;
          titleCard(fb, a, ["THE LAST", "SAVE POINT"], 22);
        }
        // 开头 0.5 秒调色板步进淡入（4 级，不是透明度）
        return { lut: t < 0.5 ? darken(LUT.faded, 0.75 * (1 - t / 0.5)) : LUT.faded };
      }}
    />
  );
}
