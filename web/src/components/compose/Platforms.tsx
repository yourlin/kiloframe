import type { ReactNode } from 'react';
import {
  CameraOutlined,
  DesktopOutlined,
  FundProjectionScreenOutlined,
  MobileOutlined,
  PictureOutlined,
  ReadOutlined,
  TabletOutlined,
  UserOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { siBilibili, siInstagram, siKuaishou, siPinterest, siTaobao, siTiktok, siWechat, siXiaohongshu, siYoutube } from 'simple-icons';

// Brand marks: simple-icons (CC0); black marks follow the text colour so they stay visible on the dark theme
const brand = (i: { path: string; hex: string; title: string }) => (
  <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
    <path d={i.path} fill={i.hex === '000000' ? 'currentColor' : `#${i.hex}`} />
  </svg>
);

type P = { icon: ReactNode; zh: string; en: string };
const B = {
  bili: { icon: brand(siBilibili), zh: 'B站', en: 'Bilibili' },
  yt: { icon: brand(siYoutube), zh: 'YouTube', en: 'YouTube' },
  tv: { icon: <DesktopOutlined />, zh: '电视', en: 'TV' },
  douyin: { icon: brand(siTiktok), zh: '抖音 / TikTok', en: 'TikTok / Douyin' },
  ks: { icon: brand(siKuaishou), zh: '快手', en: 'Kuaishou' },
  channels: { icon: brand(siWechat), zh: '视频号', en: 'WeChat Channels' },
  moments: { icon: brand(siWechat), zh: '朋友圈', en: 'WeChat Moments' },
  ig: { icon: brand(siInstagram), zh: 'Instagram', en: 'Instagram' },
  reels: { icon: brand(siInstagram), zh: 'Reels', en: 'Reels' },
  avatar: { icon: <UserOutlined />, zh: '头像', en: 'Avatars' },
  xhs: { icon: brand(siXiaohongshu), zh: '小红书', en: 'Xiaohongshu' },
  taobao: { icon: brand(siTaobao), zh: '淘宝主图', en: 'Taobao' },
  ppt: { icon: <FundProjectionScreenOutlined />, zh: 'PPT', en: 'Slides' },
  tablet: { icon: <TabletOutlined />, zh: '平板', en: 'Tablets' },
  poster: { icon: <PictureOutlined />, zh: '海报', en: 'Posters' },
  book: { icon: <ReadOutlined />, zh: '书封', en: 'Book covers' },
  pin: { icon: brand(siPinterest), zh: 'Pinterest', en: 'Pinterest' },
  camera: { icon: <CameraOutlined />, zh: '相机原生', en: 'Camera' },
  cinema: { icon: <VideoCameraOutlined />, zh: '宽银幕', en: 'Cinemascope' },
} satisfies Record<string, P>;

const BY_RATIO: Record<string, P[]> = {
  '16:9': [B.bili, B.yt, B.tv],
  '9:16': [B.douyin, B.ks, B.channels, B.reels],
  '1:1': [B.moments, B.ig, B.avatar],
  '4:3': [B.ppt, B.tablet],
  '3:4': [B.xhs, B.taobao],
  '4:5': [B.ig],
  '2:3': [B.poster, B.book, B.pin],
  '3:2': [B.camera],
  '21:9': [B.cinema],
};

/** Platforms a frame suits, each with its icon */
export function Platforms({ ratio }: { ratio: string }) {
  const { i18n } = useTranslation();
  const zh = i18n.language !== 'en';
  const list = BY_RATIO[ratio] ?? [];
  if (!list.length) return null;
  return (
    <span className="kf-platforms">
      {list.map((p) => (
        <span key={p.en} className="kf-platform">
          {p.icon}
          {zh ? p.zh : p.en}
        </span>
      ))}
    </span>
  );
}

/** Icon of the platform a safe-zone preset is for (the strictest preset gets a generic phone) */
const SAFE_ICON: Record<string, ReactNode> = {
  douyin: brand(siTiktok),
  kuaishou: brand(siKuaishou),
  xiaohongshu: brand(siXiaohongshu),
  channels: brand(siWechat),
  reels: brand(siInstagram),
  shorts: brand(siYoutube),
  strict: <MobileOutlined />,
};
export function SafeZoneIcon({ zone }: { zone: string }) {
  return <span className="kf-safe-icon">{SAFE_ICON[zone] ?? <MobileOutlined />}</span>;
}
