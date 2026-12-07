// 示范 D3（分解镜）：手机沿 z 轴爆炸分解，屏幕向前、摄像模组向后，标注跟着零件走；最后合回去。
import React from "react";
import {
  ProductShot, ProductStage, Phone, PHONE_ANCHORS, exploded, Callout, Title, ProductCaptions,
  cameraKeys, lookFrom, keys, useShotTime, type Transform,
} from "../../kit/product-3d";
import { captionsOf } from "../../slate/captions";

const ACCENT = "#4F8CFF";
const XF: Transform = { position: [0.3, 0, 0], rotation: [0, -0.7, 0] }; // 手机侧转 -40°，让前后分层看得见

export default function D3() {
  const T = useShotTime();
  // 分解：0.6~2.0 秒拉开，停 2 秒，4.2~5.6 秒合回
  const ex = keys(T.t, [[0.6, 0], [2.0, 1], [4.2, 1], [5.6, 0]]);
  // 相机：从稍远的 3/4 侧面慢慢绕到更侧一点，让 z 向的分层全程可见
  const a = lookFrom([0.3, 0.78, 0], 5.6, 50, 16, 30), b = lookFrom([0.3, 0.78, 0], 5.2, 36, 14, 30);
  const cam = cameraKeys(T.f, [{ frame: 0, cam: a }, { frame: 180, cam: b }], (x) => x);
  return (
    <ProductShot variant="dark" accent={ACCENT} camera={cam} glow={0.4}>
      <ProductStage>
        <Phone position={XF.position} rotation={XF.rotation} explode={ex} />
      </ProductStage>
      <Title kicker="内部结构" text="分解视图" x={120} y={120} from={0.3} size={64} />
      <Callout anchor={exploded(PHONE_ANCHORS.screen, ex, 2, 1)} xf={XF} label="柔性 OLED 屏" sub="2.3 mm 边框" dx={-320} dy={-120} from={2.0} to={4.3} />
      <Callout anchor={exploded(PHONE_ANCHORS.camera, ex, 2, -1)} xf={XF} label="三摄模组" sub="1 英寸主摄" dx={260} dy={-160} from={2.5} to={4.3} />
      <ProductCaptions captions={captionsOf("D3")} />
    </ProductShot>
  );
}
