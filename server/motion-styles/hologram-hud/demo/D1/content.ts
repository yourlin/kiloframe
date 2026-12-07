// 示范片的文案和参数（三个示范镜头共用）
export const PRODUCT = { product: "VOLT", code: "CE-01  ·  CITY E-BIKE", tagline: "Stripped to what matters." };
export const SPECS = [
  { part: "battery", label: "Battery range", value: "80", unit: "km", detail: "540 Wh · hidden in the down tube" },
  { part: "motor", label: "Rear hub motor", value: "250", unit: "W", detail: "45 Nm · sealed, silent" },
  { part: "brakes", label: "Hydraulic disc", value: "160", unit: "mm", detail: "Two-piston · all-weather" },
];
export const HUE = 188, ACCENT = 38;
export const TL_TEXT = "VOLT CE-01  //  SPEC SCAN";
/** 侧栏芯片的纵向位置（横屏）：y = 470 + i·step，step = min(112, 410/(n-1))，乘 u */
export const railY = (i: number, n: number, u: number) => (470 + i * Math.min(112, 410 / Math.max(1, n - 1))) * u;
