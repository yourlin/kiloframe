import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';

const BARS = [180, 300, 240, 420, 360];
const out3 = Easing.out(Easing.cubic);

// Same picture as hf-scene/scenes/01: every value is a function of the current frame (deterministic).
export const Scene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const fade = (start: number, dur = 0.6) =>
    interpolate(t, [start, start + dur], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: out3 });
  const count = Math.round(
    3200 * interpolate(t, [1.4, 3.2], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) }),
  );
  const camera = interpolate(t, [0, 5], [1, 1.06], { easing: Easing.inOut(Easing.quad) });
  return (
    <AbsoluteFill style={{ background: '#0f1115', color: '#f3efe6', fontFamily: "'PingFang SC', 'Noto Sans CJK SC', sans-serif" }}>
      <AbsoluteFill style={{ transform: `scale(${camera})`, transformOrigin: '50% 60%' }}>
        <div
          style={{
            position: 'absolute',
            left: 160,
            top: 150,
            fontSize: 96,
            fontWeight: 700,
            opacity: fade(0.2),
            transform: `translateY(${40 * (1 - fade(0.2))}px)`,
          }}
        >
          代码生成动画
        </div>
        {/* nosemgrep: jsx-not-internationalized -- on-screen text of a video frame (the scene's content), not UI copy */}
        <div
          style={{
            position: 'absolute',
            left: 164,
            top: 280,
            fontSize: 40,
            color: '#c9a35b',
            opacity: fade(0.5),
            transform: `translateY(${24 * (1 - fade(0.5))}px)`,
          }}
        >
          Remotion · 本地渲染原型
        </div>
        <div style={{ position: 'absolute', left: 160, bottom: 170, display: 'flex', gap: 48, alignItems: 'flex-end', height: 460 }}>
          {BARS.map((h, i) => (
            <div
              key={i}
              style={{
                width: 140,
                height: h,
                background: '#c0392b',
                borderRadius: '10px 10px 0 0',
                transformOrigin: 'bottom',
                transform: `scaleY(${fade(1.0 + i * 0.12, 0.7)})`,
              }}
            />
          ))}
        </div>
        <div style={{ position: 'absolute', right: 180, top: 420, fontSize: 180, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
          {count.toLocaleString('en-US')}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
