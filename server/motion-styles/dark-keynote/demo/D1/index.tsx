// 示范 D1（宣传 · 开场）：光标在极近特写里打出一句话 → 第一张通知把它挤了一下 → 一路后拉，界面越堆越多。
import React from "react";
import {
  KeynoteShot, StageBg, Grid, Vignette, CamLayer, useCamera, shake, useShotTime, useStage,
  TypeLine, caretPose, ThingView, Thing, spawnPose, accelTimes, tremble, zoomKeys, ss, seg, lerp, hash, PAL, monoStyle,
} from "../../kit/dark-keynote";

type Item = { th: Thing; x: number; y: number; z: number; t0: number; rot: number };

export default function D1() {
  const T = useShotTime();
  const { W, H, u } = useStage();
  const t = T.t;
  const TXT = { x: W * 0.36, y: H * 0.52, px: 34 * u };
  const shoves = [2.2, 2.55, 2.75];

  // 生成式堆积：按规则生成，越来越快（落在十六分音符上）
  const items = React.useMemo<Item[]>(() => {
    const out: Item[] = [];
    // 前三张通知贴着那行字，从右边滑进来
    shoves.forEach((d, k) => out.push({ th: { kind: "notif", seed: k * 7 + 1 }, x: TXT.x + [330, 120, 420][k] * u, y: TXT.y + [-20, -150, 120][k] * u, z: [0.04, 0, -0.04][k], t0: d, rot: 0 }));
    const N = 72, times = accelTimes(N, 2.9, 5.5, 2.0);
    const kinds: Thing["kind"][] = ["file", "photo", "notif", "file", "window", "photo", "file", "notif"];
    for (let i = 0; i < N; i++) {
      const kind = kinds[i % kinds.length];
      out.push({
        th: { kind, seed: i + 11 }, t0: times[i],
        x: W * (0.04 + hash(i * 3.1) * 0.92), y: H * (0.06 + hash(i * 5.7 + 1) * 0.88),
        z: hash(i * 9.3) < 0.12 ? 0.1 : hash(i * 2.9) < 0.4 ? -0.25 : 0,
        rot: kind === "photo" ? (hash(i) - 0.5) * 0.5 : kind === "window" ? (hash(i) - 0.5) * 0.08 : 0,
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [W, H, u]);

  // 摄影机：极近特写几乎不动（×4.6→×4.9），2.8 秒起在对数空间里逐拍后拉（每拍一格，速度连续）；4.2 秒起荷兰角和手持晃动慢慢加上
  const zoom = zoomKeys(t, [[0, 4.6], [2.8, 4.9], [3.4, 3.4], [4.0, 2.5], [4.6, 1.9], [5.2, 1.55], [5.6, 1.28], [6, 1.12]]);
  const focus = { x: TXT.x + 210 * u, y: TXT.y + 20 * u };
  const k = ss(seg(t, 2.9, 5.6));
  const sk = shake(t, 1.5 * u * ss(seg(t, 4.2, 5.4)));
  const cam = useCamera({ x: lerp(focus.x, W / 2, k), y: lerp(focus.y, H / 2, k), zoom, rot: 0.024 * ss(seg(t, 4.2, 5.6)), ...sk });

  const cp = caretPose(t, { blinkFrom: 0, solid: [[0.35, 1.6], [2.2, 2.95]], shoves });
  const g0 = cam.proj(W / 2, H / 2) ?? { x: W / 2, y: H / 2, s: 1 };
  const layer = (z: number) => items.filter((it) => it.z === z && t >= it.t0).map((it, i) => {
    const kind = it.th.kind === "notif" ? "slide" : it.th.kind === "file" ? "drop" : it.th.kind === "photo" ? "fling" : "pop";
    const sp = spawnPose(kind, t - it.t0, { u, dir: it.x > W / 2 ? 1 : -1, seed: it.th.seed });
    const tr = tremble(t, 2.4 * u * ss(seg(t, 5.0, 5.6)), i);
    return <ThingView key={it.th.seed} thing={it.th} x={it.x + sp.dx + tr.dx} y={it.y + sp.dy + tr.dy} s={sp.s * u} rot={it.rot + sp.rot} alpha={sp.alpha} />;
  });

  return (
    <KeynoteShot>
      <StageBg lift={1} cool={1} />
      <Grid ox={g0.x} oy={g0.y} scale={g0.s} rot={cam.rot} alpha={0.9} />
      <CamLayer cam={cam} z={-0.25}>{layer(-0.25)}</CamLayer>
      <CamLayer cam={cam} z={0}>
        {/* nosemgrep: jsx-not-internationalized -- on-screen text of a video frame (the scene's content), not UI copy */}
        <div style={{ position: "absolute", left: TXT.x, top: TXT.y - 46 * u, ...monoStyle(8 * u, 600, 0.3), color: PAL.mute, whiteSpace: "nowrap" }}>STOW · 发布短片</div>
        <TypeLine x={TXT.x} y={TXT.y} text="给思考留点空间。" t={t} start={0.4} dt={0.12} px={TXT.px} caret={cp} />
        {layer(0)}
      </CamLayer>
      <CamLayer cam={cam} z={0.04}>{layer(0.04)}</CamLayer>
      <CamLayer cam={cam} z={0.1} dof={6}>{layer(0.1)}</CamLayer>
      <CamLayer cam={cam} z={-0.04}>{layer(-0.04)}</CamLayer>
      <Vignette a={0.55} />
    </KeynoteShot>
  );
}
