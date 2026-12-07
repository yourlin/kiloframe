// 字幕层（录在带子上的字幕）：奶黄色半窄体 + 深色粗描边 + 软阴影，离底边 96 px；第二个说话人（无线电、电话）用青色 + 带框小标签。
// 画在单独的透明画布上，交给 CRT 后期在调色之后、扫描线之前合成。
import { rgba } from "./cel";
import { SAFE, safeCenterX } from "../../slate/captions";

export type CelCaption = {
  /** 这一句的文字 */ text: string;
  /** 开始（秒，相对镜头开头） */ from: number;
  /** 说完（秒）。显示到 max(说完 + 0.6 s, 开始 + 1.8 s)，下一句出现时让位 */ to: number;
  /** 说话人：main = 主角（奶黄），radio = 第二个声音（青色 + 标签） */ who?: "main" | "radio";
  /** radio 的小标签文字（默认 BASE） */ tag?: string;
};

export const SUB = {
  font: '"Noto Sans CJK SC"',
  size: 54,           // 1080p 下的字号（按画面高度缩放）
  weight: 700,
  condense: 0.9,      // 半窄体：横向压到 90%
  main: "#fff0a0",    // 奶黄
  radio: "#8ff4ff",   // 青色
  outline: "#120a1e", // 深紫黑描边
  outlineW: 9,
  bottom: 96,         // 文字中线离底边
};

/** 每句的实际显示区间：开始前 0.05 s 出现，停留 ≥ max(说话 + 0.6 s, 1.8 s)，下一句出现时让位 */
export function captionSpans(lines: CelCaption[]) {
  const S = lines.map((v) => ({ ...v, a: v.from - 0.05, b: Math.max(v.to + 0.6, v.from + 1.8) }));
  S.forEach((s, i) => { if (S[i + 1]) s.b = Math.min(s.b, S[i + 1].a); });
  return S;
}

export function drawCaptions(c: CanvasRenderingContext2D, W: number, H: number, t: number, lines: CelCaption[]) {
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H);
  const v = captionSpans(lines).find((s) => t >= s.a && t < s.b);
  if (!v) return false;
  const k = Math.min(W, H) / 1080;  // 竖屏按短边缩放
  const radio = v.who === "radio";
  let y = H - SUB.bottom * k * (W < H ? 2.2 : 1);
  let size = SUB.size * k;
  c.save(); c.textBaseline = "middle"; c.lineJoin = "round";
  const setFont = (wt: number, px: number) => { c.font = `${wt} ${px}px ${SUB.font}`; };
  setFont(SUB.weight, size);
  const zoned = SAFE.left + SAFE.right > 0;
  const tagW = radio ? 150 * k : 0, maxW = Math.min(W * 0.86, zoned ? W - SAFE.left - SAFE.right - 24 * k : Infinity) - tagW;
  let tw = c.measureText(v.text).width * SUB.condense;
  if (tw > maxW) { size *= maxW / tw; setFont(SUB.weight, size); tw = maxW; }
  const x = zoned ? safeCenterX(W) - (tw + tagW) / 2 + tagW : (W - tw - tagW) / 2 + tagW;
  // Above a short-video app's bottom UI when a safe zone is set (y is the text middle)
  if (SAFE.bottom) y = Math.min(y, H - SAFE.bottom - 24 * k - Math.max(size * 0.6, radio ? 24 * k : 0));
  if (radio) {   // 无线电标签：深色圆角框 + 青边 + 红点 + 标签字
    const tx = x - tagW, ty = y - 24 * k;
    c.fillStyle = rgba("#07121a", .78); c.beginPath(); c.roundRect(tx, ty, 128 * k, 48 * k, 8 * k); c.fill();
    c.strokeStyle = SUB.radio; c.lineWidth = 2.5 * k; c.stroke();
    c.fillStyle = "#ff4a4a"; c.beginPath(); c.arc(tx + 24 * k, y, 8 * k, 0, 7); c.fill();
    setFont(700, 28 * k); c.fillStyle = SUB.radio; c.fillText(v.tag || "BASE", tx + 42 * k, y + 1);
    setFont(SUB.weight, size);
  }
  c.translate(x, y); c.scale(SUB.condense, 1);
  c.shadowColor = "rgba(0,0,0,.55)"; c.shadowBlur = 10 * k; c.shadowOffsetY = 3 * k;
  c.strokeStyle = SUB.outline; c.lineWidth = SUB.outlineW * k; c.strokeText(v.text, 0, 0);
  c.shadowColor = "transparent";
  c.fillStyle = radio ? SUB.radio : SUB.main; c.fillText(v.text, 0, 0);
  c.restore();
  return true;
}
