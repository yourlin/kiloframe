// 示范 D3：讲解片的用法。跟拍：街景按 0.8 倍卷动、前景路灯按 1.35 倍掠过，邮差留在画面中走路；
// 红色邮筒是"唯一的颜色"（保留色相的一层）；片窗下沿是常驻字幕条（配旁白时用）。
import React from "react";
import {
  ContactShadow,
  Camera,
  Costume,
  Figure,
  FilmScene,
  House,
  InkForm,
  LampPost,
  LOOKS,
  Parallax,
  rectPts,
  Sidewalk,
  SilentCaptions,
  SilentFilm,
  Sky,
  Street,
  Tree,
  sentenceCaptions,
  useShotTime,
  walkPose,
  Hills,
} from "../../kit/silent-film";

const POSTMAN: Costume = { coat: 0.24, trousers: 0.2, hat: "flatcap", hatV: 0.2, shirt: 0.9 };
const GROUND = 930;
const SPEED = 150; // 镜头每秒跟拍的胶片像素

/** 邮筒（灰值版本画进主画面，colour 版本画进保留色相的一层，两者位置一致） */
const Mailbox: React.FC<{ x: number; colour?: boolean }> = ({ x, colour }) => {
  const body = rectPts(x - 34, GROUND - 230, 68, 200);
  const cap: [number, number][] = [[x - 42, GROUND - 230], [x - 30, GROUND - 262], [x + 30, GROUND - 262], [x + 42, GROUND - 230]];
  const base = rectPts(x - 44, GROUND - 34, 88, 34);
  const fill = colour ? "#b8322a" : undefined;
  return (
    <g>
      <InkForm pts={body} v={0.42} color={fill} line={2.6} seed={61} cyl={0} />
      <InkForm pts={cap} v={0.36} color={fill} line={2.6} seed={62} />
      <InkForm pts={base} v={0.3} color={fill ? "#7c2019" : undefined} line={2.4} seed={63} />
      <InkForm pts={rectPts(x - 20, GROUND - 190, 40, 8)} v={0.08} line={1.4} seed={64} color={colour ? "#2a0e0b" : undefined} />
    </g>
  );
};

const D3: React.FC = () => {
  const T = useShotTime({ sample: 16 });
  const t = T.t;
  const pan = t * SPEED;
  const ph = t * 1.6; // 步频
  const mailX = 1500;
  return (
    <>
      <SilentFilm
        look={{ ...LOOKS.narrate, seed: 11 }}
        spill={0.55}
        colour={
          <Camera y={650}>
            <Parallax pan={pan} speed={0.8}>
              <Mailbox x={mailX} colour />
            </Parallax>
          </Camera>
        }
      >
        <FilmScene>
          {/* 开了字幕条：整幅画面上移 110，地面线留在字幕条上方 */}
          <Camera y={650}>
          <Sky horizon={720} clouds={3} seed={8} />
          <Parallax pan={pan} speed={0.35}>
            <Hills y={640} v={0.74} amp={70} x0={-200} x1={2400} />
          </Parallax>
          <Parallax pan={pan} speed={0.8}>
            <House x={-120} ground={880} w={520} h={520} v={0.8} seed={21} />
            <House x={460} ground={880} w={600} h={600} v={0.62} shop="POST OFFICE" seed={22} windows={2} />
            <Tree x={1200} yb={880} h={430} seed={23} />
            <House x={1700} ground={880} w={560} h={540} v={0.84} seed={24} roof="flat" />
            <Mailbox x={mailX} />
          </Parallax>
          <Sidewalk y={870} h={50} />
          <Street y0={930} y1={1300} v={0.56} />
          <ContactShadow x={560} y={GROUND + 4} rx={80} ry={9} />
          <Figure x={560} ground={GROUND} u={58} side={1} pose={walkPose(ph)} costume={POSTMAN} seed={5} />
          <Parallax pan={pan} speed={1.35}>
            <LampPost x={900} yb={1060} h={760} arm={1} seed={31} />
            <LampPost x={1900} yb={1060} h={760} arm={1} seed={32} />
          </Parallax>
          </Camera>
        </FilmScene>
      </SilentFilm>
      <SilentCaptions
        captions={sentenceCaptions([
          { text: "一封信，每天要走过整座城。", from: 0.3, to: 2.8 },
          { text: "第一站，是街角的红色邮筒。", from: 3.0, to: 5.8 },
        ])}
      />
    </>
  );
};
export default D3;
