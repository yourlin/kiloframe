// 示范 D1：开场。放映机灯亮（暗银幕闪两下），幕布拉开，片名字卡（叙述档装饰边）。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { curtainAt, Intertitle, LOOKS, SilentFilm, ss } from "../../kit/silent-film";

const D1: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  // 灯亮：前 0.9 秒银幕暗，两下闪光后曝光升到 1
  const flash = (t > 0.25 && t < 0.33) || (t > 0.5 && t < 0.56) ? 0.6 : 0;
  const exposure = Math.min(1, 0.25 + 0.75 * ss((t - 0.6) / 0.6) + flash);
  const look = { ...LOOKS.title, exposure, seed: 5 };
  return (
    <SilentFilm look={look} curtain={curtainAt(t, 0.3, null)} spill={0.3}>
      <Intertitle
        level={1}
        gap={1.35}
        lines={[
          { text: "The Runaway Loaf", size: 112, weight: 900 },
          { text: "a photoplay in one reel", size: 40, spacing: 2, color: "#cfc7b6" },
        ]}
      />
    </SilentFilm>
  );
};
export default D1;
