// D3 · 招牌镜头：沿山脊一镜爬升（松版视差），半路整张换色重印（午后 → 黄昏），到顶一下套准，下摇到数据；最后对数拉远到游客中心的墙
import React from "react";
import {
  SilkStage, WallBoard, Hung, Poster, Banner, Squeegee, PALETTES, BW, BH, PW, PH, buildScene, wallLayout, looseLayers, climbEase, swapBlade,
  seg, EASE, lerp, clamp, logCam, useShotTime, Cam, PrintState, useCapZ, WallGlint,
} from "../../kit/silkscreen-poster";
import { useVideoConfig } from "remotion";

const POSTERS = [
  { scene: buildScene("lake", 11), pal: PALETTES.dawn, seed: 5, content: { header: "花岗谷国家公园", name: "湖岸环线", num: "01", stats: [{ label: "难度", value: "轻松", level: 1 }, { label: "距离", value: "3.2 公里" }, { label: "用时", value: "1 小时" }] } },
  { scene: buildScene("waterfall", 28), pal: PALETTES.noon, seed: 18, content: { header: "花岗谷国家公园", name: "飞瀑步道", num: "02", stats: [{ label: "难度", value: "中等", level: 2 }, { label: "距离", value: "7 公里" }, { label: "用时", value: "3 小时" }] } },
  { scene: buildScene("ridge", 45), pal: PALETTES.dusk, seed: 31, content: { header: "花岗谷国家公园", name: "山脊之巅", num: "03", stats: [{ label: "难度", value: "困难", level: 3 }, { label: "距离", value: "14 公里" }, { label: "用时", value: "7 小时" }, { label: "爬升", value: "↑1100 米", accent: true }] } },
];
const CLIMB: [number, number] = [0, 2.4], SWAP = 1.1, CLACK = 2.7, DOWN = [2.75, 3.35];
const BAND = 3.0, NAME = 3.25, ITEMS = [3.5, 3.68, 3.86, 4.04], PULL = [4.7, 5.7];
const ANG = -0.21;

const D3: React.FC = () => {
  const { t } = useShotTime();
  const { width, height } = useVideoConfig();
  const cap = useCapZ();
  const u0 = Math.min(width, height) / 1080, WW = width / u0, WH = height / u0;
  const Lw = wallLayout(3, WW, WH), [wx, wy] = Lw.posters[2];
  // 相机（海报单位）：谷底 → 山顶 → 下摇到信息带
  const u = seg(t, CLIMB[0], CLIMB[1]), ue = climbEase(u);
  const start = [520, 800, cap(2.3, 600)], top = [500, 400, cap(2.06, 660)], band = [500, 1300, cap(1.72, 960)];
  let cx = lerp(start[0], top[0], ue), cy = lerp(start[1], top[1], ue), z = lerp(start[2], top[2], ue);
  const dn = EASE.inOut(seg(t, DOWN[0], DOWN[1]));
  cx = lerp(cx, band[0], dn); cy = lerp(cy, band[1], dn); z = lerp(z, band[2], dn);
  z *= 1 + 0.025 * EASE.ss(seg(t, ITEMS[0], PULL[0]));
  const near: Cam = { x: wx + cx * Lw.s, y: wy + cy * Lw.s, z: z / Lw.s };
  const cam = logCam(near, { x: WW / 2, y: WH / 2, z: 1 }, EASE.inOut(seg(t, PULL[0], PULL[1])));

  const L = looseLayers({ t, climb: CLIMB, clack: CLACK, camY: cy, topY: top[1] });
  const sp = seg(t, SWAP, SWAP + 0.35);
  const base = sp >= 1 ? PALETTES.dusk : PALETTES.golden;
  const st: PrintState = {
    off: L.off, sep: L.sep, reg: L.reg, trail: clamp(u * 1.08),
    swap: sp > 0 && sp < 1 ? { pal: PALETTES.dusk, p: sp, angle: ANG } : undefined,
    band: seg(t, BAND, BAND + 0.3), name: seg(t, NAME, NAME + 0.3), items: ITEMS.map((a) => seg(t, a, a + 0.18)),
  };
  let blade: React.ReactNode = null;
  if (sp > 0 && sp < 1) {
    const [a0, a1] = swapBlade(sp, ANG), dx = a1[0] - a0[0], dy = a1[1] - a0[1], l = Math.hypot(dx, dy), nrm: [number, number] = [dy / l, -dx / l];
    blade = <Squeegee a={[a0[0] - nrm[0] * 26, a0[1] - nrm[1] * 26]} b={[a1[0] - nrm[0] * 26, a1[1] - nrm[1] * 26]} lead={nrm} color={PALETTES.dusk.sky2} scale={1.1} seed={11} handle={0.3} roll={t * 40} />;
  }
  return (
    <SilkStage cam={cam}>
      <WallBoard W={WW} H={WH}>
        <Hung x={Lw.banner[0]} y={Lw.banner[1]} s={Lw.bs} w={BW} h={BH} pins={false}>
          <Banner title={["三条步道", "走遍花岗谷"]} footer="游客中心可免费领取步道地图" pal={PALETTES.banner} />
        </Hung>
        {POSTERS.map((P, i) => (
          <Hung key={i} x={Lw.posters[i][0]} y={Lw.posters[i][1]} s={Lw.s} w={PW} h={PH}>
            <Poster scene={P.scene} content={P.content} pal={i === 2 ? base : P.pal} seed={P.seed} st={i === 2 ? st : {}} />
            {i === 2 && blade}
          </Hung>
        ))}
        <WallGlint t={t} t0={PULL[1] - 0.2} t1={PULL[1] + 1.2} W={WW} H={WH}
          rects={[[Lw.banner[0], Lw.banner[1], Lw.bw, Lw.bh], ...Lw.posters.map(([x, y]): [number, number, number, number] => [x, y, Lw.pw, Lw.ph])]} />
      </WallBoard>
    </SilkStage>
  );
};
export default D3;
