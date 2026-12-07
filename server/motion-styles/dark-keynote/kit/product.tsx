// 产品主窗口（主角界面）：72px 标题栏（品牌标志 + 产品名 + 分段标签 + 强调色按钮）、360px 侧栏、56px 状态栏、内容区。
// 每个部件都能单独收走（一拍收一件），也能整体做光扫揭幕和转身。尺寸是 1920×1080 的窗口内坐标，外面用 Turn / CamLayer 缩放。
import React from "react";
import { PAL, monoStyle } from "./theme";
import { eo, ei } from "./motion";
import { BrandMark, Panel } from "./Surface";
import { AccentPill, SegTabs, StatusDot } from "./ui";

export const PRODUCT_WIN = { w: 1920, h: 1080, bar: 72, side: 360, status: 56, r: 26 } as const;

export type ProductWindowProps = {
  /** 产品名 */
  name: string;
  /** 标题栏分段标签 */
  tabs?: string[];
  /** 强调色按钮文字（产品的动作），null 不画 */
  action?: string | null;
  /** 侧栏内容（相对侧栏定位，宽 360） */
  sidebar?: React.ReactNode;
  /** 状态栏左边的文字（等宽），前面有强调色状态点 */
  status?: string;
  /** 状态栏右边 */
  statusRight?: string;
  /** 0~1 出现进度（标题栏从上、侧栏从左、状态栏从下滑进，0.45 秒） */
  appear?: number;
  /** 收走进度 [侧栏, 状态栏, 标题栏]，每个 0~1（用 retract() 一拍一件） */
  out?: [number, number, number];
  /** 标志里的光标亮度（眨眼） */
  markOn?: number;
  /** 内容区（相对整窗坐标） */
  children?: React.ReactNode;
};
/** 产品窗口（1920×1080 窗口坐标，左上为 0,0） */
export const ProductWindow: React.FC<ProductWindowProps> = ({ name, tabs = [], action = null, sidebar, status = "", statusRight = "", appear = 1, out = [0, 0, 0], markOn = 1, children }) => {
  const { w, h, bar, side, status: sh, r } = PRODUCT_WIN;
  const ap = eo(appear);
  const sx = -side * (1 - ap) - side * ei(out[0]);
  const by = -bar * (1 - ap) - bar * ei(out[2]);
  const sy = sh * (1 - ap) + sh * ei(out[1]);
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: w, height: h }}>
      <Panel x={0} y={0} w={w} h={h} r={r} fill="#10131A" stroke="rgba(255,255,255,0.07)" style={{ background: "linear-gradient(180deg, #12151D 0%, #0D0F15 100%)", boxShadow: "0 40px 120px rgba(0,0,0,0.6)" }}>
        {children}
        {/* 侧栏 */}
        <div style={{ position: "absolute", left: sx, top: bar, width: side, height: h - bar - sh, background: "rgba(255,255,255,0.018)", borderRight: `1px solid ${PAL.line}` }}>{sidebar}</div>
        {/* 标题栏 */}
        <div style={{ position: "absolute", left: 0, top: by, width: w, height: bar, background: "#151923", borderBottom: `1px solid ${PAL.line}` }}>
          <BrandMark x={44} y={bar / 2} s={36} on={markOn} />
          <div style={{ position: "absolute", left: 76, top: 0, height: bar, lineHeight: `${bar}px`, fontSize: 22, fontWeight: 600, color: PAL.text }}>{name}</div>
          {tabs.length ? <SegTabs x={w / 2 - 190} y={bar / 2 - 22} items={tabs} active={0} /> : null}
          {action ? <AccentPill x={w - 170} y={bar / 2 - 19} w={138} h={38} text={action} /> : null}
        </div>
        {/* 状态栏 */}
        <div style={{ position: "absolute", left: 0, top: h - sh + sy, width: w, height: sh, background: "#10131A", borderTop: `1px solid ${PAL.line}` }}>
          <StatusDot x={40} y={sh / 2} />
          <div style={{ position: "absolute", left: 58, top: 0, height: sh, lineHeight: `${sh}px`, ...monoStyle(17, 500, 0.02), textTransform: "none", color: PAL.dim, whiteSpace: "nowrap" }}>{status}</div>
          <div style={{ position: "absolute", right: 36, top: 0, height: sh, lineHeight: `${sh}px`, ...monoStyle(17, 500, 0.02), textTransform: "none", color: PAL.mute }}>{statusRight}</div>
        </div>
      </Panel>
    </div>
  );
};

/** 侧栏里的小标题（等宽大写、宽字距、标签灰） */
export const SideLabel: React.FC<{ y: number; text: string }> = ({ y, text }) => (
  <div style={{ position: "absolute", left: 36, top: y, ...monoStyle(13, 600, 0.16), color: PAL.mute }}>{text}</div>
);
/** 侧栏里的一行：图标位（children）+ 名字 + 右侧等宽计数；active 有浅底 */
export const SideRow: React.FC<{ y: number; label: string; count?: string; active?: boolean; icon?: React.ReactNode; right?: React.ReactNode }> = ({ y, label, count, active, icon, right }) => (
  <div style={{ position: "absolute", left: 20, top: y, width: 320, height: 52, borderRadius: 12, background: active ? "rgba(255,255,255,0.05)" : "transparent" }}>
    <div style={{ position: "absolute", left: 16, top: 11 }}>{icon}</div>
    <div style={{ position: "absolute", left: 62, top: 0, lineHeight: "52px", fontSize: 20, fontWeight: 500, color: PAL.text }}>{label}</div>
    {count ? <div style={{ position: "absolute", right: 46, top: 0, lineHeight: "52px", ...monoStyle(16, 500, 0.02), color: PAL.dim }}>{count}</div> : null}
    {right}
  </div>
);
