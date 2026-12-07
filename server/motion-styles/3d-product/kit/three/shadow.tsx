// 接触阴影（自写，drei 的 ContactShadows 在 swangle 下渲不出来）：每帧从地面向上用正交相机渲一张深度剪影
// （靠地面的部分深、离地面远的浅），两道可分离模糊，贴到地面的一块透明平面上。1 个网格，纹理 512。
// 不用 useFrame：在 useLayoutEffect 里渲（每帧提交后、画布 advance 之前跑），只由帧号决定。
import React, { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import { useCurrentFrame } from "remotion";

const BLUR_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const BLUR_FS = `uniform sampler2D tDiffuse; uniform vec2 dir; varying vec2 vUv;
void main(){
  vec4 s = vec4(0.0);
  s += texture2D(tDiffuse, vUv - 4.0 * dir) * 0.0162162162;
  s += texture2D(tDiffuse, vUv - 3.0 * dir) * 0.0540540541;
  s += texture2D(tDiffuse, vUv - 2.0 * dir) * 0.1216216216;
  s += texture2D(tDiffuse, vUv - 1.0 * dir) * 0.1945945946;
  s += texture2D(tDiffuse, vUv) * 0.2270270270;
  s += texture2D(tDiffuse, vUv + 1.0 * dir) * 0.1945945946;
  s += texture2D(tDiffuse, vUv + 2.0 * dir) * 0.1216216216;
  s += texture2D(tDiffuse, vUv + 3.0 * dir) * 0.0540540541;
  s += texture2D(tDiffuse, vUv + 4.0 * dir) * 0.0162162162;
  gl_FragColor = s;
}`;

export type ContactShadowProps = {
  /** 覆盖范围（世界单位，正方形边长），默认 5 */
  size?: number;
  /** 离地多高以内的东西算进阴影（越高越淡），默认 2.5 */
  far?: number;
  opacity?: number;
  /** 模糊半径（纹素），默认 6 */
  blur?: number;
  color?: string;
  resolution?: number;
  position?: [number, number, number];
};
/** 接触阴影：放在 ProductStage 里（默认已带），每帧重算，物体动它就动 */
export const ContactShadow: React.FC<ContactShadowProps> = ({ size = 5, far = 2.5, opacity = 0.75, blur = 6, color = "#000000", resolution = 512, position = [0, 0.001, 0] }) => {
  const gl = useThree((s) => s.gl), scene = useThree((s) => s.scene);
  const mesh = useRef<THREE.Mesh>(null!);
  const R = useMemo(() => {
    const mk = () => { const t = new THREE.WebGLRenderTarget(resolution, resolution); t.texture.generateMipmaps = false; return t; };
    const rtA = mk(), rtB = mk();
    const cam = new THREE.OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 0, far);
    cam.up.set(0, 0, -1); cam.position.set(0, 0, 0); cam.lookAt(0, 1, 0); cam.updateMatrixWorld(true);
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking });
    depth.side = THREE.DoubleSide;
    const blurMat = new THREE.ShaderMaterial({ vertexShader: BLUR_VS, fragmentShader: BLUR_FS, uniforms: { tDiffuse: { value: null }, dir: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blurMat);
    const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const planeMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, alphaMap: rtA.texture, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    return { rtA, rtB, cam, depth, blurMat, quad, quadCam, planeMat };
  }, [resolution, size, far, color, opacity]);

  const frame = useCurrentFrame();
  // 每帧提交后先渲剪影和模糊（layout effect 在 ThreeCanvas 的 advance 之前跑），正式一帧再把它贴到地面
  useLayoutEffect(() => {
    const { rtA, rtB, cam, depth, blurMat, quad, quadCam } = R;
    const bg = scene.background, ov = scene.overrideMaterial, env = scene.environment;
    mesh.current.visible = false;
    scene.background = null; scene.overrideMaterial = depth; scene.environment = null;
    const alpha = gl.getClearAlpha(); gl.setClearAlpha(0);
    cam.position.set(position[0], 0, position[2]); cam.updateMatrixWorld(true);
    gl.setRenderTarget(rtA); gl.clear(); gl.render(scene, cam);
    scene.overrideMaterial = ov; scene.background = bg; scene.environment = env;
    const pass = (from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, dx: number, dy: number) => {
      blurMat.uniforms.tDiffuse.value = from.texture; blurMat.uniforms.dir.value.set(dx / resolution, dy / resolution);
      gl.setRenderTarget(to); gl.clear(); gl.render(quad, quadCam);
    };
    pass(rtA, rtB, blur, 0); pass(rtB, rtA, 0, blur);
    pass(rtA, rtB, blur * 0.4, 0); pass(rtB, rtA, 0, blur * 0.4);
    gl.setRenderTarget(null); gl.setClearAlpha(alpha);
    mesh.current.visible = true;
  }, [frame, R, blur, resolution, position[0], position[2], gl, scene]);
  return (
    <mesh ref={mesh} position={position} rotation={[-Math.PI / 2, 0, 0]} scale={[-1, 1, 1]} renderOrder={2} material={R.planeMat}>
      <planeGeometry args={[size, size]} />
    </mesh>
  );
};
