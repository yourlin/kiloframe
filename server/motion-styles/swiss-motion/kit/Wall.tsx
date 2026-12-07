// 作品墙：同一套系统生成的很多件作品，左右排开（和主作品共用机位，拉远时才看得见）。
// 红线划过时按屏幕上从左到右的顺序，一件件压扁消失。
import React from "react";
import { clamp, E8, snap, useT } from "./motion";
import { SW } from "./theme";
import { Cam, toScreen } from "./Camera";

export type WallProps = {
  /** 主作品的宽高（局部像素） */
  w: number;
  h: number;
  /** 两边各几件：-n…-1 和 1…n，0 是主作品（不在这里画） */
  side: number;
  /** 作品之间的空隙（局部像素），默认 80 */
  gap?: number;
  /** 画第 k 件（k ≠ 0），局部坐标 (0,0) 是那件的左上角 */
  render: (k: number) => React.ReactNode;
  /** 只在这段时间里画（秒）——别的镜头里不会漏出来 */
  visible: [number, number];
  /** 墙板（浅灰底）的留边，默认 110 */
  board?: number;
  /** 红线划过的时刻（秒）：0.5 秒里从屏幕左边到右边，每件在线划过后一个八分音符里压扁 */
  cut?: number;
  cam: Cam;
  /** 画面宽（像素），算划线顺序用 */
  W: number;
};

export const Wall: React.FC<WallProps> = ({ w, h, side, gap = 80, render, visible, board = 110, cut, cam, W }) => {
  const t = useT();
  if (t < visible[0] || t > visible[1]) return null;
  const slot = w + gap;
  const ks = Array.from({ length: side * 2 }, (_, i) => (i < side ? i - side : i - side + 1));
  const cutP = cut === undefined ? 0 : clamp((t - cut) / 0.5);
  return (
    <>
      <div
        style={{
          position: "absolute", left: -side * slot - board, top: -board, width: (2 * side) * slot + w + 2 * board, height: h + 2 * board, background: SW.wall,
          transformOrigin: "100% 50%", transform: `scaleX(${1 - cutP})`,
        }}
      />
      {ks.map((k) => {
        const sx = toScreen(cam, w, h, k * slot + w / 2, h / 2).x;
        const tc = (cut ?? 1e9) + 0.5 * clamp(sx / W);
        const kk = 1 - snap(t, tc + E8, E8);
        if (kk <= 0) return null;
        return (
          <div key={k} style={{ position: "absolute", left: k * slot, top: 0, width: w, height: h, overflow: "hidden", background: SW.paper, transformOrigin: "50% 50%", transform: `scaleY(${kk})` }}>
            {render(k)}
          </div>
        );
      })}
    </>
  );
};
