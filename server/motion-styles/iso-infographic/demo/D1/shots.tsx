// 示范镜头。每个镜头：背景透明（地面在 IsoFrame 里常驻），第一帧就有底座。
import React from "react";
import {
  ChapterCard, IsoScene, Plinth, Plate, Block, Cylinder, Pipe, IsoArrow, Route, Cutaway, Person, Steps, LayerStack, Sphere, Tree,
  IsoLabel, TermCard, TrackRing, PageHeader, StatNumber, IsotypeRow, ProgressBar, STRATA, PAL, ROLE, tri,
  along, useCamera, useSceneTime, prog, EASE, defineIsoPart, V3,
} from "../../kit/iso";

const STATIONS = ["手机", "基站", "机房", "服务器", "返回"];

// ---------------------------------------------------------------------
export const ShotChapter: React.FC = () => (
  <ChapterCard no="01" title="一次搜索的旅程" question="按下回车之后，发生了什么？" stations={STATIONS} />
);

// ---------------------------------------------------------------------
// 一个组合件：机柜（纯函数，不用 hooks）
const Rack = defineIsoPart<{ x: number; y: number; hot?: boolean; at: number }>("Rack", ({ x, y, hot, at }) => (
  <Block x={x} y={y} z={0.2} w={1} d={1.1} h={2.1} color={hot ? ROLE.subject : PAL.graphite} detail="rack" blink detailColor={hot ? "#FFE3B0" : undefined} enter={{ at, mode: "rise" }} keep={hot} />
));
// 通信塔
const Mast = defineIsoPart<{ x: number; y: number }>("Mast", ({ x, y }) => (
  <>
    <Block x={x - 0.15} y={y - 0.15} w={0.3} d={0.3} h={3.6} color={PAL.stone} />
    <Block x={x - 0.6} y={y - 0.6} w={1.2} d={1.2} h={0.3} color={PAL.stone} />
    <Sphere x={x} y={y} z={3.8} r={0.28} color={PAL.mustard} />
  </>
));

const ROUTE: V3[] = [[-7.4, 4.6, 0.05], [-1.2, 4.6, 0.05], [-1.2, 2.3, 0.05]];

export const ShotStation: React.FC = () => {
  const { t } = useSceneTime();
  const cam = useCamera([
    { t: 0, x: 0.4, y: -0.4, z: 0.6, k: 37 },
    { t: 5.6, x: 0.4, y: -0.4, z: 0.6, k: 41 },
  ]);
  // 被追踪的那一次请求：沿路线走到机房门口
  const pk = along(ROUTE, prog(t, 0.7, 1.7, EASE.inOut));
  return (
    <IsoScene camera={cam} id="station">
      <Plinth x={-8} y={-6} w={16} d={12} strata={STRATA.tech} />
      <Plate x={-8.6 + 0.8} y={3.4} w={2.6} d={2.6} at={0.2} />
      <Mast x={-6.5} y={4.7} />
      <Route points={ROUTE} draw={{ at: 0.3, dur: 1.4 }} />
      {t < 2.15 ? <Sphere x={pk[0]} y={pk[1]} z={0.45} r={0.32} color={ROLE.subject} keep /> : null}

      <Cutaway x={-4} y={-4.5} w={8} d={6.5} h={3} color={tri("#DCD3C3")} open={["top", "y"]} at={1.1} sceneId="station">
        {[0, 1, 2, 3].map((i) => [0, 1].map((j) => <Rack key={`${i}-${j}`} x={-3 + i * 1.75} y={-3.6 + j * 2.6} hot={i === 2 && j === 1} at={1.5 + (i + j * 4) * 0.08} />))}
      </Cutaway>

      <Cylinder x={6} y={-3.4} r={1.25} h={3.2} color={PAL.stone} topColor={PAL.blue[0]} enter={{ at: 0.1, mode: "rise" }} />
      <Cylinder x={6.3} y={0.9} r={0.9} h={2.2} color={PAL.stone} topColor={PAL.blue[0]} enter={{ at: 0.25, mode: "rise" }} />
      <Pipe path={[[6, -2.15, 0.5], [6, -1.0, 0.5], [4.02, -1.0, 0.5]]} r={0.2} color={PAL.stone} grow={{ at: 0.6, dur: 0.6 }} flow={{ at: 1.2, speed: 2.2, count: 3, color: ROLE.water, r: 0.16 }} />
      <Pipe path={[[5.4, 0.9, 0.5], [4.02, 0.9, 0.5]]} r={0.2} color={PAL.stone} grow={{ at: 0.8, dur: 0.4 }} flow={{ at: 1.2, speed: 1.6, count: 2, color: ROLE.water, r: 0.16 }} />
      <IsoArrow from={[1.4, 3.3]} to={[6.6, 3.3]} width={0.55} color={PAL.mustard} grow={{ at: 3.4, dur: 0.6 }} />
      <Person x={-2.4} y={3.2} color={PAL.blue} hat="helmet" enter={{ at: 2.0, mode: "pop" }} />
      <Tree x={-6.8} y={-4.6} kind="pine" />
      <Tree x={-5.6} y={-5.2} size={0.8} />
      <Tree x={-7.1} y={-2.9} size={0.9} />
      <Tree x={-4.6} y={5.4} size={0.85} />
      <Tree x={-3.6} y={5.2} kind="pine" size={0.8} />

      <PageHeader no="02" total={5} title="机房" />
      {t < 2.25 ? <TrackRing pos={[pk[0], pk[1], 0.45]} r={44} tag="你的搜索" at={0.7} angle={-2.4} /> : null}
      <IsoLabel pos={[6, -3.4, 3.2]} title="冷却塔" count={{ to: 32, dur: 1.2 }} unit="°C" at={1.6} dir={1} up={150} len={50} />
      <TermCard term="机柜" plain="装服务器的铁架子" x={340} y={260} chip={ROLE.subject} pointTo={{ pos: [0.5, -0.4, 2.3] }} at={2.6} />
      <IsoLabel pos={[5, 3.3, 0.2]} title="返回结果" num="0.2" unit="秒" at={3.8} dir={1} up={-90} len={46} />
    </IsoScene>
  );
};

// ---------------------------------------------------------------------
export const ShotStats: React.FC = () => {
  const { t } = useSceneTime();
  const cam = useCamera([
    { t: 0, x: -0.6, y: 0.6, z: 1.2, k: 44 },
    { t: 5.6, x: -0.6, y: 0.6, z: 1.2, k: 46 },
  ]);
  const desat = prog(t, 3.1, 0.6, EASE.inOut);
  return (
    <IsoScene camera={cam} anchor={[640, 520]} desat={desat} id="stats">
      <Plinth x={-6} y={-4.5} w={11} d={9} strata={STRATA.tech} />
      <LayerStack
        x={-5} y={-3.5} w={3.6} d={3.6}
        layers={[{ h: 0.7, color: ROLE.data, label: "硬件" }, { h: 0.7, color: ROLE.chem, label: "系统" }, { h: 0.7, color: ROLE.light, label: "应用" }]}
        gap={0.3} enter={{ at: 0.2 }} labelsAt={0.9} labelDir={-1} explode={{ at: 1.8, amount: 0.5 }}
      />
      <Steps x={0.4} y={2.6} n={5} run={0.9} width={1.6} spacing={0.18} axis="y" dir={-1} heights={[0.6, 1.1, 1.7, 2.5, 3.5]} color={ROLE.data} colors={[undefined, undefined, undefined, undefined, ROLE.subject]} keepIndex={4} enter={{ at: 0.5 }} />
      <IsoArrow from={[3.2, 1.1]} to={[-2.6, 4.6]} upright={{ plane: "yz", at: 2.6 }} width={0.3} thickness={0.18} color={ROLE.subject} grow={{ at: 1.4, dur: 0.7 }} keep />
      <IsoLabel pos={[1.2, -1.36, 3.5]} title="服务器数量" num="×6" unit="十年" at={1.9} dir={1} up={110} len={50} dot={PAL.red[1]} />

      <StatNumber x={1180} y={300} value={200} unit="毫秒" label="一次搜索耗时" at={0.8} countDur={1.6} size={130} color={PAL.red[2]} emph={3.4} />
      <IsotypeRow x={1180} y={380} count={20} cols={10} gap={46} icon="server" color={ROLE.data} at={0.8} step={0.08} legend="1 个 = 1,000 台服务器" />
      <ProgressBar x={1180} y={640} w={560} cells={10} label="两百毫秒花在哪" at={2.4} dur={1.2} legend
        segments={[{ value: 60, color: ROLE.data, label: "网络 60" }, { value: 110, color: ROLE.subject, label: "计算 110" }, { value: 30, color: ROLE.energy, label: "返回 30" }]} />
      <PageHeader no="03" total={5} title="两百毫秒" />
    </IsoScene>
  );
};
