// 积木舞台：一个镜头一个 <BrickStage>。里面是：虚化的真实房间（背景）、胡桃木桌面、中性影棚环境光、
// 玩具摄影布光（左上暖白主光带投影 + 柔光箱 + 冷色补光）、你的积木和道具，最后过后期（AO、景深、辉光、调色）。
// 相机每帧由 camera 算好（纯函数），这里只同步给 three.js；不用 useFrame。
import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { ThreeCanvas } from "@remotion/three";
import { createPortal, useLoader, useThree } from "@react-three/fiber";
import { staticFile, useVideoConfig } from "remotion";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import { makePost, PostState } from "./post";
import { GRADE, LIGHT, REAL } from "./theme";
import type { Vec3 } from "./motion";

export type CamSpec = {
  /** 相机位置（世界坐标，凸点单位） */
  pos: Vec3;
  /** 看向哪里 */
  look: Vec3;
  /** 竖直视角（度），默认 32；竖屏时自动乘 portraitFov */
  fov?: number;
  /** 对焦点（世界坐标）或对焦距离；默认对在 look */
  focus?: Vec3 | number;
  /** 光圈：特写 500~1100，中景 ~800，远景 ~400（越大越虚） */
  aperture?: number;
  /** 最大弥散圆（1080p 像素），默认 16 */
  maxBlur?: number;
  /** 相机滚转（弧度） */
  roll?: number;
};

/** 房间背景（虚化的真实房间）："studio" 灰蓝日光、"dusk" 暗橄榄、"warm" 米色暖房间、"night" 关灯的夜里 */
export type Room = "studio" | "dusk" | "warm" | "night";
const ROOMS: Record<Room, { top: string; mid: string; low: string; blob: string; blobAmt: number; env: number; key: number }> = {
  studio: { top: "#8fa0b0", mid: "#c4ccd2", low: "#9a9890", blob: "#ffffff", blobAmt: 0.35, env: 1, key: 1 },
  dusk: { top: "#1c1a14", mid: "#3a3426", low: "#2a251c", blob: "#ffd9a0", blobAmt: 0.25, env: 0.7, key: 1 },
  warm: { top: "#a89a86", mid: "#d6c8b2", low: "#9c8a72", blob: "#fff1d6", blobAmt: 0.4, env: 1, key: 1 },
  night: { top: "#05070c", mid: "#0c1220", low: "#0a0c12", blob: "#ffc070", blobAmt: 0.5, env: 0.25, key: 0.25 },
};

const BACKDROP_VS = /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const BACKDROP_FS = /* glsl */ `
  uniform vec3 top, mid, low, blob; uniform float blobAmt, yaw; varying vec3 vDir;
  void main(){
    float y = vDir.y;
    vec3 c = y > 0.08 ? mix(mid, top, smoothstep(0.08, 0.7, y)) : mix(low, mid, smoothstep(-0.2, 0.08, y));
    // 房间里虚化的亮处（窗、灯、白墙），景深之后成为柔和的光斑
    float a = atan(vDir.x, vDir.z) + yaw;
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      vec2 p = vec2(fi * 1.31 + 0.4, 0.12 + 0.09 * mod(fi * 7.0, 3.0));
      float d = length(vec2(mod(a - p.x + 3.14159, 6.28318) - 3.14159, (y - p.y) * 1.6));
      c = mix(c, blob, blobAmt * (1.0 - smoothstep(0.05, 0.16 + 0.05 * mod(fi, 2.0), d)));
    }
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }`;

const Backdrop: React.FC<{ room: Room; center: Vec3; yaw: number }> = ({ room, center, yaw }) => {
  const r = ROOMS[room];
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          top: { value: new THREE.Color() },
          mid: { value: new THREE.Color() },
          low: { value: new THREE.Color() },
          blob: { value: new THREE.Color() },
          blobAmt: { value: 0 },
          yaw: { value: 0 },
        },
        vertexShader: BACKDROP_VS,
        fragmentShader: BACKDROP_FS,
        side: THREE.BackSide,
        depthWrite: true,
      }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  mat.uniforms.top.value.set(r.top);
  mat.uniforms.mid.value.set(r.mid);
  mat.uniforms.low.value.set(r.low);
  mat.uniforms.blob.value.set(r.blob);
  mat.uniforms.blobAmt.value = r.blobAmt;
  mat.uniforms.yaw.value = yaw;
  return (
    <mesh position={center} material={mat} renderOrder={-100}>
      <sphereGeometry args={[2000, 48, 24]} />
    </mesh>
  );
};

/** 胡桃木桌面（自绘贴图 kit-public/brick-toy/walnut.webp），y = 0 */
const Desk: React.FC<{ tint?: string; repeat?: number }> = ({ tint, repeat = 40 }) => {
  const [map, rough] = useLoader(THREE.TextureLoader, [staticFile("brick-toy/walnut.webp"), staticFile("brick-toy/walnut-rough.webp")]);
  useMemo(() => {
    for (const t of [map, rough]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeat, repeat);
      t.anisotropy = 8;
    }
    map.colorSpace = THREE.SRGBColorSpace;
  }, [map, rough, repeat]);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[3000, 3000]} />
      <meshStandardMaterial map={map} roughnessMap={rough} roughness={1} color={tint ?? "#e4e6ea"} />
    </mesh>
  );
};

const CameraSync: React.FC<{ cam: CamSpec; aspect: number; portraitFov: number }> = ({ cam, aspect, portraitFov }) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  camera.position.set(...cam.pos);
  camera.up.set(0, 1, 0);
  camera.lookAt(...cam.look);
  if (cam.roll) camera.rotateZ(cam.roll);
  camera.fov = (cam.fov ?? 32) * (aspect < 1 ? portraitFov : 1);
  camera.aspect = aspect;
  camera.near = 0.5;
  camera.far = 3000;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  return null;
};

let rectInit = false;

/**
 * 中性影棚环境（程序化，代替照片 HDRI）：暗灰的房间里挂几块明亮的长方形柔光板，
 * 亮面塑料上就会映出干净的长方形高光。日光色、略冷，不用钨丝灯（白积木会发橙）。
 */
function makeStudioEnv() {
  const scene = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(100, 60, 100), new THREE.MeshBasicMaterial({ color: new THREE.Color("#5a5e64").multiplyScalar(0.35), side: THREE.BackSide }));
  room.position.y = 20;
  scene.add(room);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.MeshBasicMaterial({ color: new THREE.Color("#6b4a33").multiplyScalar(0.35) }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -9.9;
  scene.add(floor);
  const panel = (w: number, h: number, I: number, col: string, p: [number, number, number]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(I), side: THREE.DoubleSide }));
    m.position.set(...p);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  // 方位角从 +z（镜头常在的一侧）量起、逆时针；仰角
  const sph = (az: number, el: number, r: number): [number, number, number] => {
    const A = (az * Math.PI) / 180, E = (el * Math.PI) / 180;
    return [Math.sin(A) * Math.cos(E) * r, Math.sin(E) * r, Math.cos(A) * Math.cos(E) * r];
  };
  panel(40, 26, 26, "#fff6ee", sph(-40, 38, 46)); // 左前上主柔光箱
  panel(36, 14, 24, "#e4eeff", sph(150, 18, 46)); // 右后冷色轮廓
  panel(34, 24, 14, "#fff6ee", sph(0, 82, 46)); // 顶光
  panel(44, 12, 18, "#ffffff", sph(15, 10, 46)); // 镜头后方的长条反光板
  panel(26, 16, 16, "#fff4e8", sph(-110, 14, 46)); // 左侧柔光
  panel(22, 14, 12, "#e8f0ff", sph(95, 22, 46)); // 右侧窗
  panel(30, 10, 14, "#ffffff", sph(-160, 12, 46)); // 左后低位反光
  return scene;
}

const Rig: React.FC<{
  cam: CamSpec;
  room: Room;
  desk: boolean;
  deskTint?: string;
  span: number;
  ssaa: number;
  keyScale: number;
  dim: number;
  lightAt?: Vec3;
  children?: React.ReactNode;
}> = ({ cam, room, desk, deskTint, span, ssaa, keyScale, dim, lightAt, children }) => {
  const { gl, scene: rootScene, camera } = useThree((s) => s);
  const { width, height } = useVideoConfig();
  const world = useMemo(() => new THREE.Scene(), []);
  const pc = camera as THREE.PerspectiveCamera;
  const post = useMemo<PostState>(() => makePost(gl, world, pc, width, height, ssaa), [gl, world, pc, width, height, ssaa]);
  useEffect(() => () => post.dispose(), [post]);
  // 中性影棚环境（不用钨丝灯室内：白积木会发橙）
  const env = useMemo(() => {
    const pm = new THREE.PMREMGenerator(gl);
    const tex = pm.fromScene(makeStudioEnv(), 0.02).texture;
    pm.dispose();
    return tex;
  }, [gl]);
  if (!rectInit) {
    RectAreaLightUniformsLib.init();
    rectInit = true;
  }
  const R = ROOMS[room];
  world.environment = env;
  world.environmentIntensity = LIGHT.env * R.env;
  world.environmentRotation.set(0, 0, 0);
  // 不渲染默认场景：所有东西都在 world 里，由后期链渲染
  rootScene.onAfterRender = () => {
    post.composer.render();
  };

  const focusDist =
    typeof cam.focus === "number"
      ? cam.focus
      : new THREE.Vector3(...(cam.focus ?? cam.look)).distanceTo(new THREE.Vector3(...cam.pos));
  post.dof.uniforms.focus.value = focusDist;
  post.dof.uniforms.aper.value = cam.aperture ?? 800;
  post.dof.uniforms.maxCoc.value = cam.maxBlur ?? 16;
  post.dof.uniforms.near.value = 0.5;
  post.dof.uniforms.far.value = 3000;
  post.grade.uniforms.dim.value = dim;
  post.grade.uniforms.vig.value = GRADE.vignette;

  // 主光跟着对焦点走，阴影视锥按镜头收紧（越紧越锐）
  const fc = lightAt ?? (typeof cam.focus === "object" ? cam.focus : cam.look);
  const key = useMemo(() => {
    const l = new THREE.DirectionalLight(LIGHT.key.color, LIGHT.key.intensity);
    l.castShadow = true;
    l.shadow.mapSize.set(4096, 4096);
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = 0.03;
    l.shadow.radius = 4;
    return l;
  }, []);
  key.intensity = LIGHT.key.intensity * keyScale * R.key;
  key.position.set(fc[0] + LIGHT.key.dir[0], fc[1] + LIGHT.key.dir[1], fc[2] + LIGHT.key.dir[2]);
  key.target.position.set(...fc);
  key.target.updateMatrixWorld();
  Object.assign(key.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 10, far: 400 });
  key.shadow.camera.updateProjectionMatrix();
  const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const soft = (c: string, I: number, w: number, h: number, off: Vec3) => {
    const p = add(fc, off);
    return <rectAreaLight color={c} intensity={I * R.key} width={w} height={h} position={p} ref={(l) => l?.lookAt(fc[0], fc[1] + 4, fc[2])} />;
  };
  const yaw = 0;
  return (
    <>
      {createPortal(
        <>
          <Backdrop room={room} center={cam.look} yaw={yaw} />
          {desk ? <Desk tint={deskTint} /> : null}
          <primitive object={key} />
          <primitive object={key.target} />
          <directionalLight color={LIGHT.fill.color} intensity={LIGHT.fill.intensity * R.key} position={add(fc, LIGHT.fill.dir)} />
          {soft(LIGHT.softKey.color, LIGHT.softKey.intensity, LIGHT.softKey.w, LIGHT.softKey.h, [-55, 60, 55])}
          {soft(LIGHT.softRim.color, LIGHT.softRim.intensity, LIGHT.softRim.w, LIGHT.softRim.h, [45, 45, -75])}
          {soft(LIGHT.softTop.color, LIGHT.softTop.intensity, LIGHT.softTop.w, LIGHT.softTop.h, [-20, 70, 10])}
          {children}
        </>,
        world,
      )}
    </>
  );
};

export type BrickStageProps = {
  camera: CamSpec;
  /** 背景房间，默认 studio */
  room?: Room;
  /** 胡桃木桌面（默认有） */
  desk?: boolean;
  /** 桌面染色（乘在胡桃木上）：默认 #e4e6ea；更灰的桌 #c8ccd2，浅色桌 #ffffff */
  deskTint?: string;
  /** 阴影视锥半宽（凸点单位）：特写 ~32，跟拍 ~60，全景 ~95 */
  span?: number;
  /** 超采样倍数，默认 2 */
  ssaa?: number;
  /** 主光强度倍数（关灯、黄昏） */
  keyScale?: number;
  /** 整体压暗 0~1（片尾卡） */
  dim?: number;
  /** 灯光中心（默认对焦点） */
  lightAt?: Vec3;
  /** 竖屏时视角乘多少，默认 1.45 */
  portraitFov?: number;
  children?: React.ReactNode;
};

export const BrickStage: React.FC<BrickStageProps> = ({
  camera,
  room = "studio",
  desk = true,
  deskTint,
  span = 32,
  ssaa = 2,
  keyScale = 1,
  dim = 0,
  lightAt,
  portraitFov = 1.45,
  children,
}) => {
  const { width, height } = useVideoConfig();
  return (
    <ThreeCanvas
      width={width}
      height={height}
      dpr={1}
      shadows
      style={{ position: "absolute", left: 0, top: 0 }}
      gl={{ antialias: false, alpha: false, preserveDrawingBuffer: true }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.NeutralToneMapping;
        gl.toneMappingExposure = 1.0;
        gl.shadowMap.type = THREE.PCFSoftShadowMap;
        gl.setClearColor(REAL.walnut, 1);
      }}
    >
      <CameraSync cam={camera} aspect={width / height} portraitFov={portraitFov} />
      <Rig cam={camera} room={room} desk={desk} deskTint={deskTint} span={span} ssaa={ssaa} keyScale={keyScale} dim={dim} lightAt={lightAt}>
        {children}
      </Rig>
    </ThreeCanvas>
  );
};
