// HD-2D 舞台：一个 <ThreeCanvas>，里面是你用 build() 搭好的 three.js 布景；每帧按 useCurrentFrame() 调 update()，再走后期链画到画布上。
// 不用 R3F 的 JSX 场景树、不用 useFrame：布景是命令式 three.js（和原版引擎同一种写法），画面只由帧号决定。
import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { makePost, POST_DEFAULTS, PostParams } from "./post";

export type FrameCtx = {
  /** 镜头内秒数（= frame / fps） */
  t: number;
  frame: number;
  fps: number;
  /** 镜头总时长（秒） */
  dur: number;
  width: number;
  height: number;
  aspect: number;
  /** 竖屏（宽 < 高） */
  portrait: boolean;
  /** 共享相机（fov 默认 32，near .3，far 2000）：每帧自己设 position / fov / lookAt */
  cam: THREE.PerspectiveCamera;
  /** 这一帧的后期参数（已重置成默认值，按需改） */
  post: PostParams;
};
export type World = {
  scene: THREE.Scene;
  /** 每帧调用：只按 ctx.t 设置相机、灯光、人物、粒子和后期，不要累加跨帧状态 */
  update: (ctx: FrameCtx) => void;
  dispose?: () => void;
};

export type HD2DStageProps = {
  /** 搭布景（只在挂载时调用一次）：写成模块级函数，返回 { scene, update } */
  build: () => World;
  /** 移轴：false（默认，只有物理景深，和原版定妆照一致）/ true（加移轴清晰带，大全景的"桌上模型"感） */
  tilt?: boolean;
  /** 内部超采样倍数，默认 1.5（越高越细、越慢） */
  ssaa?: number;
  /** 时间偏移（秒）：ctx.t = frame / fps + offset，同一个布景拆成几个镜头时用 */
  offset?: number;
};

const Driver: React.FC<Required<Omit<HD2DStageProps, "offset">> & { offset: number }> = ({ build, tilt, ssaa, offset }) => {
  const gl = useThree((s) => s.gl);
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const env = useMemo(() => {
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    gl.setPixelRatio(1);
    const size = gl.getDrawingBufferSize(new THREE.Vector2());
    const post = makePost(gl, size.x || width, size.y || height, { ssaa });
    const world = build();
    const cam = new THREE.PerspectiveCamera(32, width / height, 0.3, 2000);
    return { post, world, cam };
  }, [gl, build, ssaa, width, height]);
  useEffect(
    () => () => {
      env.post.dispose();
      env.world.dispose?.();
    },
    [env],
  );
  // 在 R3F 自己的（空）帧渲染之后再画：同一次提交里，这个 effect 排在 ThreeCanvas 的帧渲染之后；
  // 画完把 autoClear 关掉，R3F 的空场景渲染就不会清掉画布（preserveDrawingBuffer）
  useEffect(() => {
    const p = POST_DEFAULTS();
    const ctx: FrameCtx = {
      t: frame / fps + offset, frame, fps, dur: durationInFrames / fps, width, height, aspect: width / height, portrait: width < height,
      cam: env.cam, post: p,
    };
    env.cam.aspect = width / height;
    env.world.update(ctx);
    env.cam.updateProjectionMatrix();
    env.cam.updateMatrixWorld(true);
    if (tilt) {
      p.maxCoc = Math.max(p.maxCoc, 24);
      p.vig.sat *= 1.16;
      p.vig.contrast = Math.max(p.vig.contrast, 0.28);
      if (p.tiltTarget) {
        env.world.scene.updateMatrixWorld(true);
        const v = p.tiltTarget.clone().project(env.cam);
        p.tiltC = Math.min(0.8, Math.max(0.2, v.y * 0.5 + 0.5));
      }
    } else p.tiltAmt = 0;
    env.post.render(env.world.scene, env.cam, p);
    gl.autoClear = false;
  });
  return null;
};

/** HD-2D 舞台：铺满画面的 3D 布景 + 后期。镜头里放在 <HD2DShot> 里，UI（章节卡、对话框、字幕）叠在它上面 */
export const HD2DStage: React.FC<HD2DStageProps> = ({ build, tilt = false, ssaa = 1.5, offset = 0 }) => {
  const { width, height } = useVideoConfig();
  return (
    <ThreeCanvas
      width={width}
      height={height}
      dpr={1}
      frameloop="never"
      flat
      style={{ position: "absolute", left: 0, top: 0 }}
      gl={{ antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance" }}
    >
      <Driver build={build} tilt={tilt} ssaa={ssaa} offset={offset} />
    </ThreeCanvas>
  );
};
