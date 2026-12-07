// 示范 D2（细节镜）：白棚里的笔记本，相机从英雄角度推近到触控板，两个投影标注带引线，底部一排功能芯片。
import React from "react";
import {
  ProductShot, ProductStage, Laptop, LAPTOP_ANCHORS, Callout, FeatureChips, ProductCaptions,
  cameraKeys, lookFrom, useShotTime, type Transform,
} from "../../kit/product-3d";
import { captionsOf } from "../../slate/captions";

const ACCENT = "#2F6BFF";
const XF: Transform = { position: [0, 0, 0], rotation: [0, -0.42, 0] }; // 笔记本转 -24°，屏幕朝右前

export default function D2() {
  const T = useShotTime();
  // 相机：0~0.4 秒停在全景，0.4~2.4 秒推近到键盘面上方（看向触控板和屏幕之间），之后缓慢继续推
  const wide = lookFrom([0, 0.7, -0.3], 8.0, 26, 20, 30);
  const near = lookFrom([0, 0.5, -0.2], 6.2, 32, 28, 28);
  const nearer = lookFrom([0, 0.5, -0.2], 5.8, 34, 28, 28);
  const cam = cameraKeys(T.f, [{ frame: 12, cam: wide }, { frame: 72, cam: near }, { frame: 180, cam: nearer }]);
  return (
    <ProductShot variant="white" accent={ACCENT} camera={cam}>
      <ProductStage shadows>
        <Laptop position={XF.position} rotation={XF.rotation} color="#aeb3bd" />
      </ProductStage>
      <Callout anchor={LAPTOP_ANCHORS.trackpad} xf={XF} label="触感触控板" sub="压感分级，全域可按" dx={-340} dy={150} from={2.3} />
      <Callout anchor={LAPTOP_ANCHORS.screen} xf={XF} label="14.5 英寸 OLED" sub="120 Hz · 1000 尼特" dx={-380} dy={-140} from={3.1} />
      <FeatureChips items={["18 小时续航", "1.19 kg", "雷电 5"]} x={140} y={880} from={4.0} size={28} />
      <ProductCaptions captions={captionsOf("D2")} />
    </ProductShot>
  );
}
