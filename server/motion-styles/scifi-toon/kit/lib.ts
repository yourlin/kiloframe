// 基础数学：插值、缓动、带种子的伪随机和一维值噪声（画面只由帧决定，随机数都用 hash）
export const TAU = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** t 在 [a, b] 里的进度 0..1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
/** smoothstep */
export const ss = (x: number) => { const u = clamp(x); return u * u * (3 - 2 * u); };
/** easeOutCubic */
export const eo = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
/** easeInCubic */
export const ei = (x: number) => Math.pow(clamp(x), 3);
/** easeInOutCubic */
export const eio = (x: number) => { const u = clamp(x); return u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; };
/** easeOutBack：s=1.7 过冲约 10%（传送门弹开、标签弹出） */
export const back = (x: number, s = 1.7) => { const u = clamp(x) - 1; return 1 + (s + 1) * u * u * u + s * u * u; };
/** 衰减弹簧 0→1（k 角频率，d 阻尼） */
export const spring = (t: number, k = 7, d = .45) => t <= 0 ? 0 : 1 - Math.exp(-d * k * t) * Math.cos(k * t);
/** 确定性伪随机 0..1 */
export const hash = (x: number) => { const s = Math.sin(x * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
/** 一维值噪声 0..1（平滑插值） */
export const vnoise = (x: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash(i), hash(i + 1), u); };
/** 12 fps 步进的时间（角色"一拍二"） */
export const ANIM_FPS = 12;
export const q = (t: number) => Math.floor(t * ANIM_FPS + 1e-6) / ANIM_FPS;
