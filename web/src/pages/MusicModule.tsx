import { useState } from 'react';
import { useLocation } from 'react-router';
import { App as AntApp, Alert, Button, Collapse, Form, Input, InputNumber, Segmented, Select, Slider, Space, Switch } from 'antd';
import { useTranslation } from 'react-i18next';
import { STYLE_PRESETS, DEFAULT_ABC_SAMPLING, DEFAULT_SEMANTIC_SAMPLING, type Sampling } from '@kiloframe/shared';
import { useAssist, useGenerate } from '../lib/hooks';
import { ModuleShell, FieldGroup, Composer, TitleField, DrawCount } from '../components/module/ModuleShell';
import { useReuseFromTask } from '../lib/taskInput';
import { SeedInput, AssistButton, SamplingEditor } from '../components/module/fields';
import { assistError } from '../components/module/utils';
import { LyricsEditor } from '../components/module/LyricsEditor';
import { pick } from '../lib/i18n';

const EXAMPLE_STYLE = ['City Pop', 'upbeat', 'danceable', 'groovy bass', 'electric guitar', 'synth', 'female vocal', 'neon city night'];
/** Sample lyrics follow the UI language (one Chinese, one English) */
const EXAMPLE = {
  zh: {
    title: '今晚不眠',
    lyrics: `[Intro]

[Verse]
路灯眨着眼睛 偷看谁的身影
街道哼着小调 节奏多轻盈
晚风染成霓虹 吹乱发际线
脚步踩着鼓点 不需要终点

[Chorus]
今晚不眠 快乐无限
城市在狂欢 我们在中间
自由摇摆 光芒盛开
跟着这节拍 把心打开

[Outro]
霓虹色的风 吹向那梦
`,
  },
  en: {
    title: 'No Sleep Tonight',
    lyrics: `[Intro]

[Verse]
Streetlights blink their sleepy eyes
Catching shadows passing by
The avenue hums a little tune
We're dancing underneath the moon

[Chorus]
No sleep tonight, the night is ours
Neon rivers, city stars
Let it move you, let it shine
Follow the beat and lose the time

[Outro]
Neon wind, carry us home
`,
  },
};

const nonEmpty = (s?: Sampling) => (s && Object.keys(s).length ? s : undefined);

export default function MusicModule() {
  const { t } = useTranslation();
  const { message } = AntApp.useApp();
  const [form] = Form.useForm();
  const generate = useGenerate();
  const [submittedTaskId, setSubmittedTaskId] = useState<string | null>(null);
  const [count, setCount] = useState(1);
  const styleAssist = useAssist();
  const lyricsAssist = useAssist();
  const location = useLocation();
  const [styleBrief, setStyleBrief] = useState(() => (location.state as { creativeBrief?: string } | null)?.creativeBrief ?? '');
  const [theme, setTheme] = useState('');
  const [lang, setLang] = useState('zh');
  const cfg = Form.useWatch('cfg_scale', form);
  const planOnly = Form.useWatch('plan_only', { form, preserve: true });
  useReuseFromTask('music', form);
  /** Options only for music models with score planning: label suffixed with "some models only" */
  const partial = (label: string) => `${label}${t('ui.mod.partialSuffix')}`;

  async function aiStyle() {
    if (!styleBrief.trim()) return message.warning(t('ui.mod.briefRequired'));
    try {
      const text = await styleAssist.mutateAsync({ kind: 'music_style', input: styleBrief });
      form.setFieldValue(
        'style',
        text
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      );
      message.success(t('ui.mod.aiFilled'));
    } catch (e) {
      message.error(assistError(e));
    }
  }
  async function aiLyrics() {
    if (!theme.trim()) return message.warning(t('ui.mod.briefRequired'));
    try {
      const text = await lyricsAssist.mutateAsync({ kind: 'lyrics', input: theme, language: lang });
      form.setFieldValue('lyrics', text);
      if (!form.getFieldValue('title')) form.setFieldValue('title', theme.slice(0, 24));
      message.success(t('ui.mod.aiFilled'));
    } catch (e) {
      message.error(assistError(e));
    }
  }

  async function submit() {
    const v = await form
      .validateFields()
      .then(() => form.getFieldsValue(true))
      .catch((error) => {
        const firstField = error.errorFields?.[0]?.name;
        if (firstField) form.scrollToField(firstField, { focus: true, block: 'center' });
        return null;
      });
    if (!v) return;
    try {
      const result = await generate.mutateAsync({
        module: 'music',
        count,
        title: v.title,
        style: (v.style as string[]).join(', '),
        lyrics: v.lyrics,
        cot: v.cot,
        seed: v.seed ?? undefined,
        duration_seconds: v.duration_seconds > 0 ? v.duration_seconds : undefined,
        output_format: v.output_format,
        plan_only: !!v.plan_only,
        abc: v.abc?.trim() ? v.abc : undefined,
        cfg_scale: typeof v.cfg_scale === 'number' ? v.cfg_scale : undefined,
        abc_sampling: nonEmpty(v.abc_sampling),
        semantic_sampling: nonEmpty(v.semantic_sampling),
      });
      setSubmittedTaskId(result.taskId);
      message.success(count > 1 ? t('ui.module.submittedN', { n: count }) : t('ui.module.submitted'));
    } catch (e) {
      message.error(`${t('ui.mod.submitFailed')}: ${(e as Error).message}`);
    }
  }

  const formNode = (
    <Form
      form={form}
      layout="vertical"
      requiredMark={false}
      initialValues={{
        title: pick(EXAMPLE).title,
        style: EXAMPLE_STYLE,
        lyrics: pick(EXAMPLE).lyrics,
        cot: 'full',
        seed: 12300,
        duration_seconds: 0,
        output_format: 'flac',
        plan_only: false,
        abc_sampling: {},
        semantic_sampling: {},
      }}
    >
      <Composer
        main={
          <>
            <TitleField>
              <Form.Item name="title" noStyle>
                <Input variant="borderless" placeholder={t('ui.mod.titlePh')} aria-label={t('ui.module.title')} />
              </Form.Item>
            </TitleField>
            <p className="creator-guide">{t('ui.refine.musicGuide')}</p>
            <FieldGroup title={t('ui.module.lyrics')}>
              <Space.Compact block style={{ marginBottom: 8 }}>
                <Input size="small" value={theme} onChange={(e) => setTheme(e.target.value)} placeholder={t('ui.mod.lyricsThemePh')} />
                <Select
                  size="small"
                  value={lang}
                  onChange={setLang}
                  style={{ width: 96 }}
                  options={[
                    { value: 'zh', label: t('ui.mod.zh') },
                    { value: 'en', label: t('ui.mod.en') },
                    { value: 'mixed', label: t('ui.mod.mixed') },
                  ]}
                />
                <AssistButton
                  label={lyricsAssist.isPending ? t('ui.module.assisting') : t('ui.module.aiAssist')}
                  loading={lyricsAssist.isPending}
                  onClick={aiLyrics}
                />
              </Space.Compact>
              <Form.Item name="lyrics" rules={[{ required: true, whitespace: true, message: t('ui.mod.lyricsRequired') }]}>
                <LyricsEditor />
              </Form.Item>
            </FieldGroup>
          </>
        }
        aside={
          <>
            <FieldGroup title={t('ui.module.style')}>
              <Space.Compact block style={{ marginBottom: 8 }}>
                <Input
                  size="small"
                  value={styleBrief}
                  onChange={(e) => setStyleBrief(e.target.value)}
                  placeholder={t('ui.mod.styleBriefPh')}
                />
                <AssistButton
                  label={styleAssist.isPending ? t('ui.module.assisting') : t('ui.module.aiAssist')}
                  loading={styleAssist.isPending}
                  onClick={aiStyle}
                />
              </Space.Compact>
              <Form.Item name="style" rules={[{ required: true, type: 'array', min: 1, message: t('ui.mod.styleRequired') }]}>
                <Select
                  mode="tags"
                  tokenSeparators={[',', '，']}
                  placeholder={t('ui.mod.stylePh')}
                  options={STYLE_PRESETS.map((s) => ({ value: s, label: s }))}
                />
              </Form.Item>
            </FieldGroup>

            <Form.Item name="duration_seconds" label={t('ui.module.duration')} extra={t('ui.mod.durationHint')}>
              <InputNumber<number>
                min={0}
                max={600}
                step={10}
                style={{ width: '100%' }}
                formatter={(v) => (Number(v) > 0 ? String(v) : t('ui.mod.durationAuto'))}
                parser={(v) => (/^\d+$/.test(String(v ?? '').trim()) ? Number(String(v).trim()) : 0)}
              />
            </Form.Item>
            <Form.Item name="seed" label={t('ui.module.seed')}>
              <SeedInput />
            </Form.Item>
            <Form.Item name="output_format" label={t('ui.module.format')}>
              <Select
                options={[
                  { value: 'flac', label: 'FLAC' },
                  { value: 'wav', label: 'WAV' },
                  { value: 'mp3', label: 'MP3' },
                ]}
              />
            </Form.Item>
            <Collapse
              ghost
              size="small"
              style={{ margin: '4px -12px 0' }}
              items={[
                {
                  key: 'adv',
                  label: <span className="eyebrow">{t('ui.common.advanced')}</span>,
                  children: (
                    <>
                      <Alert type="info" showIcon style={{ marginBottom: 12 }} title={t('ui.mod.partialHint')} />
                      <Form.Item name="cot" label={partial(t('ui.module.cot'))}>
                        <Segmented
                          block
                          size="small"
                          options={[
                            { value: 'full', label: t('ui.mod.cotFull') },
                            { value: 'melody', label: t('ui.mod.cotMelody') },
                            { value: 'off', label: t('ui.mod.cotOff') },
                          ]}
                        />
                      </Form.Item>
                      <Form.Item
                        name="plan_only"
                        label={partial(t('ui.module.planOnly'))}
                        valuePropName="checked"
                        extra={t('ui.mod.planOnlyHint')}
                      >
                        <Switch />
                      </Form.Item>

                      <Form.Item
                        label={
                          <Space>
                            {partial(t('ui.module.cfg'))}
                            <span className="mono">{typeof cfg === 'number' ? cfg.toFixed(2) : t('ui.mod.cfgDefault')}</span>
                            {typeof cfg === 'number' && (
                              <Button size="small" type="link" onClick={() => form.setFieldValue('cfg_scale', undefined)}>
                                {t('ui.mod.cfgClear')}
                              </Button>
                            )}
                          </Space>
                        }
                      >
                        <Form.Item name="cfg_scale" noStyle>
                          <Slider min={0} max={3} step={0.01} marks={{ 1: '1.0', 1.2: '1.2' }} />
                        </Form.Item>
                      </Form.Item>
                      <Form.Item name="abc" label={partial(t('ui.module.abc'))}>
                        <Input.TextArea
                          autoSize={{ minRows: 3, maxRows: 12 }}
                          className="mono"
                          style={{ fontSize: 12 }}
                          placeholder={t('ui.mod.abcPh')}
                        />
                      </Form.Item>
                      <Form.Item name="abc_sampling" label={partial(t('ui.module.samplingAbc'))}>
                        <SamplingEditor defaults={DEFAULT_ABC_SAMPLING} />
                      </Form.Item>
                      <Form.Item name="semantic_sampling" label={partial(t('ui.module.samplingSem'))}>
                        <SamplingEditor defaults={DEFAULT_SEMANTIC_SAMPLING} />
                      </Form.Item>
                    </>
                  ),
                },
              ]}
            />
          </>
        }
        action={
          <>
            <DrawCount value={count} onChange={setCount} />
            <Button type="primary" size="large" className="composer-submit" loading={generate.isPending} onClick={submit}>
              {planOnly ? t('ui.module.planOnly') : t('ui.common.submit')}
            </Button>
          </>
        }
      />
    </Form>
  );

  return (
    <ModuleShell
      submittedTaskId={submittedTaskId}
      module="music"
      eyebrow="Lyrics + style → song"
      sub={t('ui.home.musicDesc')}
      form={formNode}
    />
  );
}
