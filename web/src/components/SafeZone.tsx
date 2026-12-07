import { useState } from 'react';
import { Select, Switch } from 'antd';
import { SAFE_ZONES } from '@kiloframe/shared';
import { useTranslation } from 'react-i18next';
import { pick, registerStrings } from '../lib/i18n';
import { SafeZoneIcon } from './compose/Platforms';

registerStrings({
  zh: {
    safe: {
      preview: '安全区预览',
      hint: '模拟平台界面盖住画面的位置：红框外会被顶栏、底部标题和右侧按钮挡住，字幕和主要画面应在红框内',
      user: '@用户名',
      caption: '视频标题和话题 #标签',
      music: '♪ 原声 · 背景音乐',
    },
  },
  en: {
    safe: {
      preview: 'Safe-zone preview',
      hint: 'Simulates the app UI over the video: outside the red frame is covered by the top bar, bottom title and side buttons; captions and key visuals belong inside',
      user: '@username',
      caption: 'Video title and #hashtags',
      music: '♪ Original sound',
    },
  },
});

const KEY = 'kf.safePreview';
const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/** Mock of a short-video app's UI over a vertical frame (percent of the frame), and the safe rectangle */
export function SafeOverlay({ zone, compact }: { zone: string; compact?: boolean }) {
  const { t } = useTranslation();
  const z = SAFE_ZONES.find((x) => x.id === zone);
  if (!z) return null;
  const top = (z.top / 1920) * 100;
  const bottom = (z.bottom / 1920) * 100;
  const left = (z.left / 1080) * 100;
  const right = (z.right / 1080) * 100;
  return (
    <div className={`kf-safe${compact ? ' is-compact' : ''}`} aria-hidden="true">
      <div className="kf-safe-band is-top" style={{ height: `${top}%` }}>
        {!compact && (
          <span className="kf-safe-tabs">
            <b />
            <b className="is-on" />
            <b />
          </span>
        )}
      </div>
      <div className="kf-safe-band is-bottom" style={{ height: `${bottom}%` }}>
        {!compact && (
          <div className="kf-safe-meta">
            <strong>{t('ui.safe.user')}</strong>
            <span>{t('ui.safe.caption')}</span>
            <span>{t('ui.safe.music')}</span>
          </div>
        )}
        {!compact && <div className="kf-safe-nav" />}
      </div>
      <div className="kf-safe-band is-left" style={{ top: `${top}%`, bottom: `${bottom}%`, width: `${left}%` }} />
      <div className="kf-safe-band is-right" style={{ top: `${top}%`, bottom: `${bottom}%`, width: `${right}%` }}>
        {!compact && (
          <span className="kf-safe-buttons">
            <i className="is-avatar" />
            <i />
            <i />
            <i />
            <i className="is-disc" />
          </span>
        )}
      </div>
      <div className="kf-safe-frame" style={{ top: `${top}%`, bottom: `${bottom}%`, left: `${left}%`, right: `${right}%` }} />
    </div>
  );
}

/** On / off + platform for the safe-zone preview; remembered across pages */
export function useSafePreview(initial?: string | null) {
  const saved = read();
  const [on, setOn] = useState(saved ? saved !== 'off' : !!initial);
  const [zone, setZone] = useState(initial || (saved && saved !== 'off' ? saved : 'douyin'));
  const save = (v: string) => {
    try {
      localStorage.setItem(KEY, v);
    } catch {
      /* storage unavailable */
    }
  };
  return {
    on,
    zone,
    setOn: (v: boolean) => {
      setOn(v);
      save(v ? zone : 'off');
    },
    setZone: (v: string) => {
      setZone(v);
      save(v);
    },
  };
}

export function SafePreviewControl({ s }: { s: ReturnType<typeof useSafePreview> }) {
  const { t } = useTranslation();
  return (
    <span className="kf-safe-ctl" title={t('ui.safe.hint')}>
      <Switch size="small" checked={s.on} onChange={s.setOn} />
      <span>{t('ui.safe.preview')}</span>
      {s.on && (
        <Select
          size="small"
          value={s.zone}
          onChange={s.setZone}
          popupMatchSelectWidth={false}
          listHeight={400}
          options={SAFE_ZONES.map((z) => ({
            value: z.id,
            label: (
              <span className="kf-safe-opt">
                <SafeZoneIcon zone={z.id} />
                {pick(z.label)}
              </span>
            ),
          }))}
        />
      )}
    </span>
  );
}
