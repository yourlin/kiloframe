// Real render of the sample 3D asset (server/motion-styles/_model3d/examples/robot.js): views + report, one action
// sheet, the full export (turntable, action preview, GLB) and a scene that uses it through <Model3D>.
// Usage: pnpm --filter server test:model3d [out-dir]
import fs from 'node:fs';
import path from 'node:path';
import { exportModel, renderActionSheet, renderModelViews } from '../motion/model3d.ts';
import { renderStills } from '../motion/render.ts';
import { STYLES_DIR } from '../motion/styles.ts';

const out = path.resolve(process.argv[2] ?? '/tmp/model3d-test');
fs.mkdirSync(out, { recursive: true });
const code = fs.readFileSync(path.join(STYLES_DIR, '_model3d', 'examples', 'robot.js'), 'utf8');
const log = (m: string) => console.log(m);
const timer = (label: string) => {
  const t0 = Date.now();
  return () => console.log(`${label}: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
};

let done = timer('views');
const v = await renderModelViews(code, 'animation', { log });
done();
console.log(JSON.stringify({ angles: v.angles, errors: v.errors, report: v.report }, null, 1));
if (v.sheet) fs.copyFileSync(v.sheet, path.join(out, 'views.png'));

done = timer('action sheet (wave)');
const a = await renderActionSheet(code, 'animation', 'wave', v.report.actions.wave ?? {}, { deg: 35, log });
done();
fs.copyFileSync(a.sheet, path.join(out, 'action-wave.png'));

done = timer('export');
const x = await exportModel(code, 'animation', { log });
done();
console.log(JSON.stringify({ errors: x.errors, glb: x.glb && fs.statSync(x.glb).size }, null, 1));
for (const [k, f] of Object.entries({ turntable: x.turntable, actions: x.actionsVideo, glb: x.glb }))
  if (f) fs.copyFileSync(f, path.join(out, `${k}${path.extname(f)}`));

done = timer('scene with <Model3D>');
const scene = `import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { Model3D } from "../../slate/model3d";
export default function Scene() {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const turn = interpolate(f, [0, durationInFrames], [-30, 60]);
  return (
    <AbsoluteFill style={{ background: "linear-gradient(#1b2433, #0d121a)" }}>
      <Model3D id="m01" turn={turn} x={-0.35} scale={0.9} action="wave" cam={{ elev: 12 }} />
      <AbsoluteFill style={{ left: "58%", top: "40%", color: "#fff", fontSize: 72, fontFamily: "sans-serif" }}>Hello</AbsoluteFill>
    </AbsoluteFill>
  );
}
`;
const stills = await renderStills(
  {
    engine: 'remotion',
    code: scene,
    width: 1280,
    height: 720,
    fps: 30,
    seconds: 2,
    models: [{ id: 'm01', name: 'Robot', style: 'animation', code }],
  },
  [0.2, 0.8, 1.6],
  { log },
);
done();
stills.forEach((f, i) => fs.copyFileSync(f, path.join(out, `scene-${i}.png`)));
console.log(`written to ${out}`);
