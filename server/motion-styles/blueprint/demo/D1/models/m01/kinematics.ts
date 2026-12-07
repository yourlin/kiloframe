// m01 专用的运动：曲柄连杆（这台模型的尺寸写在 model.js 里，这里照抄）。
// 输出是 pose.transforms，叠加在拆解位置之上；曲轴转角 th（弧度）按帧算。
import type { BlueprintPose, Vec3 } from "../../../../kit/blueprint";

const CYL_X = [-0.135, -0.045, 0.045, 0.135];
const THROW = 0.04;
const ROD_LEN = 0.15;
const PIN_UP = [true, false, false, true]; // 1、4 缸上止点

export function crankTransforms(th: number): NonNullable<BlueprintPose["transforms"]> {
  const out: NonNullable<BlueprintPose["transforms"]> = {
    crankshaft: { rotation: [th, 0, 0] },
    flywheel: { rotation: [th, 0, 0] },
    "camshaft-intake": { rotation: [th / 2, 0, 0] },
    "camshaft-exhaust": { rotation: [th / 2, 0, 0] },
  };
  CYL_X.forEach((_, i) => {
    const s = PIN_UP[i] ? 1 : -1;
    const yc = s * THROW * Math.cos(th);
    const zc = s * THROW * Math.sin(th);
    const yp = yc + Math.sqrt(ROD_LEN * ROD_LEN - zc * zc); // 活塞销相对曲轴中心的高度
    const phi = Math.asin(-zc / ROD_LEN); // 连杆摆角
    const restPin = s * THROW + ROD_LEN;
    out[`piston-${i + 1}`] = { offset: [0, yp - restPin, 0] as Vec3, rotation: [phi, 0, 0] };
    out[`piston-${i + 1}-crown`] = { rotation: [-phi, 0, 0] }; // 活塞顶不跟着连杆歪
    out[`rod-cap-${i + 1}`] = { offset: [0, yc - s * THROW, zc] as Vec3, rotation: [phi, 0, 0] };
  });
  return out;
}
