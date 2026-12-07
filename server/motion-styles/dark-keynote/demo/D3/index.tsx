// 示范 D3（宣传 · 揭幕）：产品窗口从 3/4 侧面转回正面，一道柔光带扫过、扫过的地方才亮 →
// 镜头钻进状态栏里的数字 → 匹配剪到满屏大数字，乱码按十六分音符从右往左锁定。
import React from "react";
import {
  KeynoteShot, StageBg, Grid, Vignette, Glow, CamLayer, useCamera, useShotTime, useStage,
  ProductWindow, PRODUCT_WIN, SideLabel, SideRow, AppIcon, TileOf, Check, LightReveal, SweepBand, Turn,
  Scramble, locksRightToLeft, zoomKeys, seg, ss, eo, ei, eio, lerp, clamp, PAL, monoStyle, rgba, useAccent,
} from "../../kit/dark-keynote";

const CUT = 3.95; // 匹配剪到大数字
const GROUPS = [
  { name: "文件", count: "8,212", kind: "file" as const, rows: 3 },
  { name: "照片", count: "3,704", kind: "photo" as const, rows: 3 },
  { name: "收件", count: "492", kind: "notif" as const, rows: 1 },
];

const WindowContent: React.FC<{ t: number }> = ({ t }) => {
  const { bar, side } = PRODUCT_WIN;
  const ST = 64, SG = 12;
  let y = bar + 40;
  const out: React.ReactNode[] = [];
  GROUPS.forEach((g, gi) => {
    out.push(
      <div key={`h${gi}`} style={{ position: "absolute", left: side + 44, top: y, display: "flex", alignItems: "baseline", gap: 14, whiteSpace: "nowrap" }}>
        <span style={{ fontSize: 20, fontWeight: 600, color: PAL.text }}>{g.name}</span>
        <span style={{ ...monoStyle(15, 500, 0.02), textTransform: "none", color: PAL.mute }}>{g.count} 项 · 已整理</span>
      </div>,
    );
    y += 40;
    for (let r = 0; r < g.rows; r++) for (let c = 0; c < 19; c++) {
      const seed = gi * 400 + r * 19 + c + 5;
      out.push(
        <div key={`${gi}-${r}-${c}`} style={{ position: "absolute", left: side + 44 + c * (ST + SG) + ST / 2, top: y + r * (ST + SG) + ST / 2 }}>
          <TileOf thing={{ kind: g.kind, seed }} s={ST} />
        </div>,
      );
    }
    y += g.rows * (ST + SG) + 34;
  });
  return <>{out}</>;
};

const Sidebar: React.FC<{ t: number }> = ({ t }) => (
  <>
    <SideLabel y={40} text="资料库" />
    {GROUPS.map((g, i) => (
      <SideRow key={i} y={72 + i * 62} label={g.name} count={g.count} active={i === 0} icon={<AppIcon x={0} y={0} s={30} k={[6, 5, 4][i]} />}
        right={<Check x={300} y={26} r={11} p={seg(t, 1.6 + i * 0.25, 1.78 + i * 0.25)} />} />
    ))}
    {[["截图", "归档"], ["重复的", "合并"], ["订阅邮件", "稍后看"], ["旧下载", "废纸篓"]].map(([a, b], i) => (
      <div key={i} style={{ position: "absolute", left: 36, top: 352 + i * 44, fontSize: 17, fontWeight: 500, whiteSpace: "nowrap" }}>
        <span style={{ color: PAL.dim }}>{a}</span><span style={{ color: PAL.mute, margin: "0 10px" }}>→</span><span style={{ color: PAL.text }}>{b}</span>
      </div>
    ))}
    <SideLabel y={318} text="规则" />
    <div style={{ position: "absolute", left: 36, bottom: 28, ...monoStyle(14, 500, 0.06), textTransform: "none", color: PAL.mute, whiteSpace: "nowrap" }}>上次整理 · 刚刚</div>
  </>
);

const BigNumber: React.FC<{ t: number }> = ({ t }) => {
  const { W, H, u } = useStage();
  const acc = useAccent();
  const lt = t - CUT;
  const pull = 1.035 - 0.035 * eo(clamp(lt / 2));
  const locks = locksRightToLeft("12,408", CUT + 0.35);
  const fa = seg(t, CUT + 0.95, CUT + 1.17);
  const la = seg(t, CUT + 1.3, CUT + 1.6);
  const fill = eo(seg(t, CUT + 1.4, CUT + 2.0));
  const rw = 720 * u;
  return (
    <>
      <StageBg lift={1} cool={0.8} />
      <Grid scale={pull} alpha={0.7} />
      <Glow x={W / 2} y={H * 0.44} r={760 * u} color="#8CA0FF" a={0.05} />
      <div style={{ position: "absolute", inset: 0, transform: `scale(${pull})` }}>
        {/* nosemgrep: jsx-not-internationalized -- on-screen text of a video frame (the scene's content), not UI copy */}
        <div style={{ position: "absolute", left: 0, width: W, top: H * 0.2, textAlign: "center", ...monoStyle(22 * u, 600, 0.25), color: PAL.mute, opacity: ss(seg(t, CUT + 0.1, CUT + 0.5)) }}>STOW · 首次运行</div>
        <div style={{ position: "absolute", left: 0, width: W, top: H * 0.27, display: "flex", justifyContent: "center", alignItems: "baseline", gap: 40 * u }}>
          <Scramble text="12,408" t={t} locks={locks} start={CUT} px={360 * u} color="#F1F3F7" />
          <span style={{ fontSize: 110 * u, fontWeight: 500, color: PAL.dim, opacity: fa, transform: `translateY(${-(1 - eo(fa)) * 18 * u}px)` }}>个文件</span>
        </div>
        <div style={{ position: "absolute", left: 0, width: W, top: H * 0.66 + (1 - eo(la)) * 18 * u, textAlign: "center", fontSize: 84 * u, fontWeight: 500, opacity: eo(la), whiteSpace: "nowrap" }}>
          <span style={{ color: acc, textShadow: `0 0 34px ${rgba(acc, 0.55)}` }}>0.8</span><span style={{ color: PAL.text }}> 秒整理完</span>
        </div>
        {la > 0 ? (
          <div style={{ position: "absolute", left: W / 2 - rw / 2, top: H * 0.84, width: rw, height: 40 * u, opacity: eo(la) }}>
            <div style={{ position: "absolute", left: 0, top: 0, width: rw, height: 2, background: "rgba(255,255,255,0.12)" }} />
            {Array.from({ length: 11 }, (_, i) => <div key={i} style={{ position: "absolute", left: (rw * i) / 10 - 0.5, top: -(i % 5 ? 6 : 12), width: 1, height: i % 5 ? 6 : 12, background: `rgba(255,255,255,${i % 5 ? 0.12 : 0.3})` }} />)}
            <div style={{ position: "absolute", left: 0, top: -1, width: rw * 0.8 * fill, height: 4, background: acc, boxShadow: `0 0 14px ${rgba(acc, 0.8)}` }} />
            <div style={{ position: "absolute", left: -40, width: 80, top: 18 * u, textAlign: "center", ...monoStyle(18 * u, 500, 0.02), color: PAL.mute }}>0 秒</div>
            <div style={{ position: "absolute", left: rw - 40, width: 80, top: 18 * u, textAlign: "center", ...monoStyle(18 * u, 500, 0.02), color: PAL.mute }}>1 秒</div>
          </div>
        ) : null}
      </div>
      <Vignette a={0.5} />
    </>
  );
};

export default function D3() {
  const T = useShotTime();
  const { W, H, u } = useStage();
  const t = T.t;
  const s0 = 0.8 * Math.min(W / 1920, H / 1080);
  const cx = W / 2, cy = H / 2 - 30 * u;
  // 转身：-24° → 0°（缓出，指数 2.4），2.2 秒转正；光扫 1.3 秒扫完（镜头开头已经扫进来一点，开场不至于全黑）
  const e = 1 - Math.pow(1 - seg(t, 0, 2.2), 2.4);
  const rotY = lerp(-0.42, 0, e);
  const sweep = seg(t, -0.35, 0.95);
  // 推进：2.3 秒起在对数空间里钻进状态栏的数字，3.3～3.6 停一下，再一口气钻到 ×16 匹配剪
  const w2s = (wx: number, wy: number) => ({ x: cx + (wx - 960) * s0, y: cy + (wy - 540) * s0 });
  const near = w2s(-40, 976), digits = w2s(58 + 70, 1052); // 先停在状态栏左下角（留白在左），再钻向数字
  const zoom = zoomKeys(t, [[2.3, 1], [3.3, 4.4], [3.6, 4.7], [CUT, 16]], ei);
  const k = eio(seg(t, 2.3, 3.2)), k2 = ss(seg(t, 3.6, CUT - 0.05));
  const cam = useCamera({ x: lerp(lerp(cx, near.x, k), digits.x, k2), y: lerp(lerp(cy, near.y, k), digits.y, k2), zoom });
  const g0 = cam.proj(W / 2, H / 2) ?? { x: W / 2, y: H / 2, s: 1 };
  if (t >= CUT) return <KeynoteShot><BigNumber t={t} /></KeynoteShot>;
  const win = (
    <CamLayer cam={cam}>
      <Turn cx={cx} cy={cy} w={PRODUCT_WIN.w} h={PRODUCT_WIN.h} s={s0 * lerp(0.95, 1, e)} rotY={rotY}>
        <ProductWindow name="Stow" tabs={["全部", "文件", "照片", "收件"]} action="整理" status="12,408 个文件 0.8 秒整理完" statusRight="一切就绪" sidebar={<Sidebar t={t} />}>
          <WindowContent t={t} />
        </ProductWindow>
      </Turn>
    </CamLayer>
  );
  return (
    <KeynoteShot>
      <StageBg lift={0.9} cool={0.7} />
      <Grid ox={g0.x} oy={g0.y} scale={g0.s} alpha={0.8} />
      <SweepBand p={eio(seg(t, -0.45, 1.45))} />
      <Glow x={cx} y={cy - 40 * u} r={1100 * s0} color="#6F82C8" a={0.1 * clamp(sweep * 1.5)} />
      <LightReveal p={sweep} base={0.07} soft={700 * u} band={360 * u} glint={0.2}>{win}</LightReveal>
      <Vignette a={0.55} />
    </KeynoteShot>
  );
}
