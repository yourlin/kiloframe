// 示范用的四关微游戏（主题：新手的一天：冲咖啡、别洒、连网络、接包裹）。每关只是一个全画布的媒介画面，
// 命令词和引线由 MicroGame 外壳加。时间都按“关内秒数”写，方便被 Freeze 定格进电视、老虎机。
import React from "react";
import {
  MEDIA, useT, useDesign, Stepped, MicroGame, seg, eo, lerp, clamp,
  CrayonPage, CrayonHero, CrayonHatch, CrayonLine,
  InkPage, InkHero, InkHeroMarks, InkStroke, InkBlot, InkSplatter, InkDry,
  Terminal, TermText, AsciiArt, TERM_HERO, CW, CH,
  RisoPrint, RisoPlate, RisoHero, circ, rrect, poly,
} from "../../kit/microgame";

const CR = MEDIA.crayon, INK = MEDIA.ink, CRT = MEDIA.crt;

// ───────── 蜡笔：注水！（成功）─────────
export const CrayonCoffee: React.FC = () => {
  const { t } = useT();
  const { W, H } = useDesign();
  const boil = Math.floor(t * 12) % 3;
  const pour = seg(t, 0.55, 1.5), done = t > 1.55;
  const hx = W * 0.36, hy = H * 0.9, cx = W * 0.6, cy = H * 0.86;
  const sun: [number, number][] = [[0, 0]];
  for (let i = 0; i <= 20; i++) { const a = (i / 20) * Math.PI / 2; sun.push([Math.cos(a) * 170, Math.sin(a) * 170]); }
  return (
    <CrayonPage boil={boil}>
      <path d={poly(sun)} fill={CR.yel} />
      <CrayonHatch d={poly(sun)} box={[0, 0, 170, 170]} col={CR.org} gap={18} w={6} />
      {Array.from({ length: 7 }, (_, i) => { const a = 0.15 + (i / 6) * 1.25; return <CrayonLine key={i} d={`M${Math.cos(a) * 200} ${Math.sin(a) * 200}L${Math.cos(a) * 260} ${Math.sin(a) * 260}`} col={CR.org} w={7} />; })}
      {[[W * 0.42, H * 0.16, 1], [W * 0.8, H * 0.12, 0.8]].map(([x, y, s], i) => (
        <CrayonLine key={i} d={`M${x - 110 * s} ${y}q${40 * s} ${-70 * s} ${110 * s} ${-30 * s}q${70 * s} ${-40 * s} ${110 * s} ${30 * s}q${-30 * s} ${50 * s} ${-110 * s} ${30 * s}q${-70 * s} ${30 * s} ${-110 * s} ${-30 * s}Z`} col={CR.sky} w={6} />
      ))}
      <path d={`M0 ${H * 0.83}L${W} ${H * 0.82}L${W} ${H}L0 ${H}Z`} fill="#b8dca0" />
      <CrayonHatch d={`M0 ${H * 0.83}L${W} ${H * 0.82}L${W} ${H}L0 ${H}Z`} box={[0, H * 0.8, W, H * 0.2]} col={CR.green} gap={20} w={6} angle={-1.1} />
      {/* 杯子：咖啡液面随倒水升高 */}
      <path d={`M${cx - 90} ${cy - 170}L${cx + 90} ${cy - 170}L${cx + 70} ${cy}L${cx - 70} ${cy}Z`} fill={CR.white} />
      <path d={`M${cx - 86} ${cy - 30 - pour * 120}L${cx + 86} ${cy - 30 - pour * 120}L${cx + 70} ${cy}L${cx - 70} ${cy}Z`} fill={CR.brown} />
      <CrayonLine d={`M${cx - 90} ${cy - 170}L${cx - 70} ${cy}L${cx + 70} ${cy}L${cx + 90} ${cy - 170}`} />
      <CrayonLine d={`M${cx + 84} ${cy - 130}q60 10 40 70q-10 30 -46 30`} />
      {/* 水流 */}
      {t > 0.5 && t < 1.6 && <CrayonLine d={`M${hx + 190} ${hy - 260}Q${cx} ${hy - 330} ${cx} ${cy - 40 - pour * 110}`} col={CR.sky} w={14} />}
      <Stepped fps={8}>
        <CrayonHeroPose hx={hx} hy={hy} />
      </Stepped>
      {done && <text x={hx - 40} y={H * 0.45} fontFamily='"Noto Sans CJK SC"' fontWeight={900} fontSize={70} fill={CR.red} transform={`rotate(-8 ${hx} ${H * 0.45})`}>好香！</text>}
    </CrayonPage>
  );
};
const CrayonHeroPose: React.FC<{ hx: number; hy: number }> = ({ hx, hy }) => {
  const { t } = useT();
  const done = t > 1.55;
  const tilt = done ? 0 : lerp(0, -0.6, eo(seg(t, 0.3, 0.6)));
  const ant = Math.sin(t * 26) * Math.exp(-((t % 0.5) * 6)) * 0.4;
  return (
    <g>
      <CrayonHero x={hx} y={hy} s={1.3} arms={done ? "up" : "pump"} face={done ? "yay" : "smile"} ant={ant} />
      {!done && (
        <g transform={`translate(${hx + 110} ${hy - 230}) rotate(${(tilt * 180) / Math.PI})`}>
          <path d={rrect(-60, -50, 120, 100, 30)} fill={CR.violet} />
          <CrayonLine d={rrect(-60, -50, 120, 100, 30)} />
          <CrayonLine d="M60 -20L120 -50" w={12} col={CR.violet} />
          <CrayonLine d="M-60 -20q-50 10 -40 50" />
        </g>
      )}
    </g>
  );
};
export const CoffeeGame: React.FC<{ dur?: number }> = ({ dur = 2.5 }) => (
  <MicroGame cmd="注水！" dur={dur} bpm={120}><CrayonCoffee /></MicroGame>
);

// ───────── 水墨：别洒出来！（失败：1.9 秒泼开）─────────
export const InkCarry: React.FC = () => {
  const { t } = useT();
  const { W, H } = useDesign();
  const spill = seg(t, 1.9, 2.15);
  const wob = Math.sin(t * 9) * 10 * (1 + t);
  const hx = W * 0.66, hy = H * 0.3;
  const eyes = t > 1.9 ? (t > 2.6 ? (Math.floor(t * 3) % 3 === 0 ? 0.1 : 1) : 0.15) : 1;
  return (
    <InkPage seed={4} over={<>
      <InkHeroMarks x={hx} y={hy} s={1} eyes={eyes} />
      {t > 2 && <text x={W * 0.78} y={H * 0.2} fontFamily='"Noto Sans CJK SC"' fontWeight={300} fontSize={64} fill={INK.mid} transform={`rotate(-10 ${W * 0.78} ${H * 0.2})`}>哗——</text>}
    </>}>
      <InkDry dry={0.5}>
        <InkStroke pts={[[W * 0.05, H * 0.9], [W * 0.35, H * 0.88], [W * 0.7, H * 0.9], [W * 0.98, H * 0.87]]} w={24} tone={INK.mid} />
        <InkStroke pts={[[W * 0.08, H * 0.2], [W * 0.14, H * 0.5], [W * 0.12, H * 0.86]]} w={30} tone={INK.wash} opacity={0.6} />
      </InkDry>
      <InkHero x={hx} y={hy} s={1} splat={spill} />
      {/* 托着的一碗水：液面随走动晃 */}
      <g transform={`translate(${W * 0.4} ${H * 0.58}) rotate(${wob * 0.3 + spill * 40})`}>
        <path d={`M-130 0Q-120 110 0 120Q120 110 130 0Z`} fill={INK.ink} />
        <path d={`M-126 0Q0 ${-20 + wob} 126 0Q0 ${20 - wob} -126 0Z`} fill={INK.wash} opacity={0.7} />
      </g>
      {spill > 0 && <InkSplatter x={W * 0.45} y={H * 0.5} r={260} n={30} seed={21} grow={spill} />}
      {spill > 0 && <InkBlot x={W * 0.47} y={H * 0.52} r={170} seed={5} grow={spill} tone={INK.mid} opacity={0.75} />}
    </InkPage>
  );
};
export const CarryGame: React.FC<{ dur?: number }> = ({ dur = 3.0 }) => (
  <MicroGame cmd="别洒出来！" dur={dur} bpm={120} hold={0.75}><InkCarry /></MicroGame>
);

// ───────── 终端：连上网络！（成功）─────────
export const TermConnect: React.FC = () => {
  const { t } = useT();
  const { W, H } = useDesign();
  const cols = Math.floor(W / CW), rows = Math.floor(H / CH);
  const steps = Math.min(10, Math.floor(seg(t, 0.5, 2.1) * 10));
  const ok = t > 2.2;
  const menu = ["开始", "搜索网络", "输入密码", "连接", "取消"];
  const pose = ok ? TERM_HERO.happy : steps > 6 ? TERM_HERO.oh : TERM_HERO.idle;
  const typed = "PING 10.0.0.1 ...".slice(0, Math.floor(seg(t, 0.4, 1.6) * 17));
  return (
    <Terminal glow={1}>
      <TermText text={" 新手训练终端 v0.5 ".padEnd(Math.floor((cols - 6) / 2), " ")} col={3} row={1} inv col2={CRT.amber} />
      <AsciiArt lines={pose} col={3} row={3} size={2.6} color={CRT.hot} />
      {menu.map((m, i) => <TermText key={i} text={(i === 3 && !ok ? "> " : "  ") + m} col={cols - 24} row={6 + i * 2} size={1.3} col2={i === 3 ? CRT.hot : CRT.amber} />)}
      <TermText text={typed} col={cols - 26} row={rows - 10} cursor={!ok} t={t} />
      <TermText text={"[" + "#".repeat(steps) + ".".repeat(10 - steps) + "]"} col={cols - 26} row={rows - 8} col2={CRT.hot} />
      {ok && <TermText text=" 已连接 OK " col={cols - 26} row={rows - 6} inv col2={CRT.hot} />}
      {H > 0 && null}
    </Terminal>
  );
};
export const ConnectGame: React.FC<{ dur?: number }> = ({ dur = 3.0 }) => (
  <MicroGame cmd="连上网络！" dur={dur} bpm={120}><TermConnect /></MicroGame>
);

// ───────── 孔版：接住！（成功，1.6 秒接住时版位踢一下）─────────
export const RisoCatch: React.FC = () => {
  const { t } = useT();
  const { W, H } = useDesign();
  const catchT = 1.6, u = eo(seg(t, 0, catchT));
  const kick = Math.max(0, 1 - Math.abs(t - catchT) / 0.12);
  const hx = W * 0.32, hy = H * 1.08;
  const px = lerp(W * 1.05, hx + 300, u), py = lerp(H * 0.25, H * 0.42, u) - Math.sin(u * Math.PI) * 120;
  const box = rrect(px - 70, py - 60, 140, 120, 10);
  return (
    <RisoPrint kick={kick}>
      <RisoPlate ink="blue">{(dens) => <>
        <rect width={W} height={H} fill={dens(0.12)} />
        {[0.02, 0.39, 0.77].map((x) => <path key={x} d={`M${W * x} 0V${H}`} stroke={dens(0.8)} strokeWidth={8} strokeDasharray="2 18" strokeLinecap="round" />)}
        <path d={circ(hx, H * 0.55, 330)} fill={dens(0.85)} />
      </>}</RisoPlate>
      <RisoPlate ink="yellow">{(dens) => <>{[[0.2, 0.3], [0.45, 0.2], [0.3, 0.7], [0.6, 0.62]].map(([x, y], i) => <path key={i} d={circ(W * x, H * y, 8)} fill={dens(1)} />)}<path d={box} fill={dens(0.9)} /></>}</RisoPlate>
      <RisoPlate ink="pink">{(dens) => <><path d={circ(W * 0.42, H * 0.34, 46)} fill={dens(0.9)} /><path d={rrect(px - 70, py - 10, 140, 26, 4)} fill={dens(1)} /></>}</RisoPlate>
      <RisoHero x={hx} y={hy} s={3.1} arm={t > catchT ? 2.2 : lerp(0.4, 2.0, eo(seg(t, 0.15, 0.7)))} ant={Math.sin(t * 20) * Math.exp(-Math.max(0, t - catchT) * 5) * (t > catchT ? 0.6 : 0.15)} />
      {t > catchT && <text x={W * 0.62} y={H * 0.2} fontFamily='"Noto Sans CJK SC"' fontWeight={900} fontSize={90} fill={MEDIA.riso.pink} style={{ mixBlendMode: "multiply" }}>接到了！</text>}
      {clamp(0) > 1 && null}
    </RisoPrint>
  );
};
export const CatchGame: React.FC<{ dur?: number }> = ({ dur = 2.4 }) => (
  <MicroGame cmd="接住！" dur={dur} bpm={120}><RisoCatch /></MicroGame>
);
