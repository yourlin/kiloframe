// 录像带 + CRT 后期：透过光辉光 + 晕染 + 调色 → 色度渗色 / 红右移 → 字幕 → 荧光辉光 → 扫描线 + RGB 光栅 + 四角压暗；开机亮线、磁带跟踪噪声
// 输入两张 2D 画布：scene（画面）与 glow（只画发光体：霓虹、车灯、透过光文字）。
// 辉光金字塔（1/2、1/4、1/8、1/16）在 2D 画布上做（缩小 + 模糊），合成在 ThreeCanvas 里的一个全屏着色器上做。

/** 后期参数（CelFrame 的 post 属性、镜头函数的返回值都可以覆盖其中几项） */
export type PostParams = {
  /** 发光层辉光强度（默认 .85） */ bloom: number;
  /** 最宽两级辉光染成橙红的晕染（halation，默认 .22） */ halo: number;
  /** 画面层参与辉光的亮度阈值（默认 .9，只有接近白的地方才发光） */ thr: number;
  /** 画面层参与辉光的强度（默认 .12，弱） */ sk: number;
  /** 亮度通道的轻微柔化（默认 .2） */ soft: number;
  /** 饱和度（默认 1.05） */ sat: number;
  /** 暗部抬升到 shadowTint 的比例（默认 .04） */ lift: number;
  /** S 曲线对比度（默认 .15） */ contrast: number;
  /** 整体亮度逐帧轻微闪烁（默认 .01） */ flick: number;
  /** 曝光倍率（默认 1.06） */ expo: number;
  /** 褪色（默认 .03） */ fade: number;
  /** 扫描线强度（3 px 周期，默认 .18） */ scan: number;
  /** RGB 竖条光栅（默认 .06） */ grille: number;
  /** 色度水平糊开的宽度（px，默认 7） */ bleed: number;
  /** 红色色度右移（px，默认 2） */ rshift: number;
  /** 荧光辉光（默认 .35） */ glow: number;
  /** 四角压暗（默认 .28） */ corner: number;
  /** 信号噪声（默认 .018） */ noiseA: number;
  /** CRT 开机进度 0→1（1 = 正常画面） */ power: number;
  /** 磁带跟踪噪声强度 0→1（0 = 没有） */ track: number;
  /** 整体色调乘色 */ tint: [number, number, number];
  /** 暗部抬升的颜色 */ shadowTint: [number, number, number];
};

// CRT 克制版：扫描线 3px/.18、光栅 .06、色度渗色 7px + 红右移 2px、荧光辉光 .35、四角压暗
export const POST_DEFAULTS: PostParams = {
  bloom: .85, halo: .22, thr: .9, sk: .12, soft: .2, sat: 1.05, lift: .04, contrast: .15, flick: .01, expo: 1.06, fade: .03,
  scan: .18, grille: .06, bleed: 7, rshift: 2, glow: .35, corner: .28, noiseA: .018, power: 1, track: 0,
  tint: [1.0, .985, .97], shadowTint: [.16, .08, .22],
};

/** 关掉全部后期（调试用：只看赛璐璐和背景本身） */
export const POST_RAW: Partial<PostParams> = {
  bloom: 0, halo: 0, soft: 0, flick: 0, lift: 0, contrast: 0, fade: 0, sat: 1, tint: [1, 1, 1], scan: 0, grille: 0, bleed: 1, rshift: 0,
  glow: 0, corner: 0, noiseA: 0, power: 1, track: 0, expo: 1, sk: 0,
};

export const VERT = /* glsl */ `
in vec3 position; in vec2 uv; out vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const FRAG = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D scene, b1, b2, b3, b4, subs; uniform vec2 res; uniform float frame, bloom, halo, soft, sat, lift, contrast, flick, expo, fade;
uniform float scan, grille, bleed, rshift, glow, corner, noiseA, power, track, hasSubs;
uniform vec3 tint, shadowTint;
float h1(float n){ return fract(sin(n*127.1+311.7)*43758.5453); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
vec3 rgb2yc(vec3 c){ float Y = dot(c, vec3(.299,.587,.114)); return vec3(Y, (c.b-Y)*.564, (c.r-Y)*.713); }
vec3 yc2rgb(vec3 y){ return vec3(y.x+1.403*y.z, y.x-.344*y.y-.714*y.z, y.x+1.773*y.y); }
// 录像带信号：亮度清晰，色度水平糊开（色度带宽只有亮度的几分之一），红色略右移
vec3 samp(vec2 q){
  vec2 s = 1.0/res;
  vec3 c0 = texture(scene, q).rgb;
  vec3 bl = (texture(scene,q+s*vec2(1,0)).rgb + texture(scene,q-s*vec2(1,0)).rgb + texture(scene,q+s*vec2(0,1)).rgb + texture(scene,q-s*vec2(0,1)).rgb)*.25;
  float Y = rgb2yc(mix(c0, bl, soft)).x;
  float cb = 0.0, cr = 0.0; float n = 0.0;
  for (int i = -4; i <= 4; i++) { float fi = float(i); if (abs(fi) > bleed*.5) continue;
    cb += rgb2yc(texture(scene, q + s*vec2(fi, 0)).rgb).y;
    cr += rgb2yc(texture(scene, q + s*vec2(fi - rshift, 0)).rgb).z; n += 1.0; }
  return yc2rgb(vec3(Y, cb/n, cr/n));
}
void main(){
  vec2 uv = vUv; vec2 q = uv;
  // CRT 开机：先是一个亮点横向拉成一条线，再纵向展开
  float pw = power, sy = 1.0, sx = 1.0, boost = 0.0;
  if (pw < 1.0) { sx = smoothstep(0.0, .3, pw); sy = max(.003, smoothstep(.3, 1.0, pw)); boost = pow(1.0-sy, 3.0); }
  q = vec2(.5 + (q.x-.5)/max(sx,.001), .5 + (q.y-.5)/sy);
  // 磁带跟踪噪声：逐行横向撕裂 + 一条滚动噪声带 + 底部磁头切换条
  float band = 0.0;
  if (track > 0.0) {
    float by = fract(h1(floor(frame)) * .7 + .15);
    band = smoothstep(.07, .0, abs(uv.y - by));
    float line = floor(uv.y * res.y / 2.0);
    q.x += (h1(line*.13 + frame*7.1) - .5) * .012 * track * (1.0 + band * 5.0);
    q.x += band * track * .03 * sin(frame * 3.0);
    q.y += (h1(frame*1.3) - .5) * .012 * track;
    if (uv.y < .05) q.x += .03 * track * (h1(floor(uv.y*res.y) + frame) - .3);
  }
  vec3 c = samp(q) * expo;
  vec3 B = texture(b1,q).rgb*.55 + texture(b2,q).rgb*.6 + texture(b3,q).rgb*.5 + texture(b4,q).rgb*.4;
  vec3 Hh = (texture(b3,q).rgb + texture(b4,q).rgb*1.3) * vec3(1.0,.32,.16);
  c += B * bloom + Hh * halo;
  c = clamp(c, 0.0, 1.0);
  float l = dot(c, vec3(.299,.587,.114));
  c = clamp(mix(vec3(l), c, sat), 0.0, 1.0);
  c = mix(c, c*c*(3.0-2.0*c), contrast);
  c = c * tint;
  c = c*(1.0-lift) + lift*shadowTint;
  c = mix(c, vec3(dot(c,vec3(.33))), fade);
  // 字幕：录在带子上的一部分，所以也吃扫描线和光栅（但不吃调色）
  if (hasSubs > 0.5) { vec4 sb = texture(subs, q); c = mix(c, sb.rgb, sb.a); }
  // 荧光辉光（亮处向周围溢出）
  vec3 gb = texture(b1,q).rgb*.6 + texture(b2,q).rgb*.4;
  c += glow * max(gb - .15, 0.0);
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) c = vec3(0);
  // 信号噪声 + 跟踪噪声带
  vec2 P = uv*res;
  c += (h2(P + frame*17.0) - .5) * noiseA;
  if (track > 0.0) { float nz = h2(vec2(floor(P.x/3.0), floor(P.y/2.0)) + frame*31.0); c = mix(c, vec3(nz), band * .75 * track); c = mix(c, vec3(dot(c, vec3(.33))), band*.5*track); }
  // 扫描线：3px 周期，亮处暗缝变窄
  float L = dot(clamp(c,0.,1.), vec3(.3,.59,.11));
  float ph = .5 - .5*cos(6.2831853 * (P.y) / 3.0);
  c *= 1.0 - scan * ph * (1.0 - .6*L);
  // 光栅：RGB 竖条
  int gx = int(mod(floor(P.x), 3.0));
  vec3 m = vec3(1.0 - grille); if (gx == 0) m.r = 1.0 + grille*2.0; else if (gx == 1) m.g = 1.0 + grille*2.0; else m.b = 1.0 + grille*2.0;
  c *= m;
  // 四角压暗（不做曲面黑边）
  vec2 u2 = (uv - .5) * 2.0;
  c *= 1.0 - corner * (u2.x*u2.x*u2.y*u2.y*2.0 + .25*(u2.x*u2.x + u2.y*u2.y));
  c *= 1.0 + (h1(frame*.73)-.5)*flick;
  c = c * (1.0 + boost * 1.5) + boost * vec3(.85, .9, 1.0) * smoothstep(.006, 0.0, abs(uv.y-.5)) * step(abs(uv.x-.5), sx*.5);
  o = vec4(clamp(c,0.,1.),1);
}`;

// —— 2D 辉光金字塔 ——
export type BloomLevels = { c: HTMLCanvasElement; g: CanvasRenderingContext2D }[];
export function makeBloom(W: number, H: number): BloomLevels {
  return [2, 4, 8, 16].map((d) => {
    const c = document.createElement("canvas");
    c.width = Math.ceil(W / d); c.height = Math.ceil(H / d);
    return { c, g: c.getContext("2d") };
  });
}
/** 第一级 = 发光层 + 画面层里接近白的部分（阈值 thr，强度 sk），之后每级缩小一半再模糊（≈ 原版 9 抽头、1.5 px 步长的高斯） */
export function renderBloom(L: BloomLevels, scene: HTMLCanvasElement, glow: HTMLCanvasElement, o: PostParams) {
  L.forEach((lv, i) => {
    const { g, c } = lv;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    g.filter = "none"; g.fillStyle = "#000"; g.fillRect(0, 0, c.width, c.height);
    g.filter = "blur(2.4px)";
    if (i === 0) {
      g.drawImage(glow, 0, 0, c.width, c.height);
      if (o.sk > 0) {
        // brightness·contrast 组合近似 smoothstep(thr, thr+.25, L)：thr 以下为 0
        const k = 5, b = (0.5 - 0.5 / k) / Math.max(0.05, o.thr);
        g.globalCompositeOperation = "lighter"; g.globalAlpha = Math.min(1, o.sk * 2.2);
        g.filter = `brightness(${b.toFixed(3)}) contrast(${k}) blur(2.4px)`;
        g.drawImage(scene, 0, 0, c.width, c.height);
      }
    } else {
      g.drawImage(L[i - 1].c, 0, 0, c.width, c.height);
    }
    g.filter = "none"; g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
  });
}
