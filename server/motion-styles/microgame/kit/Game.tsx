// 一关微游戏的标准外壳：媒介画面（children）+ 命令词（第一拍砸入）+ 引线计时（每拍一个结）。
import React from "react";
import { Layer } from "./Shot";
import { CommandWord, Fuse } from "./Hud";
import { useT } from "./motion";

export type MicroGameProps = {
  /** 口令词（就是字幕）：一个动词 + 感叹号 */
  cmd: string;
  /** 这一关的拍数（引线结数），默认按镜头时长和 bpm 算 */
  beats?: number; bpm?: number;
  /** 口令停留秒数：第一轮 0.75，加速后 0.64 */
  hold?: number;
  /** 引线进度覆盖（即时回放时冻结用）；hideFuse = 特写、静默时藏起引线 */
  fuseP?: number; hideFuse?: boolean; boss?: boolean;
  /** 口令词出现的时间（秒），默认 0 = 第一帧就在砸 */
  at?: number;
  /** 这一关的时长（秒），默认 = 镜头时长。放在 <Sequence> 里时要传（Sequence 不改变 useVideoConfig 的时长） */
  dur?: number;
  children?: React.ReactNode;
};
export const MicroGame: React.FC<MicroGameProps> = ({ cmd, beats, bpm = 120, hold = 0.75, fuseP, hideFuse, boss, at = 0, dur, children }) => {
  const T = useT();
  const D = dur ?? T.dur;
  const nb = beats ?? Math.max(1, Math.round((D * bpm) / 60));
  return (
    <>
      {children}
      {!hideFuse && <Layer><Fuse p={fuseP ?? T.t / D} beats={nb} t={T.t} boss={boss} /></Layer>}
      <CommandWord text={cmd} lt={T.t - at} hold={hold} />
    </>
  );
};
