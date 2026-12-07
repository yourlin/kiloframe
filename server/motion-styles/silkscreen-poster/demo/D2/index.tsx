// D2 · 读信息带，穿过近景树影换到第二张海报；第二张按八分音符快印（每刮 0.3 s），拉到信息带逐项印出数据
import React from "react";
import {
  SilkStage, PrintTable, RegTape, SheetShadow, Poster, TreeWipe, PALETTES, PW, PH, buildScene, seg, EASE, lerpCam, useShotTime, Cam, useCapZ,
} from "../../kit/silkscreen-poster";

const PO: [number, number] = [-500, 420];
const lake = { scene: buildScene("lake", 11), pal: PALETTES.dawn, content: { header: "花岗谷国家公园", name: "湖岸环线", num: "01", stats: [{ label: "难度", value: "轻松", level: 1 }, { label: "距离", value: "3.2 公里" }, { label: "用时", value: "1 小时" }] } };
const fall = { scene: buildScene("waterfall", 28), pal: PALETTES.noon, content: { header: "花岗谷国家公园", name: "飞瀑步道", num: "02", stats: [{ label: "难度", value: "中等", level: 2 }, { label: "距离", value: "7 公里" }, { label: "用时", value: "3 小时" }] } };
const SWITCH = 1.8; // 树影盖满画面的那一帧换张
const PULLS: Record<string, number> = { sky: 1.8, far: 2.1, mid: 2.4, near: 2.7 }, PD = 0.3;
const BAND = 3.0, NAME = 3.2, ITEMS = [3.5, 3.68, 3.86], BACK = [3.0, 3.8];

const D2: React.FC = () => {
  const { t } = useShotTime();
  const cap = useCapZ();
  const second = t >= SWITCH;
  let cam: Cam;
  if (!second) cam = { x: 0, y: PO[1] + 1290, z: cap(1.5, 960) * (1 + 0.02 * EASE.ss(seg(t, 0, SWITCH))) };
  else {
    const s = seg(t, SWITCH - 0.3, BACK[0]);
    cam = lerpCam({ x: 0, y: PO[1] + 400 + 40 * s, z: cap(1.25 + 0.04 * s, 1000) }, { x: 0, y: PO[1] + 1300, z: cap(1.5, 960) }, EASE.inOut(seg(t, BACK[0], BACK[1])));
  }
  const P = second ? fall : lake;
  const st = second ? {
    prog: (g: string) => seg(t, PULLS[g] ?? PULLS.near, (PULLS[g] ?? PULLS.near) + PD),
    band: seg(t, BAND, BAND + 0.25), name: seg(t, NAME, NAME + 0.3), header: seg(t, PULLS.far, NAME + 0.3), trail: seg(t, BAND, BAND + 0.5),
    items: ITEMS.map((a) => seg(t, a, a + 0.18)),
  } : {};
  return (
    <SilkStage cam={cam} overlay={<TreeWipe t={t} t0={SWITCH} color={lake.pal.near} />}>
      <PrintTable avoid={[[-900, -220, 1800, 440], [PO[0], PO[1], PW, PH]]} inks={["#E4683F", "#1C2A33", "#EE9A73", "#3E7079", "#F2C14A"]} />
      <RegTape x={PO[0]} y={PO[1]} w={PW} h={PH} />
      <SheetShadow x={PO[0]} y={PO[1]} w={PW} h={PH} a={0.22} />
      <g transform={`translate(${PO[0]} ${PO[1]})`}>
        <Poster scene={P.scene} content={P.content} pal={P.pal} seed={second ? 18 : 5} st={st} />
      </g>
    </SilkStage>
  );
};
export default D2;
