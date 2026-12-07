// 声音：配音和背景音乐都用 @remotion/media 的 <Audio>。背景音乐淡入淡出，并在配音段落下压约 8 dB。
import React from "react";
import { Audio } from "@remotion/media";
import { interpolate, staticFile, useVideoConfig } from "remotion";

export type BgmProps = {
  /** public/ 里的文件名，如 "bgm-calm.mp3"（也可以是 URL） */
  src: string;
  /** 基础音量，默认 0.22 */
  volume?: number;
  /** 配音区间（秒，整片时间轴）：这些时间里压低到 duck 倍（默认 0.4 ≈ −8 dB） */
  voice?: [number, number][];
  duck?: number;
  fadeIn?: number;
  fadeOut?: number;
};
/** 背景音乐：循环播放，开头淡入、结尾淡出，配音时自动下压 */
export const Bgm: React.FC<BgmProps> = ({ src, volume = 0.22, voice = [], duck = 0.4, fadeIn = 1, fadeOut = 1.5 }) => {
  const { fps, durationInFrames } = useVideoConfig();
  const end = durationInFrames / fps;
  const url = /^https?:/.test(src) ? src : staticFile(src);
  return (
    <Audio
      name="背景音乐"
      src={url}
      loop
      volume={(f) => {
        const t = f / fps;
        const env = Math.min(interpolate(t, [0, fadeIn], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }), interpolate(t, [end - fadeOut, end], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
        let d = 0;
        for (const [a, b] of voice) d = Math.max(d, Math.min(interpolate(t, [a - 0.25, a], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }), interpolate(t, [b, b + 0.4], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })));
        return volume * env * (1 - d * (1 - duck));
      }}
    />
  );
};

export type VoiceoverProps = { src: string; volume?: number; name?: string };
/** 配音：放在对应镜头的 <Sequence> 里，和画面一起移动 */
export const Voiceover: React.FC<VoiceoverProps> = ({ src, volume = 1, name = "配音" }) => (
  <Audio name={name} src={/^https?:/.test(src) ? src : staticFile(src)} volume={volume} />
);
