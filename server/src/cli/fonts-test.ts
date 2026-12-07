// Real render of shipped fonts: a Remotion scene with four Chinese fonts (one downloaded from a zip release on first
// use) and an HTML scene, plus a control line in a family the machine doesn't have ("Noto Sans CJK SC" -> shipped
// Noto Sans SC alias). Writes one still per scene for a visual check.
// Usage: pnpm --filter server test:fonts [out-dir]
import fs from 'node:fs';
import path from 'node:path';
import { renderScene, renderStills } from '../motion/render.ts';
import { extractFrame } from '../videotools.ts';
import { fontsUsed } from '../motion/fonts.ts';

const out = path.resolve(process.argv[2] ?? '/tmp/fonts-test');
fs.mkdirSync(out, { recursive: true });
const log = (m: string) => console.log(m);

const remotion = `import React from "react";
import { AbsoluteFill } from "remotion";
const row = (family: string, label: string) => (
  <div style={{ fontFamily: family, fontSize: 64, color: "#222", lineHeight: 1.25 }}>{label}：天地玄黄 宇宙洪荒 Aa 2026</div>
);
export default function Scene() {
  return (
    <AbsoluteFill style={{ background: "#f6f1e7", padding: 60, justifyContent: "center", gap: 10 }}>
      {row('"LXGW WenKai"', "霞鹜文楷")}
      {row('"Ma Shan Zheng"', "马善政")}
      {row('"Smiley Sans"', "得意黑")}
      {row('"ZCOOL KuaiLe"', "站酷快乐体")}
      {row('"Noto Sans CJK SC", sans-serif', "别名→思源黑体")}
    </AbsoluteFill>
  );
}
`;
const html = `<!doctype html><html><head><meta charset="utf-8">
<style>body{margin:0;background:#101820;color:#fff}.r{font-size:72px;padding:24px 60px}</style>
<script src="shared/gsap.min.js"></script></head><body>
<div data-composition-id="main" data-width="1280" data-height="720" style="width:1280px;height:720px">
<div class="r" style="font-family:'Noto Serif SC'">思源宋体：落霞与孤鹜齐飞</div>
<div class="r" style="font-family:'Zhi Mang Xing'">志莽行书：秋水共长天一色</div>
<div class="r" style="font-family:sans-serif">sans-serif 兜底：中文不出方块</div>
</div>
<script>window.__timelines = window.__timelines || {}; window.__timelines.main = gsap.timeline({ paused: true });</script>
</body></html>
`;

console.log(
  'remotion fonts:',
  fontsUsed([remotion])
    .map((f) => f.id)
    .join(', '),
);
let t0 = Date.now();
const [still] = await renderStills({ engine: 'remotion', code: remotion, width: 1280, height: 720, fps: 30, seconds: 1 }, [0.5], { log });
fs.copyFileSync(still, path.join(out, 'remotion.png'));
console.log(`remotion still: ${((Date.now() - t0) / 1000).toFixed(1)} s`);

console.log(
  'html fonts:',
  fontsUsed([html])
    .map((f) => f.id)
    .join(', '),
);
t0 = Date.now();
const r = await renderScene({ engine: 'html', code: html, width: 1280, height: 720, fps: 30, seconds: 1 }, { log });
await extractFrame(r.file, 0.5, path.join(out, 'html.png'));
console.log(`html scene: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
console.log(`written to ${out}`);
