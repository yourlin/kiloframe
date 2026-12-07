// HUD：左上案卷号 + 章节签（段名 | 标题），右上 REC 点 + 日期框。深底场景反色。标题卡上不放 HUD。
import React from "react";
import { C } from "./theme";
import { useBox, useT } from "./motion";
import { roleAttrs, textWidth } from "./fonts";

export type CaseHudProps = {
  /** 案卷号："案卷 No.2026-CAT-001" */
  caseNo: string;
  /** 章节签左半（明黄/红）："罪状 01" */
  section?: string;
  /** 章节签右半："测试重力" */
  title?: string;
  /** 右上日期："2026.09"；不给就不画右上 */
  date?: string;
  /** 夜景、深底：奶油字、奶油签底 */
  dark?: boolean;
};

export const CaseHud: React.FC<CaseHudProps> = ({ caseNo, section, title, date, dark }) => {
  const t = useT();
  const { W, u, portrait } = useBox();
  const ink = dark ? C.cream : C.navy;
  const x0 = (portrait ? 48 : 60) * u;
  const fs = 24 * u;
  const wa = section ? textWidth(section, fs, 900) : 0;
  const wb = title ? textWidth(title, fs, 900) : 0;
  const chipW = wa + wb + (section && title ? 42 : 28) * u;
  return (
    <g>
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <text x={x0} y={62 * u} {...roleAttrs("mono", 22 * u, ink)}>{caseNo}</text>
      {section || title ? (
        <g>
          <rect x={x0} y={76 * u} height={40 * u} width={chipW} rx={6 * u} fill={dark ? C.cream : C.navy} />
          {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
          {section ? <text x={x0 + 14 * u} y={104 * u} {...roleAttrs("sans", fs, dark ? C.red : C.yellow)}>{section}</text> : null}
          {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
          {title ? <text x={x0 + 14 * u + (section ? wa + 14 * u : 0)} y={104 * u} {...roleAttrs("sans", fs, dark ? C.navy : C.cream)}>{title}</text> : null}
        </g>
      ) : null}
      {date ? (
        <g transform={`translate(${W - (portrait ? 48 : 60) * u - 170 * u} 0)`}>
          <rect x={0} y={40 * u} width={170 * u} height={50 * u} rx={8 * u} fill="none" stroke={ink} strokeWidth={4 * u} />
          <circle cx={26 * u} cy={65 * u} r={9 * u} fill={C.red} opacity={Math.floor(t * 2) % 2 ? 0.25 : 1} />
          {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
          <text x={46 * u} y={75 * u} {...roleAttrs("mono", 26 * u, ink)}>{date}</text>
        </g>
      ) : null}
    </g>
  );
};
