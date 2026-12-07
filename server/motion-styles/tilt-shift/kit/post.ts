// 移轴后期的着色器：CoC（物理景深与屏幕"清晰带"混合）→ 螺旋采样 gather（远样本不糊到近处清晰物体上）+ 辉光 → 调色（饱和/对比/暖高光/暗角）→ Neutral 色调映射 → sRGB。
import * as THREE from "three";

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

export function makeCocMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      tColor: { value: null }, tDepth: { value: null }, srcRes: { value: new THREE.Vector2(3840, 2160) },
      focus: { value: 100 }, aper: { value: 5000 }, maxCoc: { value: 30 }, near: { value: 1 }, far: { value: 12000 },
      bandY: { value: 0.5 }, bandW: { value: 0.055 }, bandAmp: { value: 30 }, bandMix: { value: 0.55 }, bandTilt: { value: 0 }, bandPow: { value: 1.2 },
    },
    vertexShader: VS,
    fragmentShader: `
    #include <packing>
    varying vec2 vUv; uniform sampler2D tColor, tDepth; uniform vec2 srcRes;
    uniform float focus, aper, maxCoc, near, far, bandY, bandW, bandAmp, bandMix, bandTilt, bandPow;
    float cocAt(vec2 uv){ float d = texture2D(tDepth, uv).x; float z = -perspectiveDepthToViewZ(d, near, far); return aper * (1.0/focus - 1.0/z); }
    void main(){
      vec2 h = .5 / srcRes;
      float cp = .25 * (cocAt(vUv + vec2(-h.x,-h.y)) + cocAt(vUv + vec2(h.x,-h.y)) + cocAt(vUv + vec2(-h.x,h.y)) + cocAt(vUv + vec2(h.x,h.y)));
      float y = vUv.y + bandTilt * (vUv.x - .5);
      float dy = y - bandY;
      float cb = sign(dy) * bandAmp * pow(max(0., abs(dy) - bandW) / .5, bandPow);
      float c = clamp(mix(cp, cb, bandMix), -maxCoc, maxCoc);
      gl_FragColor = vec4(texture2D(tColor, vUv).rgb, c);
    }`,
    depthTest: false, depthWrite: false,
  });
}

export function makeFinalMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      tIn: { value: null }, res: { value: new THREE.Vector2(1920, 1080) }, maxCoc: { value: 30 }, taps: { value: 96 },
      bloom: { value: 0.22 }, bloomR: { value: 40 }, bloomThr: { value: 1.1 },
      expo: { value: 1 }, vig: { value: 0.3 }, warm: { value: 0.38 }, contrast: { value: 0.42 }, sat: { value: 1.55 }, lift: { value: 0 }, fade: { value: 1 },
    },
    vertexShader: VS,
    fragmentShader: `
    varying vec2 vUv; uniform sampler2D tIn; uniform vec2 res; uniform float maxCoc, taps, bloom, bloomR, bloomThr, expo, vig, warm, contrast, sat, lift, fade;
    float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    vec3 neutral(vec3 color){
      const float sc = 0.76; const float desat = 0.15;
      float x = min(color.r, min(color.g, color.b)); float off = x < 0.08 ? x - 6.25 * x * x : 0.04; color -= off;
      float peak = max(color.r, max(color.g, color.b)); if (peak < sc) return color;
      const float d = 1. - sc; float np = 1. - d * d / (peak + d - sc); color *= np / peak;
      float g = 1. - 1. / (desat * (peak - np) + 1.); return mix(color, vec3(np), g);
    }
    vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1./2.4)) - .055, step(.0031308, c)); }
    void main(){
      vec4 c0 = texture2D(tIn, vUv); float a0 = abs(c0.a);
      vec3 col = c0.rgb;
      float rot = h12(gl_FragCoord.xy) * 6.2832;
      if (maxCoc >= .5) {
        vec3 acc = c0.rgb / (a0*a0 + 1.); float wsum = 1. / (a0*a0 + 1.);
        for (int i = 0; i < 160; i++) {
          if (float(i) >= taps) break;
          float r = maxCoc * sqrt((float(i) + .5) / taps);
          float th = float(i) * 2.39996 + rot;
          vec4 s = texture2D(tIn, vUv + vec2(cos(th), sin(th)) * r / res);
          float sa = abs(s.a);
          if (s.a > c0.a) sa = min(sa, max(a0, 0.));
          float w = smoothstep(r - 1.5, r + .5, sa) / (sa*sa + 1.);
          acc += s.rgb * w; wsum += w;
        }
        col = acc / wsum;
      }
      if (bloom > 0.) {
        vec3 b = vec3(0.);
        // 两圈：近处一圈 bloomR、远处一圈 3×bloomR（近似 UnrealBloom 的多级模糊）
        for (int i = 0; i < 48; i++) {
          float fi = float(i);
          float r = (i < 24 ? bloomR : bloomR * 3.) * sqrt((mod(fi, 24.) + .5) / 24.);
          float th = fi * 2.39996 + rot;
          vec3 s = texture2D(tIn, vUv + vec2(cos(th), sin(th)) * r / res).rgb;
          b += max(s - bloomThr, 0.) * (i < 24 ? 1. : .6);
        }
        col += b / 38. * bloom * 4.;
      }
      col = max(col, 0.) * expo;
      vec2 d = vUv - .5; d.x *= 1.3; float v = 1. - vig * smoothstep(.2, .9, length(d));
      col *= v * fade; col *= mix(vec3(1.), vec3(1.07, 1., .88), warm);
      float l = dot(col, vec3(.2126, .7152, .0722)); col = max(mix(vec3(l), col, sat), 0.);
      col = col * (1. + contrast) / (1. + contrast * col / (col + .5));
      col += lift * (1. - col) * .06;
      gl_FragColor = vec4(toSRGB(clamp(neutral(col), 0., 1.)), 1.);
    }`,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
}
