// 示范 D2：固定全景。光圈打开在举起的圆面包上；面包师（褶帽、深色背心、白围裙）骄傲地举高，
// 放到桌上，面包摇晃、滚落、弹一下，他两帧硬切地愣住。动作按每秒 16 帧手摇采样。
import React from "react";
import {
  Ball,
  ContactShadow,
  Costume,
  Figure,
  FilmScene,
  figureJoints,
  House,
  irisOpen,
  LampPost,
  LOOKS,
  numAt,
  POSES,
  poseAt,
  Sidewalk,
  SilentFilm,
  Sky,
  Street,
  Table,
  useShotTime,
} from "../../kit/silent-film";

const BAKER: Costume = { shirt: 0.92, vest: 0.18, apron: 0.94, trousers: 0.3, hat: "cap", hatV: 0.93, rolled: true, moustache: true };
const GROUND = 1010;
const R = 44;
const FIG_X = 400;
const U = 100;

const D2: React.FC = () => {
  const T = useShotTime({ sample: 16 });
  const t = T.t;
  const pose = poseAt(
    [
      [0, POSES.crouch],
      [0.9, POSES.lift],
      [2.4, POSES.lift],
      [3.3, POSES.place],
      [3.5, POSES.place],
      [4.1, POSES.stand],
      [5.2, POSES.stand],
      [5.2, { ...POSES.take, lift: 0.12 }],
      [5.45, POSES.take],
    ],
    t,
  );
  const fig = { x: FIG_X, ground: GROUND, u: U, side: 1 as const, pose };
  const J = figureJoints(fig);
  const held = t < 3.4;
  const loafAt = (j: typeof J): [number, number] => [(j.hand[0][0] + j.hand[1][0]) / 2 + R * 0.2, (j.hand[0][1] + j.hand[1][1]) / 2 - R * 0.7];
  const [hx, hy] = loafAt(J);
  // 放手那一刻面包在手里的位置：桌子就摆在它正下方
  const [rx, ry] = loafAt(figureJoints({ ...fig, pose: POSES.place }));
  const tableTop = Math.round(ry + R);
  const TABLE_X = rx - 90;
  const wob = t > 3.8 && t < 4.4 ? Math.sin((t - 3.8) * 30) * 5 * (1 - (t - 3.8) / 0.6) : 0;
  const bx = numAt([[3.4, rx], [4.4, rx], [4.75, TABLE_X + 300], [5.05, TABLE_X + 380], [5.6, TABLE_X + 440]], t);
  const by = numAt([[4.4, tableTop - R], [4.55, tableTop - R], [4.95, GROUND - R], [5.1, GROUND - R - 60], [5.25, GROUND - R]], t);
  const rot = (bx - rx) / R;
  const iris = t < 1.6 ? irisOpen(t, 0.15, 1.3, hx, hy) : undefined;
  return (
    <SilentFilm look={{ ...LOOKS.narrate, seed: 7 }} iris={iris} spill={0.55}>
      <FilmScene>
        <Sky horizon={700} clouds={1} seed={3} />
        <House x={-80} ground={960} w={560} h={820} v={0.86} windows={1} seed={5} />
        <House x={520} ground={960} w={1000} h={900} shop="BAKERY" awning windows={2} seed={2} />
        <Sidewalk y={940} h={40} />
        <Street y0={990} y1={1080} v={0.58} />
        <Table x={TABLE_X} y={tableTop} w={220} h={GROUND - tableTop} v={0.5} />
        <ContactShadow x={FIG_X} y={GROUND + 4} rx={120} ry={12} />
        {!held ? <ContactShadow x={bx} y={by > GROUND - R - 2 ? GROUND + 2 : tableTop + 2} rx={R * 0.9} ry={7} a={0.22} /> : null}
        {!held ? <Ball x={bx + wob} y={by} r={R} v={0.56} rot={rot} seed={9} /> : null}
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        <Figure {...fig} costume={BAKER} seed={3} hold={held ? () => <Ball x={hx} y={hy} r={R} v={0.56} seed={9} /> : undefined} />
        <LampPost x={1340} yb={1080} h={900} arm={-1} seed={12} />
      </FilmScene>
    </SilentFilm>
  );
};
export default D2;
