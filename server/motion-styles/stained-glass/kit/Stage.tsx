// GlassStage：整面画面（石墙、窗、地面、光束、合成器的辉光和暗角）画在一张 WebGL 画布上，每帧按 state 重画。
// 一镜只放一个 GlassStage；字幕 Banderole 和其他 DOM 叠在它上面。
import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { makeComp, Comp } from './comp';
import { renderScene, SceneState, Layers, LayerCanvases } from './scene';
import { makeWindow, WindowLayout } from './window';

export type GlassStageProps = {
  /** 这一帧的全部状态（每帧算一次，见 SKILL.md 第 2 节） */
  state: SceneState;
  /** 窗户布局，默认 makeWindow(4, true)：四扇尖顶窗 + 玫瑰窗 */
  win?: WindowLayout;
};

export const GlassStage: React.FC<GlassStageProps> = ({ state, win }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const ref = useRef<HTMLCanvasElement>(null);
  const comp = useRef<Comp | null>(null);
  const W = win || makeWindow(4, true);
  const layers = useMemo(() => {
    const mk = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    const L: LayerCanvases = { G: mk(width, height), S: mk(width, height), R: mk(width, height), O: mk(width, height), P: mk(1024, 768) };
    const Lc = {} as Layers;
    (Object.keys(L) as (keyof LayerCanvases)[]).forEach((k) => { Lc[k] = L[k].getContext('2d') as CanvasRenderingContext2D; });
    return { L, Lc };
  }, [width, height]);
  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    if (!comp.current) comp.current = makeComp(cv);
    renderScene(layers.Lc, layers.L, comp.current, W, state);
  });
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <canvas ref={ref} width={width} height={height} data-frame={frame} style={{ position: 'absolute', left: 0, top: 0, width, height }} />
    </AbsoluteFill>
  );
};
