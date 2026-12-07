// 字体：只用系统的 Noto Sans CJK SC。模块加载时就 delayRender，字体就绪前不截帧；
// 告示纸的贴图要在字体就绪后才画（useFontsReady）。
import { useEffect, useState } from "react";
import { continueRender, delayRender } from "remotion";
import { BR } from "./theme";

let ready = false;
const listeners = new Set<() => void>();
export const fontsReady = () => ready;

if (typeof document !== "undefined") {
  const handle = delayRender("加载 Noto Sans CJK SC 字体");
  Promise.all(
    [400, 500, 700, 900].map((w) => document.fonts.load(`${w} 40px "Noto Sans CJK SC"`, "夜班守则请阅读")),
  )
    .catch((e) => console.warn("[backrooms] 字体加载失败，改用后备字体", e))
    .finally(() => {
      ready = true;
      listeners.forEach((f) => f());
      listeners.clear();
      continueRender(handle);
    });
}

/** 字体就绪后返回 true（组件据此重画贴图） */
export function useFontsReady() {
  const [ok, setOk] = useState(ready);
  useEffect(() => {
    if (ready) {
      setOk(true);
      return;
    }
    const f = () => setOk(true);
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  }, []);
  return ok;
}

export const cn = (size: number, weight = 500) => `${weight} ${size}px ${BR.font}`;
