import { useState } from 'react';
import { Button, Checkbox, Input, InputNumber, Modal, Select, Space, Tabs, Tag } from 'antd';
import { FireOutlined, FormOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { pick, registerStrings } from '../../lib/i18n';
import {
  ART_STYLES,
  AUDIENCES,
  EMPTY_SETTINGS,
  ERAS,
  GENRES,
  HOOKS,
  PRESETS,
  localizeSettings,
  settingsPrompt,
  type ScriptSettings,
} from './agentModes';
import '../../styles/outside.css';

registerStrings({
  zh: {
    setter: {
      title: '剧本设定器',
      rank: 'TOP {{n}}',
      custom: '自定义设定',
      presets: '爆款预设 Top 8',
      genre: '题材（可多选，融合）',
      audience: '目标受众',
      persona: '角色设定',
      personaPh: '自动：例如「被宗门逐出的废柴少年」',
      era: '时代背景',
      hooks: '核心看点（可多选）',
      artStyle: '画风',
      episodes: '剧本结构（集数）',
      auto: '自动',
      autoHint: '不选 = 自动，由 Agent 决定',
      reset: '重置',
      send: '发给 Agent 开始创作',
      usePreset: '用这个预设',
      edit: '微调后再发',
    },
  },
  en: {
    setter: {
      title: 'Script setter',
      rank: 'TOP {{n}}',
      custom: 'Custom',
      presets: 'Viral presets · Top 8',
      genre: 'Genre (multi-select to blend)',
      audience: 'Audience',
      persona: 'Characters',
      personaPh: 'Auto, e.g. “a disciple expelled from his sect”',
      era: 'Era / setting',
      hooks: 'Core hooks (multi-select)',
      artStyle: 'Art style',
      episodes: 'Structure (episodes)',
      auto: 'Auto',
      autoHint: 'Leave empty = auto, the agent decides',
      reset: 'Reset',
      send: 'Send to agent',
      usePreset: 'Use preset',
      edit: 'Tweak first',
    },
  },
});

/** U19 script setter: genre / audience / characters / era / hooks / art style / episodes, each can be "auto"; plus the top 8 viral presets */
export function ScriptSetter({
  open,
  defaultTab = 'custom',
  onClose,
  onSubmit,
}: {
  open: boolean;
  defaultTab?: 'custom' | 'presets';
  onClose(): void;
  /** The generated structured prompt */
  onSubmit(prompt: string): void;
}) {
  const { t, i18n } = useTranslation();
  const [s, setS] = useState<ScriptSettings>(EMPTY_SETTINGS);
  const [tab, setTab] = useState<string>(defaultTab);
  const [presetName, setPresetName] = useState<string | undefined>();
  const [openedWith, setOpenedWith] = useState(defaultTab);
  // Switch to the matching tab whenever opened from a different entry (state adjusted during render)
  if (open && openedWith !== defaultTab) {
    setOpenedWith(defaultTab);
    setTab(defaultTab);
  }
  const set = (patch: Partial<ScriptSettings>) => {
    setPresetName(undefined);
    setS({ ...s, ...patch });
  };
  const toggle = (list: string[], v: string, on: boolean) => (on ? [...list, v] : list.filter((x) => x !== v));
  const opts = (xs: { zh: string; en: string }[]) => [
    { value: '', label: t('ui.setter.auto') },
    ...xs.map((x) => ({ value: x.zh, label: pick(x) })),
  ];
  const submit = (settings: ScriptSettings, name?: string) => {
    onSubmit(settingsPrompt(settings, i18n.language, name));
    onClose();
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={720}
      title={
        <span className="display">
          <FormOutlined /> {t('ui.setter.title')}
        </span>
      }
      footer={
        tab === 'custom' ? (
          <Space>
            <Button
              onClick={() => {
                setS(EMPTY_SETTINGS);
                setPresetName(undefined);
              }}
            >
              {t('ui.setter.reset')}
            </Button>
            <Button type="primary" onClick={() => submit(s, presetName)}>
              {t('ui.setter.send')}
            </Button>
          </Space>
        ) : null
      }
    >
      <Tabs
        activeKey={tab}
        onChange={setTab}
        items={[
          {
            key: 'custom',
            label: t('ui.setter.custom'),
            children: (
              <div className="setter">
                <p className="setter-hint">{t('ui.setter.autoHint')}</p>
                <label className="setter-field">
                  <span>{t('ui.setter.genre')}</span>
                  <div className="setter-chips">
                    <Tag.CheckableTag checked={!s.genres.length} onChange={() => set({ genres: [] })}>
                      {t('ui.setter.auto')}
                    </Tag.CheckableTag>
                    {GENRES.map((g) => (
                      <Tag.CheckableTag
                        key={g.zh}
                        checked={s.genres.includes(g.zh)}
                        onChange={(on) => set({ genres: toggle(s.genres, g.zh, on) })}
                      >
                        {pick(g)}
                      </Tag.CheckableTag>
                    ))}
                  </div>
                </label>
                <div className="setter-row">
                  <label className="setter-field">
                    <span>{t('ui.setter.audience')}</span>
                    <Select value={s.audience ?? ''} onChange={(v) => set({ audience: v || null })} options={opts(AUDIENCES)} />
                  </label>
                  <label className="setter-field">
                    <span>{t('ui.setter.era')}</span>
                    <Select value={s.era ?? ''} onChange={(v) => set({ era: v || null })} options={opts(ERAS)} />
                  </label>
                  <label className="setter-field">
                    <span>{t('ui.setter.artStyle')}</span>
                    <Select value={s.artStyle ?? ''} onChange={(v) => set({ artStyle: v || null })} options={opts(ART_STYLES)} />
                  </label>
                </div>
                <label className="setter-field">
                  <span>{t('ui.setter.persona')}</span>
                  <Input
                    value={s.persona}
                    maxLength={200}
                    placeholder={t('ui.setter.personaPh')}
                    onChange={(e) => set({ persona: e.target.value })}
                  />
                </label>
                <label className="setter-field">
                  <span>{t('ui.setter.hooks')}</span>
                  <div className="setter-chips">
                    <Tag.CheckableTag checked={!s.hooks.length} onChange={() => set({ hooks: [] })}>
                      {t('ui.setter.auto')}
                    </Tag.CheckableTag>
                    {HOOKS.map((h) => (
                      <Tag.CheckableTag
                        key={h.zh}
                        checked={s.hooks.includes(h.zh)}
                        onChange={(on) => set({ hooks: toggle(s.hooks, h.zh, on) })}
                      >
                        {pick(h)}
                      </Tag.CheckableTag>
                    ))}
                  </div>
                </label>
                <label className="setter-field">
                  <span>{t('ui.setter.episodes')}</span>
                  <Space>
                    <InputNumber
                      min={1}
                      max={120}
                      value={s.episodes ?? undefined}
                      disabled={s.episodes === null}
                      onChange={(v) => set({ episodes: typeof v === 'number' ? v : 20 })}
                    />
                    <Checkbox checked={s.episodes === null} onChange={(e) => set({ episodes: e.target.checked ? null : 20 })}>
                      {t('ui.setter.auto')}
                    </Checkbox>
                  </Space>
                </label>
              </div>
            ),
          },
          {
            key: 'presets',
            label: (
              <span>
                <FireOutlined /> {t('ui.setter.presets')}
              </span>
            ),
            children: (
              <div className="setter-presets">
                {PRESETS.map((p, i) => (
                  <div key={p.id} className="setter-preset">
                    <span className="mono setter-rank">{t('ui.setter.rank', { n: i + 1 })}</span>
                    <b>{pick(p.name)}</b>
                    <span className="setter-blurb">{pick(p.blurb)}</span>
                    <div className="setter-tags">
                      {[...p.settings.genres, ...p.settings.hooks].slice(0, 4).map((x) => (
                        <Tag key={x} variant="filled">
                          {pick([...GENRES, ...HOOKS].find((g) => g.zh === x) ?? { zh: x, en: x })}
                        </Tag>
                      ))}
                    </div>
                    <Space size={4}>
                      <Button size="small" type="primary" onClick={() => submit(p.settings, pick(p.name))}>
                        {t('ui.setter.usePreset')}
                      </Button>
                      <Button
                        size="small"
                        type="link"
                        onClick={() => {
                          setS(localizeSettings(p.settings, i18n.language));
                          setPresetName(pick(p.name));
                          setTab('custom');
                        }}
                      >
                        {t('ui.setter.edit')}
                      </Button>
                    </Space>
                  </div>
                ))}
              </div>
            ),
          },
        ]}
      />
    </Modal>
  );
}
