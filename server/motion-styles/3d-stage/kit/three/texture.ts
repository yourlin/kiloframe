// 贴图加载：只从 public/ 取（staticFile），sRGB；加载期间 delayRender，失败 cancelRender。同一路径只加载一次。
// 加载完成后要让画布重画一次（渲染时 frameloop 是 never，只有帧变化才 advance），所以这个 hook 只能在 Stage3D 里面用。
import { useEffect, useLayoutEffect, useState } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import { staticFile, useDelayRender } from "remotion";

const cache = new Map<string, Promise<THREE.Texture>>();
const loader = new THREE.TextureLoader();

/** 加载 public/ 下的图片为 sRGB 贴图（带缓存） */
export function loadTexture(src: string): Promise<THREE.Texture> {
  let p = cache.get(src);
  if (!p) {
    p = loader.loadAsync(staticFile(src)).then((tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 1;
      tex.needsUpdate = true;
      return tex;
    });
    cache.set(src, p);
  }
  return p;
}

type Loaded = { tex: THREE.Texture; handle: number };
/**
 * 用户图片 → three 贴图。src 是 public/ 下的相对路径（"images/i01.png"）。只能在 Stage3D 的 children 里用。
 * 没加载完返回 null（这帧不会被截图：delayRender 挡着）；加载完先让画布重画一帧再放行。
 */
export function useImageTexture(src?: string | null): THREE.Texture | null {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const advance = useThree((s) => s.advance);
  useEffect(() => {
    if (!src) return;
    let alive = true;
    const handle = delayRender(`stage-3d texture ${src}`);
    loadTexture(src)
      .then((tex) => { if (alive) setLoaded({ tex, handle }); else continueRender(handle); })
      .catch((e) => cancelRender(new Error(`stage-3d: 贴图加载失败 ${src}: ${e?.message ?? e}`)));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);
  // 贴图进了场景图之后：重画一帧，再放行这一帧的截图
  useLayoutEffect(() => {
    if (!loaded) return;
    advance(performance.now());
    continueRender(loaded.handle);
  }, [loaded, advance, continueRender]);
  return src && loaded ? loaded.tex : null;
}
