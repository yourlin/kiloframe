// GL 合成：纸（两级斑驳 + 纤维）× 淡彩（按到达场洇开，前沿积色，颗粒）× 墨线（按笔顺出现）。
import { Arrival } from "./arrival";
import { Page } from "./page";

const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`;
const FS = `#version 300 es
precision highp float;
uniform vec2 uRes, uWorld; uniform vec3 uCam; uniform float uRot, uT, uUnit; uniform vec4 uWin;
uniform sampler2D uColor, uInk, uTime, uArr;
out vec4 o;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p), u=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),u.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float a=0., w=.5; for(int i=0;i<4;i++){ a+=w*n(p); p*=2.03; w*=.5; } return a/.9375; }
void main(){
  vec2 sp = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) - uRes*.5;
  float c = cos(uRot), s = sin(uRot);
  vec2 w = uCam.xy + mat2(c,-s,s,c) * sp / (uCam.z * uUnit);
  vec2 uv = w / uWorld;
  float m = fbm(w*.0011) * .6 + fbm(w*.0062 + 9.) * .4;
  vec3 paper = vec3(.961,.933,.871) * (1. - .045 * (m - .45));
  paper *= 1. - .018 * smoothstep(.55, .9, n(w * vec2(.9, .05) + 3.));
  vec3 col = texture(uColor, uv).rgb;
  float T = texture(uArr, uv).r;
  float jn = (fbm(w*.0032 + 3.1) - .5) * .7 + (fbm(w*.021 + 7.) - .5) * .22 + (n(w*.09) - .5) * .06;
  float dt = uT - (T + jn);
  float rev = smoothstep(0., .16, dt);
  float front = exp(-pow((dt - .07) / .08, 2.));
  float wet = step(0., dt) * exp(-max(dt, 0.) / .55);
  vec3 pig = (1. - col) * rev * (1. + .7 * front + .12 * wet);
  float g = fbm(w * .21 + 1.7);
  pig *= .82 + .36 * g;
  vec3 outc = paper * (1. - clamp(pig, 0., 1.));
  vec2 ink = texture(uInk, uv).rg; vec2 tm = texture(uTime, uv).rg * 255.;
  float nowA = 1. + clamp((uT - uWin.x) / uWin.y, 0., 1.) * 253.;
  float nowB = 1. + clamp((uT - uWin.z) / uWin.w, 0., 1.) * 253.;
  float cov = ink.r * clamp(nowA - tm.r + 1., 0., 1.) + ink.g * clamp(nowB - tm.g + 1., 0., 1.);
  outc *= mix(vec3(1.), vec3(.169,.145,.125), clamp(cov, 0., 1.) * .96);
  if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) outc = paper;
  o = vec4(outc, 1.);
}`;

export type Cam = {
  /** 镜头中心（页面像素） */
  cx: number;
  cy: number;
  /** 缩放：1 = 1080p 画面上 1 页面像素 = 1 屏幕像素（竖屏按宽 1080 算），整页 = 1920 / W */
  z: number;
  /** 镜头滚转（弧度），甩镜头时 ±0.025 */
  rot?: number;
};
export type Compositor = (cam: Cam, t: number) => void;

export function compositor(canvas: HTMLCanvasElement, page: Page, arr: Arrival, unit: number): Compositor | null {
  const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false });
  if (!gl) return null;
  const sh = (t: number, src: string) => {
    const s = gl.createShader(t) as WebGLShader;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    return s;
  };
  const pr = gl.createProgram() as WebGLProgram;
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(pr);
  gl.useProgram(pr);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  const tex = (unit: number, name: string, up: () => void, mip: boolean) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    up();
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(pr, name), unit);
  };
  const { W, H } = page;
  tex(0, "uColor", () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, page.color), true);
  tex(1, "uInk", () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, page.ink), true);
  tex(2, "uTime", () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, page.time), false);
  tex(3, "uArr", () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, arr.gw, arr.gh, 0, gl.RED, gl.FLOAT, arr.F), false);
  const U = (k: string) => gl.getUniformLocation(pr, k);
  gl.uniform2f(U("uRes"), canvas.width, canvas.height);
  gl.uniform2f(U("uWorld"), W, H);
  gl.uniform1f(U("uUnit"), unit);
  const [wa, wb] = page.windows;
  gl.uniform4f(U("uWin"), wa[0], wa[1], wb[0], wb[1]);
  gl.viewport(0, 0, canvas.width, canvas.height);
  return ({ cx, cy, z, rot = 0 }, t) => {
    gl.uniform3f(U("uCam"), cx, cy, z);
    gl.uniform1f(U("uRot"), rot);
    gl.uniform1f(U("uT"), t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.finish();
  };
}
