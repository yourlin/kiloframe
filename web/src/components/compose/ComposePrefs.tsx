import { useState, type ReactNode } from 'react';
import { Modal, Switch, Tooltip } from 'antd';
import { ControlOutlined, GlobalOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { DURATIONS, RATIOS, safeApplies, secLabel, singsSong, type Draft } from './draft';
import { SAFE_ZONES } from '@kiloframe/shared';
import { pick } from '../../lib/i18n';
import { SafeOverlay } from '../SafeZone';
import { SafeZoneIcon } from './Platforms';
import type { MotionStyleInfo } from '../motion/hooks';
import { AutoVisual, RatioVisual, StyleVisual, VisualPref, ratioName } from './VisualPref';
import { Platforms } from './Platforms';
import { useMusicPlugins } from './musicPlugins';

type Set = (p: Partial<Draft>) => void;

// The moods listed in the dialog (more are available to the agent from the brief)
const COMMON_MOODS = [
  'calm',
  'warm',
  'bright',
  'hopeful',
  'tech',
  'cinematic',
  'tense',
  'sad',
  'epic',
  'playful',
  'lofi',
  'chinese',
  'edm',
] as const;

const tri = (v: boolean | 'auto') => (v === 'auto' ? 'auto' : v ? 'on' : 'off');
const untri = (v: string): boolean | 'auto' => (v === 'auto' ? 'auto' : v === 'on');

interface Opt<V> {
  value: V;
  label: ReactNode;
  hint?: string;
}
/** One row of the specs dialog: every option visible, one click to choose (no menus) */
function Choice<V extends string | number>({ value, options, onChange }: { value: V; options: Opt<V>[]; onChange(v: V): void }) {
  return (
    <div className="kf-spec-choices" role="radiogroup">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={`kf-spec-choice${o.value === value ? ' is-on' : ''}`}
          title={o.hint}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
function Row({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="kf-spec-row">
      <div className="kf-spec-label">{label}</div>
      <div className="kf-spec-body">
        {children}
        {hint && <div className="kf-spec-hint">{hint}</div>}
      </div>
    </div>
  );
}

/**
 * Choices under the input: the look (a gallery), one "Specs" button whose dialog lays out frame, length, quality, safe
 * zone and sound with every option visible, and the switches (storyboard first, review, web). Anything left on "up to
 * the agent" is decided by the agent.
 */
export function ComposePrefs({ d, set, styles }: { d: Draft; set: Set; styles: MotionStyleInfo[] }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const plugins = useMusicPlugins();
  const auto = t('ui.compose.auto');
  const autoCard = { value: 'auto' as const, label: auto, hint: t('ui.vp.autoHint') };
  const film = d.kind === 'agent';
  const hasSpecs = DURATIONS[d.kind].length > 0 || RATIOS[d.kind].length > 0 || film || d.kind === 'music';
  // What the specs button says: the choices made (not the ones left to the agent)
  const summary = [
    d.ratio !== 'auto' && RATIOS[d.kind].length ? d.ratio : null,
    d.seconds !== 'auto' && DURATIONS[d.kind].length ? secLabel(t, d.seconds) : null,
    film && d.res !== 'auto' ? `${d.res}p` : null,
    film && d.fps !== 'auto' ? t('ui.compose.fpsN', { n: d.fps }) : null,
    safeApplies(d) && d.safe !== 'auto'
      ? d.safe === 'off'
        ? null
        : pick(SAFE_ZONES.find((z) => z.id === d.safe)?.label ?? { zh: d.safe, en: d.safe })
      : null,
    film && d.voice !== 'auto' ? `${t('ui.compose.voice')} ${d.voice ? t('ui.compose.on') : t('ui.compose.off')}` : null,
    film && d.captions !== 'auto'
      ? `${t('ui.compose.captions')} ${d.captions === 'soft' ? t('ui.compose.soft') : d.captions ? t('ui.compose.burned') : t('ui.compose.off')}`
      : null,
    film && d.bgm !== 'auto' ? t(`compose.bgms.${d.bgm}`) : null,
    d.kind === 'music' && d.engine !== 'auto' ? t(`compose.engines.${d.engine}`) : null,
  ].filter(Boolean) as string[];
  return (
    <div className="kf-prefs">
      {film && styles.length > 0 && (
        <VisualPref
          gallery
          label={t('ui.compose.style')}
          value={d.style}
          onChange={(style) => set({ style })}
          options={[
            { ...autoCard, visual: <AutoVisual /> },
            ...styles.map((s) => ({ value: s.id, label: s.name, hint: s.summary ?? s.fit, visual: <StyleVisual s={s} /> })),
          ]}
        />
      )}
      {hasSpecs && (
        <button type="button" className={`kf-pref kf-spec-btn${summary.length ? ' is-on' : ''}`} onClick={() => setOpen(true)}>
          <ControlOutlined />
          <span>{t('ui.compose.specs')}</span>
          <b>{summary.length ? summary.slice(0, 4).join(' · ') + (summary.length > 4 ? ' …' : '') : auto}</b>
        </button>
      )}
      {film && (
        <Tooltip title={t('ui.compose.boardHint')}>
          <label className={`kf-pref${d.confirmBoard ? ' is-on' : ''}`}>
            <span>{t('ui.compose.board')}</span>
            <Switch size="small" checked={d.confirmBoard} onChange={(confirmBoard) => set({ confirmBoard })} />
          </label>
        </Tooltip>
      )}
      {singsSong(d) && (
        <Tooltip title={t('ui.compose.lyricsFirstHint')}>
          <label className={`kf-pref${d.confirmLyrics ? ' is-on' : ''}`}>
            <span>{t('ui.compose.lyricsFirst')}</span>
            <Switch size="small" checked={d.confirmLyrics} onChange={(confirmLyrics) => set({ confirmLyrics })} />
          </label>
        </Tooltip>
      )}
      {(film || d.kind === 'model3d') && (
        <Tooltip title={t('ui.compose.reviewHint')}>
          <label className={`kf-pref${d.review ? ' is-on' : ''}`}>
            <span>{t('ui.compose.review')}</span>
            <Switch size="small" checked={d.review} onChange={(review) => set({ review })} />
          </label>
        </Tooltip>
      )}
      {d.kind !== 'model3d' && (
        <label className={`kf-pref${d.web ? ' is-on' : ''}`}>
          <GlobalOutlined />
          <span>{t('ui.agentx.web')}</span>
          <Switch size="small" checked={d.web} onChange={(web) => set({ web })} />
        </label>
      )}
      <Modal
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => setOpen(false)}
        okText={t('ui.common.done', { defaultValue: '完成' })}
        cancelButtonProps={{ style: { display: 'none' } }}
        centered
        width="min(1200px, calc(100vw - 64px))"
        title={t('ui.compose.specsTitle')}
        className="kf-spec-modal"
      >
        <div className="kf-spec">
          {RATIOS[d.kind].length > 0 && (
            <Row label={t('ui.compose.ratio')} hint={d.ratio !== 'auto' ? <Platforms ratio={d.ratio} /> : undefined}>
              <Choice
                value={d.ratio}
                onChange={(ratio) => set({ ratio })}
                options={[
                  autoCard,
                  ...RATIOS[d.kind].map((r) => ({
                    value: r,
                    label: (
                      <span className="kf-spec-ratio">
                        <RatioVisual r={r} />
                        {`${r} ${ratioName(r)}`.trim()}
                      </span>
                    ),
                  })),
                ]}
              />
            </Row>
          )}
          {DURATIONS[d.kind].length > 0 && (
            <Row
              label={t('ui.compose.seconds')}
              hint={d.seconds !== 'auto' ? t(`vp.sec.${d.seconds}`, { defaultValue: '' }) || undefined : undefined}
            >
              <Choice<number | 'auto'>
                value={d.seconds}
                onChange={(seconds) => set({ seconds })}
                options={[
                  autoCard,
                  ...DURATIONS[d.kind].map((n) => ({ value: n, label: secLabel(t, n), hint: t(`vp.sec.${n}`, { defaultValue: '' }) })),
                ]}
              />
            </Row>
          )}
          {film && (
            <Row label={t('ui.compose.res')}>
              <div className="kf-spec-pair">
                <Choice
                  value={d.res}
                  onChange={(res) => set({ res })}
                  options={[autoCard, { value: '720', label: '720p' }, { value: '1080', label: '1080p' }]}
                />
                <Choice<30 | 60 | 'auto'>
                  value={d.fps}
                  onChange={(fps) => set({ fps })}
                  options={[
                    autoCard,
                    { value: 30, label: t('ui.compose.fpsN', { n: 30 }) },
                    { value: 60, label: t('ui.compose.fpsN', { n: 60 }) },
                  ]}
                />
              </div>
            </Row>
          )}
          {safeApplies(d) && (
            <Row
              label={t('ui.compose.safe')}
              hint={
                d.safe === 'auto'
                  ? t('ui.compose.safeHints.auto')
                  : d.safe === 'off'
                    ? t('ui.compose.safeHints.off')
                    : t('ui.compose.safeHints.on', {
                        name: pick(SAFE_ZONES.find((z) => z.id === d.safe)?.label ?? { zh: d.safe, en: d.safe }),
                      })
              }
            >
              <Choice
                value={d.safe}
                onChange={(safe) => set({ safe })}
                options={[
                  autoCard,
                  ...SAFE_ZONES.map((z) => ({
                    value: z.id,
                    label: (
                      <span className="kf-spec-ratio">
                        <SafeZoneIcon zone={z.id} />
                        {pick(z.label)}
                      </span>
                    ),
                  })),
                  { value: 'off', label: t('ui.compose.safeOff') },
                ]}
              />
            </Row>
          )}
          {film && (
            <Row label={t('ui.compose.sound')}>
              <div className="kf-spec-sound">
                <div>
                  <span className="kf-spec-sub">{t('ui.compose.voice')}</span>
                  <Choice
                    value={tri(d.voice)}
                    // No voice-over: no voice model either
                    onChange={(v) => set({ voice: untri(v), ...(v === 'off' ? { tts: 'auto' as const } : {}) })}
                    options={[
                      autoCard,
                      { value: 'on', label: t('ui.compose.on'), hint: t('vp.voice.on') },
                      { value: 'off', label: t('ui.compose.off'), hint: t('vp.voice.off') },
                    ]}
                  />
                </div>
                {d.voice !== false && (
                  <div>
                    <span className="kf-spec-sub">{t('ui.compose.ttsModel')}</span>
                    <Choice
                      value={d.tts}
                      // Picking a voice model means a voice-over
                      onChange={(tts) => set({ tts, ...(tts !== 'auto' ? { voice: true } : {}) })}
                      options={[
                        autoCard,
                        ...(['endpoint', 'polly'] as const).map((k) => ({
                          value: k,
                          label: t(`compose.ttsModels.${k}`),
                          hint: t(`compose.ttsHints.${k}`),
                        })),
                      ]}
                    />
                  </div>
                )}
                <div>
                  <span className="kf-spec-sub">{t('ui.compose.captions')}</span>
                  <Choice
                    value={d.captions === 'soft' ? 'soft' : tri(d.captions)}
                    onChange={(v) => set({ captions: v === 'soft' ? 'soft' : untri(v) })}
                    options={[
                      autoCard,
                      { value: 'on', label: t('ui.compose.burned'), hint: t('vp.captions.on') },
                      { value: 'soft', label: t('ui.compose.soft'), hint: t('vp.captions.soft') },
                      { value: 'off', label: t('ui.compose.off'), hint: t('vp.captions.off') },
                    ]}
                  />
                </div>
                <div>
                  <span className="kf-spec-sub">{t('ui.compose.bgm')}</span>
                  <Choice
                    value={d.bgm}
                    onChange={(bgm) => set({ bgm })}
                    options={[
                      autoCard,
                      ...(['procedural', 'ai', 'off'] as const).map((k) => ({
                        value: k,
                        label: t(`compose.bgms.${k}`),
                        hint: t(`vp.bgm.${k}`),
                      })),
                    ]}
                  />
                </div>
                {d.bgm === 'procedural' && (
                  <>
                    <div className="kf-spec-nested">
                      <span className="kf-spec-sub">{t('ui.compose.bgmMoodL')}</span>
                      <Choice
                        value={d.bgmMood}
                        onChange={(bgmMood) => set({ bgmMood })}
                        options={[
                          autoCard,
                          ...COMMON_MOODS.map((k) => ({
                            value: k,
                            label: t(`compose.moods.${k}`),
                          })),
                        ]}
                      />
                    </div>
                    <div className="kf-spec-nested">
                      <span className="kf-spec-sub">{t('ui.compose.bgmTempoL')}</span>
                      <Choice
                        value={d.bgmTempo}
                        onChange={(bgmTempo) => set({ bgmTempo })}
                        options={[
                          autoCard,
                          ...(['slow', 'mid', 'fast'] as const).map((k) => ({ value: k, label: t(`compose.tempos.${k}`) })),
                        ]}
                      />
                    </div>
                    <div className="kf-spec-hint">{t('ui.compose.moodsMore')}</div>
                    {plugins.any && (
                      <div className="kf-spec-plugins">
                        <span>{t('ui.compose.plugins', { i: plugins.instruments, f: plugins.effects })}</span>
                        <label>
                          <Switch size="small" checked={d.bgmPlugins} onChange={(bgmPlugins) => set({ bgmPlugins })} />{' '}
                          {t('ui.compose.pluginsOn')}
                        </label>
                      </div>
                    )}
                  </>
                )}
                {d.bgm === 'ai' && (
                  <>
                    <div className="kf-spec-nested">
                      <span className="kf-spec-sub">{t('ui.compose.bgmVocalL')}</span>
                      <Choice
                        value={d.bgmVocal}
                        onChange={(bgmVocal) => set({ bgmVocal })}
                        options={[
                          autoCard,
                          ...(['instrumental', 'vocal'] as const).map((k) => ({ value: k, label: t(`compose.vocals.${k}`) })),
                        ]}
                      />
                    </div>
                    {d.bgmVocal === 'vocal' && (
                      <>
                        <div className="kf-spec-nested">
                          <span className="kf-spec-sub">{t('ui.compose.bgmGenreL')}</span>
                          <Choice
                            value={d.bgmGenre}
                            onChange={(bgmGenre) => set({ bgmGenre })}
                            options={[
                              autoCard,
                              ...(['pop', 'rap', 'folk', 'rock', 'electronic', 'chinese', 'rnb', 'jazz', 'classical'] as const).map(
                                (k) => ({ value: k, label: t(`compose.genres.${k}`) }),
                              ),
                            ]}
                          />
                        </div>
                        <div className="kf-spec-nested">
                          <span className="kf-spec-sub">{t('ui.compose.bgmVoiceL')}</span>
                          <Choice
                            value={d.bgmVoice}
                            onChange={(bgmVoice) => set({ bgmVoice })}
                            options={[
                              autoCard,
                              ...(['female', 'male', 'duet'] as const).map((k) => ({ value: k, label: t(`compose.voices.${k}`) })),
                            ]}
                          />
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
            </Row>
          )}
          {d.kind === 'music' && (
            <Row label={t('ui.compose.engine')} hint={t(`compose.engineHints.${d.engine}`)}>
              <Choice
                value={d.engine}
                onChange={(engine) => set({ engine })}
                options={[autoCard, ...(['model', 'procedural'] as const).map((k) => ({ value: k, label: t(`compose.engines.${k}`) }))]}
              />
              <div className="kf-spec-sound">
                {d.engine === 'procedural' && (
                  <>
                    <div className="kf-spec-nested">
                      <span className="kf-spec-sub">{t('ui.compose.bgmMoodL')}</span>
                      <Choice
                        value={d.bgmMood}
                        onChange={(bgmMood) => set({ bgmMood })}
                        options={[
                          autoCard,
                          ...COMMON_MOODS.map((k) => ({
                            value: k,
                            label: t(`compose.moods.${k}`),
                          })),
                        ]}
                      />
                    </div>
                    <div className="kf-spec-nested">
                      <span className="kf-spec-sub">{t('ui.compose.bgmTempoL')}</span>
                      <Choice
                        value={d.bgmTempo}
                        onChange={(bgmTempo) => set({ bgmTempo })}
                        options={[
                          autoCard,
                          ...(['slow', 'mid', 'fast'] as const).map((k) => ({ value: k, label: t(`compose.tempos.${k}`) })),
                        ]}
                      />
                    </div>
                    <div className="kf-spec-hint">{t('ui.compose.moodsMore')}</div>
                    {plugins.any && (
                      <div className="kf-spec-plugins">
                        <span>{t('ui.compose.plugins', { i: plugins.instruments, f: plugins.effects })}</span>
                        <label>
                          <Switch size="small" checked={d.bgmPlugins} onChange={(bgmPlugins) => set({ bgmPlugins })} />{' '}
                          {t('ui.compose.pluginsOn')}
                        </label>
                      </div>
                    )}
                  </>
                )}
                {d.engine === 'model' && (
                  <>
                    <div className="kf-spec-nested">
                      <span className="kf-spec-sub">{t('ui.compose.bgmVocalL')}</span>
                      <Choice
                        value={d.bgmVocal}
                        onChange={(bgmVocal) => set({ bgmVocal })}
                        options={[
                          autoCard,
                          ...(['instrumental', 'vocal'] as const).map((k) => ({ value: k, label: t(`compose.vocals.${k}`) })),
                        ]}
                      />
                    </div>
                    {d.bgmVocal !== 'instrumental' && (
                      <>
                        <div className="kf-spec-nested">
                          <span className="kf-spec-sub">{t('ui.compose.bgmGenreL')}</span>
                          <Choice
                            value={d.bgmGenre}
                            onChange={(bgmGenre) => set({ bgmGenre })}
                            options={[
                              autoCard,
                              ...(['pop', 'rap', 'folk', 'rock', 'electronic', 'chinese', 'rnb', 'jazz', 'classical'] as const).map(
                                (k) => ({ value: k, label: t(`compose.genres.${k}`) }),
                              ),
                            ]}
                          />
                        </div>
                        <div className="kf-spec-nested">
                          <span className="kf-spec-sub">{t('ui.compose.bgmVoiceL')}</span>
                          <Choice
                            value={d.bgmVoice}
                            onChange={(bgmVoice) => set({ bgmVoice })}
                            options={[
                              autoCard,
                              ...(['female', 'male', 'duet'] as const).map((k) => ({ value: k, label: t(`compose.voices.${k}`) })),
                            ]}
                          />
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
            </Row>
          )}
        </div>
      </Modal>
    </div>
  );
}

/** 3D asset kind cards (Slate Model3DForm): up to the agent / product / animation */
export function LookCards({ d, set }: { d: Draft; set: Set }) {
  const { t } = useTranslation();
  return (
    <div className="kf-look-cards" role="radiogroup" aria-label={t('ui.compose.look')}>
      {(['auto', 'product', 'animation'] as const).map((k) => (
        <button key={k} type="button" role="radio" aria-checked={d.look === k} className="kf-look-card" onClick={() => set({ look: k })}>
          <strong>{k === 'auto' ? t('ui.compose.auto') : t(`compose.looks.${k}`)}</strong>
          <span>{t(`compose.lookHints.${k}`)}</span>
        </button>
      ))}
    </div>
  );
}

/** Tiny vertical frame with the platform's UI shaded */
function SafeVisual({ zone }: { zone: string }) {
  return (
    <div className="kf-vp-safe">
      <SafeOverlay zone={zone} compact />
    </div>
  );
}
