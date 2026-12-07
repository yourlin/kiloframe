import { ApartmentOutlined, CompassOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import '../ModeSwitch';
import { specRows, type Draft } from './draft';
import './materials';

/** Clapperboard overview next to the composer (Slate-style): title, kind, look and spec update as you choose */
export function SlateCard({
  d,
  styleName,
  clap,
  mode,
  files = 0,
  models = [],
  onMode,
}: {
  /** Switch how the work goes once started (guided conversation or the canvas) */
  onMode?: (m: 'wizard' | 'workflow') => void;
  d: Draft;
  styleName: string | null;
  clap: boolean;
  mode: 'wizard' | 'workflow';
  /** Materials added (count) and the 3D assets among them (names) */
  files?: number;
  models?: string[];
}) {
  const { t, i18n } = useTranslation();
  const title = d.brief.trim().replace(/\s+/g, ' ').slice(0, 28);
  const rows = specRows(t, d);
  const showStyle = d.kind === 'agent' || d.kind === 'model3d';
  const styleText = d.kind === 'model3d' ? (d.look === 'auto' ? null : t(`compose.looks.${d.look}`)) : styleName;
  return (
    <aside className="kf-slate-col" aria-label={t('compose.card.aria')}>
      <div className={`kf-slate${clap ? ' is-clap' : ''}`}>
        <div className="kf-clapper" aria-hidden="true">
          <span className="kf-stick top" />
          <span className="kf-stick base" />
        </div>
        <div className="kf-slate-board">
          <div className="kf-slate-title">
            <span className="k">{t('compose.card.title')}</span>
            <span className={`v${title ? '' : ' is-empty'}`}>{title || t('compose.card.untitled')}</span>
          </div>
          <dl className="kf-slate-grid">
            <div className="l">
              <dt>{t('compose.card.kind')}</dt>
              <dd>
                <span className="hi">{t(`compose.kinds.${d.kind}`)}</span>
              </dd>
            </div>
            <div>
              <dt>{showStyle ? t(d.kind === 'model3d' ? 'compose.look' : 'compose.card.style') : t('compose.card.web')}</dt>
              <dd>
                {showStyle ? (
                  styleText ? (
                    <span className="hi">{styleText}</span>
                  ) : (
                    <span className="auto">{t('ui.compose.auto')}</span>
                  )
                ) : (
                  <span className="hi">{d.web ? t('ui.compose.on') : t('ui.compose.off')}</span>
                )}
              </dd>
            </div>
          </dl>
          {rows.length > 0 && (
            <div className="kf-slate-spec">
              <span className="k">{t('compose.card.spec')}</span>
              <ul>
                {rows.map(([k, v, set]) => (
                  <li key={k}>
                    <span className="dim">{k}</span>
                    <span className={set ? 'hi' : 'auto'}>{v}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <dl className="kf-slate-grid kf-slate-files">
            <div className={models.length ? 'l' : 'wide'}>
              <dt>{t('attach.card.files')}</dt>
              <dd>{files ? <span className="hi">{files}</span> : <span className="auto">{t('attach.card.none')}</span>}</dd>
            </div>
            {models.length > 0 && (
              <div>
                <dt>{t('attach.card.models')}</dt>
                <dd className="kf-slate-models">
                  {models.map((m) => (
                    <span key={m} className="hi" title={m}>
                      {m}
                    </span>
                  ))}
                </dd>
              </div>
            )}
          </dl>
          <div className="kf-slate-flow">
            <span className="k">{t('compose.card.flow')}</span>
            {onMode && (
              <div className="kf-slate-modes" role="radiogroup" aria-label={t('compose.card.flow')}>
                {(['wizard', 'workflow'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={mode === m}
                    className={mode === m ? 'is-on' : ''}
                    onClick={() => onMode(m)}
                  >
                    {m === 'wizard' ? <CompassOutlined /> : <ApartmentOutlined />} {t(`uiMode.${m}`)}
                  </button>
                ))}
              </div>
            )}
            <span className="kf-slate-flow-sub">{t(mode === 'wizard' ? 'compose.card.wizardFlow' : 'compose.card.workflowFlow')}</span>
          </div>
          <div className="kf-slate-foot">
            <span className="kf-slate-rec" aria-hidden="true" />
            <span className="mono">
              {new Date().toLocaleDateString(i18n.language === 'en' ? 'en-US' : 'zh-CN', { month: '2-digit', day: '2-digit' })}
            </span>
            <span className="mono">{t('ui.app.name')}</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
