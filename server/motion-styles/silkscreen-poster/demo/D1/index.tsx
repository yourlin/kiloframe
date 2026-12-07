// D1 · 片头：分色刮印出片名横幅，网版抬起、拉开；下摇到印刷台上的第一张海报，一色一刮印出来，推到信息带
import React from "react";
import {
  SilkStage, PrintTable, RegTape, SheetShadow, ScreenFrame, Squeegee, WetSheen, Banner, Poster,
  BANNER_BANDS, BW, BH, PW, PH, ART, PALETTES, buildScene, wipeFront, seg, EASE, lerp, lerpCam, useShotTime, Cam, PathB, useCapZ,
} from "../../kit/silkscreen-poster";

const BAN: [number, number] = [-900, -220];
const PO: [number, number] = [-500, 420];
const scene = buildScene("lake", 11);
const pal = PALETTES.dawn, bp = PALETTES.banner;
const content = {
  header: "花岗谷国家公园", name: "湖岸环线", num: "01",
  stats: [{ label: "难度", value: "轻松", level: 1 }, { label: "距离", value: "3.2 公里" }, { label: "用时", value: "1 小时" }],
};
// 时间点（秒）：一拍 0.6 s
const SKY = [0, 1.0], LIFT_B = 1.0, TITLE = [1.8, 2.1], FOOT = [2.4, 2.7], TILT = [3.0, 3.6];
const PULLS: Record<string, number> = { sky: 3.6, far: 4.05, mid: 4.5, near: 4.95 }, PD = 0.45;
const LIFT_P = 5.35, BAND = 5.7, NAME = 6.0, ITEMS = [6.4, 6.58, 6.76], PUSH = [5.8, 6.6];

const D1: React.FC = () => {
  const { t } = useShotTime();
  const cap = useCapZ();
  // 相机：跟刮板横移的特写（滚转 −1.7°）→ 网版抬起时快速拉开（ease-out 0.65 s）→ 缓推 → 下摇到海报 → 推到信息带
  const p = seg(t, SKY[0], SKY[1]);
  const sqX = wipeFront([BAN[0], BAN[1], BW, BH], "right", p, 34);
  const k = EASE.out(seg(t, LIFT_B, LIFT_B + 0.65));
  const close: Cam = { x: sqX - 150, y: 0, z: lerp(1.95, 1.8, EASE.ss(seg(t, 0, 1))), rot: -0.03 };
  let cam = lerpCam(close, { x: 0, y: 0, z: cap(0.96, 1800), rot: 0 }, k);
  cam.z *= 1 + 0.03 * EASE.ss(seg(t, 1.8, TILT[0]));
  cam = lerpCam(cam, { x: 0, y: PO[1] + PH / 2 - 10, z: cap(0.66, 1000) }, EASE.inOut(seg(t, TILT[0], TILT[1])));
  cam = lerpCam(cam, { x: 0, y: PO[1] + 1290, z: cap(1.5, 960) }, EASE.inOut(seg(t, PUSH[0], PUSH[1])));

  const liftB = seg(t, LIFT_B, LIFT_B + 0.45), up = EASE.ss(seg(t, LIFT_B, LIFT_B + 0.35));
  const bbox: [number, number, number, number] = [BAN[0] - 90, BAN[1] - 90, BW + 180, BH + 180];
  const emu = new PathB().rect(...bbox).rect(BAN[0] + 14, BAN[1] + 14, BW - 28, 360).d;
  const y0 = BAN[1] - 38, y1 = BAN[1] + BH + 38, tt = (yy: number) => (yy - y0) / (y1 - y0);
  const tp = seg(t, TITLE[0], TITLE[1]);

  const prog = (g: string) => seg(t, PULLS[g] ?? PULLS.near, (PULLS[g] ?? PULLS.near) + PD);
  const liftP = seg(t, LIFT_P, LIFT_P + 0.4);
  return (
    <SilkStage cam={cam}>
      <PrintTable avoid={[[BAN[0], BAN[1], BW, BH], [PO[0], PO[1], PW, PH]]} inks={[bp.sky2, bp.near, pal.sky2, pal.mid, PALETTES.noon.sun]} />
      {/* 横幅 */}
      <RegTape x={BAN[0]} y={BAN[1]} w={BW} h={BH} />
      <SheetShadow x={BAN[0]} y={BAN[1]} w={BW} h={BH} a={0.25} />
      <g transform={`translate(${BAN[0]} ${BAN[1]})`}>
        <Banner title={["三条步道", "走遍花岗谷"]} footer="游客中心可免费领取步道地图" pal={bp} sky={p} titleP={tp} footerP={seg(t, FOOT[0], FOOT[1])} />
      </g>
      <WetSheen box={[BAN[0] + 14, BAN[1] + 14, BW - 28, 360]} front={sqX} amount={p > 0 ? 1 - seg(t, SKY[1], SKY[1] + 0.8) : 0} />
      {liftB < 1 && <ScreenFrame box={bbox} lift={EASE.ss(liftB)} frame={40} mesh="rgba(236,214,128,.03)" emulsion={emu} emulsionAlpha={0.55} meshStep={3.4} meshLine="rgba(70,60,30,.16)" />}
      {t < LIFT_B + 0.35 && (
        <Squeegee a={[sqX + 14 + up * 120, y0]} b={[sqX + 14 + up * 120, y1]} lead={[1, 0]} scale={1.25} seed={3} roll={sqX / 30} opacity={1 - up}
          beads={(["sky2", "sky1", "far"] as const).map((key) => ({ t0: tt(BAN[1] + BANNER_BANDS[key][0] + 16), t1: tt(BAN[1] + BANNER_BANDS[key][1]), color: bp[key] }))} />
      )}
      {tp > 0 && tp < 1 && (() => { const x = wipeFront([BAN[0], BAN[1] + 20, BW, 330], "right", tp, 40) + 12; return <Squeegee a={[x, y0]} b={[x, y1]} lead={[1, 0]} color={bp.near} seed={5} roll={x / 30} scale={1.25} />; })()}
      {/* 第一张海报 */}
      <RegTape x={PO[0]} y={PO[1]} w={PW} h={PH} />
      <SheetShadow x={PO[0]} y={PO[1]} w={PW} h={PH} a={0.22} />
      <g transform={`translate(${PO[0]} ${PO[1]})`}>
        <Poster scene={scene} content={content} pal={pal} seed={5} st={{
          prog, band: seg(t, BAND, BAND + 0.3), trail: seg(t, BAND, BAND + 0.6), name: seg(t, NAME, NAME + 0.3), header: seg(t, NAME, NAME + 0.3),
          items: ITEMS.map((a) => seg(t, a, a + 0.18)),
        }} />
      </g>
      {liftP < 1 && <ScreenFrame box={[PO[0] - 70, PO[1] - 70, PW + 140, PH + 140]} lift={EASE.ss(liftP)} frame={44} />}
      {Object.entries(PULLS).map(([g, a]) => {
        const q = seg(t, a, a + PD);
        if (q <= 0 || q >= 1) return null;
        const y = PO[1] + wipeFront([0, ART[1] - 60, PW, ART[3] + 120], "down", Math.min(1, q * 1.35), 30) - 60 + 14;
        const c = g === "sky" ? pal.sky1 : g === "far" ? pal.far : g === "mid" ? pal.mid : pal.near;
        return <Squeegee key={g} a={[PO[0] - 30, y]} b={[PO[0] + PW + 30, y]} lead={[0, 1]} color={c} seed={a * 10} roll={y / 30} scale={1.3} />;
      })}
    </SilkStage>
  );
};
export default D1;
