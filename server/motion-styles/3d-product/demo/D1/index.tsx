// 示范 D1（英雄镜）：手机从台面下升起、落稳，相机慢速环绕 20°，一道柔光扫过揭幕，左侧出标题。
import React from "react";
import {
  ProductShot, ProductStage, Phone, Turntable, Title, SweepBand, ProductCaptions,
  orbitCam, useShotTime, useStage, keys, seg, eo, lerp,
} from "../../kit/product-3d";
import { captionsOf } from "../../slate/captions";

const ACCENT = "#4F8CFF";

export default function D1() {
  const T = useShotTime();
  const { W } = useStage();
  // 相机：绕 (-0.85, 0.75, 0) 慢转，一镜 20°；产品留在画面右侧，左侧给标题
  const cam = orbitCam(T.f, { fps: T.fps, deg0: 18, degPerSec: 20 / T.dur, elevDeg: 14, dist: 6.0, target: [-0.85, 0.75, 0], fov: 30 });
  // 升起：1.2 秒三次缓出，从台面下 1.3 到 0；同时从后仰 14° 立正
  const rise = eo(seg(T.t, 0.15, 1.35));
  const y = lerp(-1.3, 0, rise);
  const tilt = lerp(14, 0, rise);
  // 转台：出场时侧着 -38°，边升边转到 -16°，之后随环绕再慢慢转 8°
  const spin = keys(T.t, [[0.15, -38], [1.5, -16], [6, -8]], (x) => x);
  return (
    <ProductShot variant="dark" accent={ACCENT} camera={cam} glow={0.6}>
      <ProductStage>
        <Turntable deg={spin} tiltDeg={-tilt} position={[0, y, 0]}>
          <Phone />
        </Turntable>
      </ProductStage>
      {/* 柔光带 1.3 秒扫过，揭幕 */}
      <SweepBand from={1.1} dur={1.3} />
      <Title kicker="全新一代" text="Aero 手机" sub="更薄的机身，更长的续航" x={140} y={380} from={1.6} size={96} />
      <ProductCaptions captions={captionsOf("D1")} />
    </ProductShot>
  );
}
