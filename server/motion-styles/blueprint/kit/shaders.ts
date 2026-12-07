// 着色器：蓝图平涂（带画出扫描、高亮剖面线）、外轮廓描边、折边线画出、晒图纸。
// 所有 uniform 都由镜头每帧写入，着色器自己不随时间变化（没有 time uniform）。
import * as THREE from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";

/** 全模型共用的画出参数：uDraw 线稿进度、uFill 平涂进度、扫描方向和范围（世界坐标） */
export type SweepUniforms = {
  uDraw: { value: number };
  uFill: { value: number };
  uSweepAxis: { value: THREE.Vector3 };
  uSweepRange: { value: THREE.Vector2 };
};
export const makeSweepUniforms = (): SweepUniforms => ({
  uDraw: { value: 1 },
  uFill: { value: 1 },
  uSweepAxis: { value: new THREE.Vector3(1, 0, 0) },
  uSweepRange: { value: new THREE.Vector2(-1, 1) },
});

const srgb = (hex: string) => {
  const c = new THREE.Color(hex);
  const o = c.getRGB({ r: 0, g: 0, b: 0 } as THREE.RGB, THREE.SRGBColorSpace);
  return new THREE.Vector3(o.r, o.g, o.b);
};

const SWEEP_VS = /* glsl */ `
  uniform vec3 uSweepAxis; uniform vec2 uSweepRange;
  varying float vSweep;
  float bpSweep(vec3 w) { return (dot(w, uSweepAxis) - uSweepRange.x) / max(1e-5, uSweepRange.y - uSweepRange.x); }
`;

/** 平涂：颜色按 sRGB 直接输出（和纸、调色板一致）；高亮 = 提亮 + 45° 剖面线 */
export const makeFillMaterial = (hex: string, hiHex: string, lineHex: string, sweep: SweepUniforms) =>
  new THREE.ShaderMaterial({
    uniforms: {
      ...sweep,
      uColor: { value: srgb(hex) },
      uHi: { value: srgb(hiHex) },
      uLine: { value: srgb(lineHex) },
      uHigh: { value: 0 },
      uOpacity: { value: 1 },
      uShade: { value: 0.22 },
      uHatchSpacing: { value: 11 },
      uPx: { value: 1 },
    },
    vertexShader: /* glsl */ `
      ${SWEEP_VS}
      varying vec3 vN;
      void main() {
        vec4 p = vec4(position, 1.0);
        vec3 n = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
          n = mat3(instanceMatrix) * n;
        #endif
        vec4 w = modelMatrix * p;
        vSweep = bpSweep(w.xyz);
        vN = normalize(normalMatrix * n);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor, uHi, uLine;
      uniform float uHigh, uOpacity, uShade, uHatchSpacing, uPx, uFill;
      varying float vSweep; varying vec3 vN;
      void main() {
        float front = uFill * 1.12 - 0.06;          // 扫描前沿
        if (uFill < 0.9999 && vSweep > front) discard;
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        float ndl = dot(n, normalize(vec3(-0.35, 0.65, 0.68)));
        vec3 c = mix(uColor, uHi, uHigh * 0.55);
        c *= 1.0 + uShade * (ndl - 0.35) * 0.5;
        // 高亮：屏幕空间 45° 细线（剖面线），间距按像素
        float sp = uHatchSpacing * uPx;
        float d = mod(gl_FragCoord.x + gl_FragCoord.y, sp);
        float hl = 1.0 - smoothstep(0.5 * uPx, 1.4 * uPx, abs(d - sp * 0.5));
        c = mix(c, uLine, hl * uHigh * 0.55);
        // 扫描前沿的曝光亮带（像晒图时光扫过）
        float band = uFill < 0.9999 ? smoothstep(front - 0.07, front, vSweep) : 0.0;
        c = mix(c, uLine, band * 0.45);
        gl_FragColor = vec4(c, uOpacity);
      }`,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    side: THREE.DoubleSide,
  });

/** 外轮廓：沿法线外扩、只画背面（inverted hull）。只给封闭实体用 */
export const makeHullMaterial = (lineHex: string, width: number, sweep: SweepUniforms) =>
  new THREE.ShaderMaterial({
    uniforms: {
      ...sweep,
      uColor: { value: srgb(lineHex) },
      uWidth: { value: width },
      uOpacity: { value: 1 },
    },
    vertexShader: /* glsl */ `
      ${SWEEP_VS}
      uniform float uWidth;
      void main() {
        vec4 p = vec4(position + normalize(normal) * uWidth, 1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        vec4 w = modelMatrix * p;
        vSweep = bpSweep(w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity, uFill;
      varying float vSweep;
      void main() {
        if (uFill < 0.9999 && vSweep > uFill * 1.12 - 0.06) discard;
        gl_FragColor = vec4(uColor, uOpacity);
      }`,
    side: THREE.BackSide,
  });

/**
 * 折边线（LineMaterial，线宽按像素）。加了"画出"：每条线段从起点长到终点，
 * 线段开始的时间按它在扫描方向上的位置错开（制图顺序：从一侧画到另一侧）。
 */
export const makeEdgeMaterial = (lineHex: string, width: number, opacity: number, sweep: SweepUniforms) => {
  const m = new LineMaterial({
    color: new THREE.Color(lineHex).getHex(),
    linewidth: width,
    worldUnits: false,
    transparent: true,
    opacity,
    depthWrite: false,
    dashed: false,
  });
  m.toneMapped = false;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uDraw = sweep.uDraw;
    shader.uniforms.uSweepAxis = sweep.uSweepAxis;
    shader.uniforms.uSweepRange = sweep.uSweepRange;
    shader.vertexShader = shader.vertexShader
      .replace(
        "uniform vec2 resolution;",
        "uniform vec2 resolution;\nuniform vec3 uSweepAxis; uniform vec2 uSweepRange; varying float vT; varying float vDelay;",
      )
      .replace(
        "void main() {",
        `void main() {
          vT = clamp(position.y, 0.0, 1.0);
          vec3 bpWs = (modelMatrix * vec4(instanceStart, 1.0)).xyz;
          vDelay = clamp((dot(bpWs, uSweepAxis) - uSweepRange.x) / max(1e-5, uSweepRange.y - uSweepRange.x), 0.0, 1.0);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("uniform float linewidth;", "uniform float linewidth;\nuniform float uDraw; varying float vT; varying float vDelay;")
      .replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
         if (uDraw < 0.9999) {
           float bpLp = clamp((uDraw - vDelay * 0.6) / 0.4, 0.0, 1.0);
           if (vT > bpLp) discard;
         }`,
      );
  };
  return m;
};

/** 晒图纸：在"纸面坐标"里程序生成（任意缩放都清晰）。移植自原画风的纸张着色器 */
export const makePaperMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: {
      uRes: { value: new THREE.Vector2(1920, 1080) },
      uView: { value: new THREE.Vector3(1600, 1100, 0.8) }, // 画面中心对应的纸面坐标 x、y，缩放
      uSheet: { value: new THREE.Vector2(3200, 2200) },
      uSeed: { value: 3 },
      uGrid: { value: 0 }, // 纸面制图格的强度（0 = 不画）
      uVignette: { value: 0.22 },
    },
    vertexShader: /* glsl */ `
      void main() { gl_Position = vec4(position.xy, 0.9999, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec2 uRes, uSheet; uniform vec3 uView; uniform float uSeed, uGrid, uVignette;
      float h21(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031 + uSeed*.0173); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f);
        return mix(mix(h21(i),h21(i+vec2(1,0)),u.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),u.x), u.y); }
      float fbm(vec2 p){ float s = 0., a = .5; for(int i=0;i<5;i++){ s += a*vn(p); p = p*2.03 + 17.1; a *= .5; } return s; }
      vec3 paper(vec2 p){
        float n1 = fbm(p/760.), n2 = fbm(vec2(p.x/1500., p.y/70.) + 3.), n3 = fbm(p/190. + 9.);
        vec3 dark = vec3(.094,.200,.420), light = vec3(.165,.345,.650);
        float m = clamp(.10 + .95*(n1-.25) + .22*(n2-.5) + .14*(n3-.5) + .18*(p.x/uSheet.x), 0., 1.);
        vec3 c = mix(dark, light, m);
        float fib = vn(p*.55)*.5 + vn(p*1.7)*.5;
        c *= .955 + .075*fib;
        float fl = smoothstep(.93, 1., vn(vec2(p.x*.02 + p.y*.07, p.y*.9 - p.x*.3)*.35));
        c = mix(c, c*1.12 + .02, fl*.35);
        // 折痕：十字折
        float fx = p.x - uSheet.x*.5 - 6.*(vn(vec2(p.y*.01, 2.))-.5), fy = p.y - uSheet.y*.5 - 6.*(vn(vec2(p.x*.01, 5.))-.5);
        float cx = exp(-fx*fx/18.), cy = exp(-fy*fy/18.);
        float sx = smoothstep(-14., 0., fx) - smoothstep(0., 14., fx);
        c *= 1. + .06*sign(fx)*(1.-abs(sx))*exp(-fx*fx/260.) + .05*sign(fy)*exp(-fy*fy/260.);
        float wear = (cx + cy)*smoothstep(.45, .8, fbm(p/9.));
        c = mix(c, vec3(.55,.66,.82), clamp(wear*.55, 0., .6));
        // 小污点
        float sp = smoothstep(.985, 1., vn(p/14. + 40.));
        c *= 1. - .18*sp;
        // 可选：极淡的制图格（每 100 纸面单位一格，每 5 格一条稍重的线）
        if (uGrid > 0.) {
          vec2 g = abs(fract(p/100. - .5) - .5)*100.;
          vec2 G = abs(fract(p/500. - .5) - .5)*500.;
          float px = 1./uView.z;
          float gl = max(1. - smoothstep(.0, 1.2*px, min(g.x, g.y)), 0.);
          float Gl = max(1. - smoothstep(.0, 1.6*px, min(G.x, G.y)), 0.);
          c = mix(c, vec3(.905,.940,.975), uGrid*(gl*.05 + Gl*.07));
        }
        return c;
      }
      void main(){
        vec2 s = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uRes * vec2(1920., 1080.);
        vec2 p = (s - vec2(960., 540.)) / uView.z + uView.xy;
        vec3 col = paper(p);
        vec2 q = s / vec2(1920., 1080.) - .5;
        col *= 1. - uVignette*dot(q, q)*2.2;
        gl_FragColor = vec4(col, 1.);
      }`,
    depthTest: false,
    depthWrite: false,
  });
