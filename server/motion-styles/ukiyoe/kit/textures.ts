// 版画贴图（kit-public/ukiyoe/ 里自己生成的 png/webp），在 PrintShot 里预加载一次
import { useEffect, useState } from "react";
import { continueRender, delayRender, staticFile } from "remotion";

export const TEX = {
  paper: staticFile("ukiyoe/paper.webp"),        // 和纸底色（1920×1080，含纤维、斑点、四周微微做旧）
  fiber: staticFile("ukiyoe/fiber.webp"),        // 压在成品上的浅色纸纤维
  grain: staticFile("ukiyoe/grain.webp"),        // 木纹：年轮等值线 + 宽浓淡带（深色，alpha）
  baren: staticFile("ukiyoe/baren.webp"),        // 馬連擦痕（alpha = 擦掉的量）
  barenPaper: staticFile("ukiyoe/baren-paper.webp"), // 纸色的馬連擦痕，压在动态大色块上
  speck: staticFile("ukiyoe/speck.webp"),        // 胡麻摺斑点（alpha = 擦掉的量）
  reveal: staticFile("ukiyoe/reveal.png"),       // 吃墨显现场（灰度，左上亮右下暗 + 噪声）
} as const;

let loading: Promise<void> | null = null;
const loadAll = () => {
  if (!loading) {
    loading = Promise.all(
      Object.values(TEX).map(
        (src) => new Promise<void>((res) => { const im = new Image(); im.onload = () => res(); im.onerror = () => res(); im.src = src; }),
      ),
    ).then(() => undefined);
  }
  return loading;
};
/** 预加载全部贴图（PrintShot 已经调用，镜头里不用再调） */
export const usePrintTextures = () => {
  const [handle] = useState(() => delayRender("ukiyoe textures"));
  useEffect(() => { loadAll().then(() => continueRender(handle)); }, [handle]);
};
