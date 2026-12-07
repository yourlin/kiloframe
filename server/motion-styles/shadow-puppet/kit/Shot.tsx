// 镜头外壳：暗室底色 + 默认字体。ShadowScreen 和字幕放在里面。
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { FONT, STAGE } from './theme';

export const PuppetShot: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill style={{ background: STAGE.backstage, fontFamily: FONT.cjk, overflow: 'hidden' }}>{children}</AbsoluteFill>
);
