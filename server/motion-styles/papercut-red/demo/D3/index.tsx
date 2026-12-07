// 示范 D3（讲解类）：俯拍桌面，一张红纸三折、沿刀路一剪，三次展开成八瓣团花——一刀剪出八份。
import React from "react";
import { PaperShot, FoldCutUnfold, WarmFlash, FoldTimeline, usePaperTime } from "../../kit/papercut-red";

const TL: FoldTimeline = { folds: [0.4, 1.1, 1.8], cut: [2.4, 4.9], unfolds: [5.4, 5.65, 5.9], bloom: 6.3 };

export default function D3() {
  const { t } = usePaperTime();
  return (
    <PaperShot ground="rice" vignette={1}>
      <FoldCutUnfold t={t} timeline={TL} />
      <WarmFlash t={t} at={TL.bloom} />
    </PaperShot>
  );
}
