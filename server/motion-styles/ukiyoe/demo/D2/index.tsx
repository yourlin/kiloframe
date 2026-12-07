// 示范 D2：二 雨中的桥 → 手卷平移（0.9 秒）→ 三 茶屋的圆窗，极慢推近圆窗，题签落下、盖章
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { PrintShot, Mount, Sheet, Cartouche, sheetX, sheetCam, camTrack, slowPush, clamp, useSheet } from "../../kit/ukiyoe";
import { BridgeView, WindowView } from "./views";

export default function D2() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { W, H } = useSheet();
  const t = frame / fps;
  const PAN: [number, number] = [3.2, 4.1];
  const base = sheetCam(1, W, H);
  const cam = t < PAN[1] ? camTrack(t, [[PAN[0], sheetCam(0, W, H)], [PAN[1], base]]) : slowPush(t, PAN[1], 7.0, base);
  return (
    <PrintShot camera={cam}>
      <Mount x0={sheetX(1, W)} x1={W} roller={false} />
      <Sheet x={sheetX(0, W)}>
        <BridgeView t={t} W={W} walk={[0, 3.6]} />
      </Sheet>
      <Sheet x={sheetX(1, W)} flip top={
        <Cartouche cx={1230} y0={150} title="三 茶屋窗" series="五景" p={clamp((t - 5.3) / 0.35)} seal={{ chars: "旅", p: clamp((t - 5.75) / 0.3), dx: -82, dy: -40 }} />
      }>
        <WindowView t={t} W={W} />
      </Sheet>
    </PrintShot>
  );
}
