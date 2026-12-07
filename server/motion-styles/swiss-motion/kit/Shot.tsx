// 镜头外壳：页面底色 + 字体 + 本镜的信号色。所有组件都放在它里面。
import React from "react";
import { AbsoluteFill } from "remotion";
import { FONT, SW, SwissThemeProvider } from "./theme";

export type SwissShotProps = {
  children: React.ReactNode;
  /** 唯一信号色，默认红 #E30613；可换 SIGNALS.orange / ultramarine / green */
  signal?: string;
  /** 页面底色，默认 #EAE9E5 */
  page?: string;
  /** 墨色，默认 #111111 */
  ink?: string;
};

export const SwissShot: React.FC<SwissShotProps> = ({ children, signal = SW.signal, page = SW.page, ink = SW.ink }) => (
  <SwissThemeProvider value={{ page, ink, signal }}>
    <AbsoluteFill style={{ background: page, fontFamily: FONT, color: ink, overflow: "hidden" }}>{children}</AbsoluteFill>
  </SwissThemeProvider>
);
