// 声音：配音和背景音乐都用 @remotion/media 的 <Audio>。配乐压在旁白下面（约 0.36 倍），首尾淡入淡出。
import React from "react";
import { Audio } from "@remotion/media";
import { interpolate, staticFile, useVideoConfig } from "remotion";

export type BgmProps = {
  /** public/ 里的文件名，比如 "bgm-calm.mp3"（目录见 public/bgm-catalog.json） */
  file: string;
  /** 音量（默认 0.13；有旁白时就是"压在旁白下面"的音量） */
  volume?: number;
  /** 整片帧数（淡出用；默认取合成的 durationInFrames） */
  totalFrames?: number;
};

/** 背景音乐：放在合成最外层（不放进镜头），循环，1 秒淡入、2 秒淡出 */
export const Bgm: React.FC<BgmProps> = ({ file, volume = 0.13, totalFrames }) => {
  const { fps, durationInFrames } = useVideoConfig();
  const total = totalFrames ?? durationInFrames;
  return (
    <Audio
      src={staticFile(file)}
      loop
      volume={(f) =>
        volume *
        interpolate(f, [0, fps, total - 2 * fps, total - 1], [0, 1, 1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      }
    />
  );
};

/** 一镜的配音：放在这一镜的 <Series.Sequence> 里，和画面、字幕同一个时间起点 */
export const Voice: React.FC<{ file: string; volume?: number }> = ({ file, volume = 1 }) => (
  <Audio src={staticFile(file)} volume={volume} />
);
