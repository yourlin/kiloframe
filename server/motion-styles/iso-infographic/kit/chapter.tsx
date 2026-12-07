// 章节标题卡：一块小底座从下方升起，上面立着红色等距章号；右侧章名 + 本章问题；底部站点路线图点亮到本章。
// 每章第一镜用（4–6 秒）。第一帧就有地面和底座，不会从空白开始。
import React from "react";
import { z } from "zod";
import { IsoScene } from "./scene";
import { IsoText, Plinth, STRATA, Stratum } from "./world";
import { HaloText, OverlaySvg, RoadMap, ShotTitle } from "./overlay";
import { useSceneTime, EASE, prog } from "./motion";
import { CAPTION_TOP, ColorInput, H, INK, PAL, SAFE, W } from "./theme";

export const chapterCardSchema = z.object({
  /** 章号，两位数字符串，如 "03" */
  no: z.string(),
  /** 章名（≤ 8 字） */
  title: z.string(),
  /** 本章要回答的问题（一句，≤ 18 字；可以给两行） */
  question: z.union([z.string(), z.array(z.string())]),
  /** 全片站点（路线图），不给就不画 */
  stations: z.array(z.string()).optional(),
  /** 问题出现的时间（秒），默认 1.6 */
  questionAt: z.number().optional(),
});
export type ChapterCardProps = z.infer<typeof chapterCardSchema> & {
  /** 章号颜色（默认 subject 红） */
  accent?: ColorInput;
  /** 底座分层 */
  strata?: Stratum[];
  /** 章号上方小字，默认「第 N 章」 */
  kicker?: string;
};

export const ChapterCard: React.FC<ChapterCardProps> = ({ no, title, question, stations, questionAt = 1.6, accent = PAL.red, strata = STRATA.tech, kicker }) => {
  const { t } = useSceneTime();
  const n = parseInt(no, 10);
  // 极慢的推近（6 秒推 2%），画面不死
  const k = 48 * (1 + 0.02 * prog(t, 0, 6, EASE.soft));
  const pop = prog(t, 0.3, 0.6, EASE.back);
  const rise = prog(t, 0.05, 0.85, EASE.out);
  const bz = (rise - 1) * 4;
  const q = Array.isArray(question) ? question : [question];
  return (
    <>
      <IsoScene camera={{ x: 3.4, y: -3.4, z: -2.4, k }} anchor={[W / 2, H / 2]} id="chapter">
        <Plinth x={-4} y={-2.5} w={8} d={5} z={bz} strata={strata} />
        {pop > 0 ? <IsoText text={no} x={-3.2} y={1.6} z={bz + 0.02} plane="xz" size={5.6 * Math.max(0.001, pop)} extrude={0.8} color={accent} latin /> : null}
      </IsoScene>
      <ShotTitle at={0.55} x={W * 0.53} y={H * 0.36} title={title} kicker={kicker ?? `第 ${n} 章`} />
      {q.map((line, i) => (
        <ShotTitleLine key={i} at={questionAt + i * 0.25} y={H * 0.36 + 96 + i * 60} text={line} />
      ))}
      {stations?.length ? <RoadMap at={0.4} stations={stations} current={n} x={W / 2} y={Math.min(H * 0.78, CAPTION_TOP - 108)} w={Math.min(W * 0.8, SAFE.w * 0.86)} /> : null}
    </>
  );
};

/** 问题行：短墨线先出，文字随后淡入 */
const ShotTitleLine: React.FC<{ at: number; y: number; text: string }> = ({ at, y, text }) => {
  const { t } = useSceneTime();
  const q = prog(t, at, 0.6, EASE.out);
  if (q <= 0) return null;
  const x = W * 0.53;
  return (
    <OverlaySvg>
      {y === H * 0.36 + 96 ? <line x1={x} y1={H * 0.36 + 34} x2={x + 86 * q} y2={H * 0.36 + 34} stroke={INK} strokeWidth={2.5} /> : null}
      <g transform={`translate(0 ${(1 - q) * 12})`}>
        <HaloText x={x} y={y} size={42} weight={500} color="#4A3F3A" opacity={q}>{text}</HaloText>
      </g>
    </OverlaySvg>
  );
};
