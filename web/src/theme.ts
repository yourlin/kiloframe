import { theme as antdTheme, type ThemeConfig } from 'antd';
import type { Appearance } from './lib/appearance';

export const DARK_PALETTE = {
  paper: '#151719',
  paper2: '#1B1E20',
  card: '#202326',
  ink: '#F5F0E7',
  ink2: '#B9BBB7',
  ink3: '#949994',
  rule: 'rgba(245, 240, 231, 0.10)',
  vermilion: '#EF795F',
  image: '#A5B58A',
  video: '#9CB5DB',
  music: '#EF795F',
  gold: '#DCC08B',
};
export const PAPER_PALETTE = {
  paper: '#F7F3EC',
  paper2: '#F0EADF',
  card: '#FCFAF6',
  ink: '#26231E',
  ink2: '#625C52',
  ink3: '#797267',
  rule: 'rgba(62, 49, 32, 0.15)',
  vermilion: '#BF3E24',
  image: '#356D5E',
  video: '#42628F',
  music: '#BF3E24',
  gold: '#89651C',
};
export const paletteFor = (appearance: Appearance) => (appearance === 'paper' ? PAPER_PALETTE : DARK_PALETTE);

/** CSS colors follow the active theme even in module-level maps and SVG styles. */
export const PALETTE = {
  paper: 'var(--paper)',
  paper2: 'var(--paper-2)',
  card: 'var(--card)',
  ink: 'var(--ink)',
  ink2: 'var(--ink-2)',
  ink3: 'var(--ink-3)',
  rule: 'var(--rule)',
  vermilion: 'var(--vermilion)',
  image: 'var(--image)',
  video: 'var(--video)',
  music: 'var(--music)',
  gold: 'var(--gold)',
};
export const MODULE_COLOR = { image: PALETTE.image, video: PALETTE.video, music: PALETTE.music } as const;
export const FONT_BODY = `'Bricolage Grotesque Variable', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif`;
export const FONT_EDITORIAL = `'Instrument Serif', 'Songti SC', 'STSong', 'Noto Serif SC', serif`;
export const FONT_DISPLAY = FONT_BODY;
export const FONT_MONO = `'JetBrains Mono', 'SFMono-Regular', Menlo, monospace`;

export function createTheme(appearance: Appearance): ThemeConfig {
  const light = appearance === 'paper';
  const p = paletteFor(appearance);
  return {
    algorithm: light ? antdTheme.defaultAlgorithm : antdTheme.darkAlgorithm,
    token: {
      colorPrimary: p.vermilion,
      colorInfo: p.video,
      colorSuccess: p.image,
      colorWarning: p.gold,
      colorError: light ? '#B3261E' : '#F08A83',
      colorText: p.ink,
      colorTextSecondary: p.ink2,
      colorTextTertiary: p.ink3,
      colorTextQuaternary: light ? '#8B8275' : '#858B86',
      colorBgBase: p.paper,
      colorBgLayout: p.paper,
      colorBgContainer: p.card,
      colorBgElevated: light ? '#FFFDF9' : '#292D30',
      colorBorder: light ? '#CFC6B8' : '#414648',
      colorBorderSecondary: p.rule,
      borderRadius: 8,
      borderRadiusLG: 12,
      controlHeight: 40,
      controlHeightLG: 46,
      fontFamily: FONT_BODY,
      fontFamilyCode: FONT_MONO,
      fontSize: 14,
      lineHeight: 1.65,
      boxShadow: light ? '0 4px 20px rgba(62,49,32,0.06)' : '0 8px 24px rgba(0,0,0,0.18)',
      boxShadowSecondary: light ? '0 12px 36px rgba(62,49,32,0.12)' : '0 16px 48px rgba(0,0,0,0.28)',
    },
    components: {
      Layout: { siderBg: p.paper2, headerBg: p.paper, bodyBg: p.paper },
      Menu: {
        itemBg: 'transparent',
        subMenuItemBg: 'transparent',
        itemSelectedBg: light ? p.vermilion : 'rgba(239,121,95,0.12)',
        itemSelectedColor: light ? '#FFFDF9' : '#FFA68F',
        itemHoverBg: light ? '#EAE2D6' : 'rgba(245,240,231,0.05)',
        itemColor: light ? p.ink : p.ink2,
        itemBorderRadius: 8,
        itemHeight: 44,
        groupTitleColor: p.ink3,
        groupTitleFontSize: 11,
      },
      Card: { headerFontSize: 15 },
      Button: { primaryShadow: 'none', defaultShadow: 'none', fontWeight: 500, primaryColor: light ? '#FFFDF9' : '#17191B' },
      Segmented: {
        itemSelectedBg: light ? '#F3E3DA' : '#414749',
        itemSelectedColor: light ? p.vermilion : p.ink,
        trackBg: light ? '#EFE9DF' : '#181B1D',
      },
      Tabs: { inkBarColor: p.vermilion, itemSelectedColor: p.ink },
      Table: { headerBg: p.paper2, headerColor: p.ink2, rowHoverBg: light ? '#F3EDE3' : '#25292B' },
      Tag: { defaultBg: light ? '#EBE5DA' : '#2B3031', defaultColor: p.ink2 },
      Input: { activeShadow: light ? '0 0 0 3px rgba(191,62,36,0.10)' : '0 0 0 3px rgba(239,121,95,0.12)' },
      Select: { optionSelectedBg: light ? '#F3E3DA' : '#3B3431' },
    },
  };
}
