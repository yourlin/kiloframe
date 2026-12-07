import { useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { Collapse, App as AntApp, Button, Form, Input, Select, Segmented, Slider, Space, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import { VIDEO_ASPECTS, MODEL_VARIANTS, VIDEO_RESOLUTIONS, videoSize } from '@kiloframe/shared';
import { useAssist, useGenerate, useSystem } from '../lib/hooks';
import { pick } from '../lib/i18n';
import { AspectPicker, ResolutionPicker } from '../components/module/FramePicker';
import { PromptIdeas } from '../components/module/PromptIdeas';
import { AssetPicker } from '../components/AssetPicker';
import { ModuleShell, FieldGroup, Composer, TitleField, DrawCount } from '../components/module/ModuleShell';
import { useReuseFromTask } from '../lib/taskInput';
import { SeedInput, AssistButton } from '../components/module/fields';
import { assistError, randomSeed } from '../components/module/utils';

type Kind = 'image' | 'video' | 'audio';
function PickerField({
  kind,
  value,
  onChange,
  label,
}: {
  kind: Kind;
  value?: string | null;
  onChange?: (v: string | null) => void;
  label?: string;
}) {
  return <AssetPicker kind={kind} value={value} onChange={(v) => onChange?.(v)} label={label} />;
}

const DIRECTOR_LANGS = ['Chinese', 'English', 'Japanese', 'Korean', 'French', 'Spanish'];

export default function VideoModule() {
  const { t } = useTranslation();
  const { message } = AntApp.useApp();
  const [form] = Form.useForm();
  const [params, setParams] = useSearchParams();
  const generate = useGenerate();
  const [submittedTaskId, setSubmittedTaskId] = useState<string | null>(null);
  const [count, setCount] = useState(1);
  const [editorMode, setEditorMode] = useState(() => (params.has('from') ? 'storyboard' : 'idea'));
  const assist = useAssist();
  const location = useLocation();
  const [brief, setBrief] = useState(() => (location.state as { creativeBrief?: string } | null)?.creativeBrief ?? '');
  const [lang, setLang] = useState('Chinese');

  // Arrived from the image module via "Use as first frame"
  useEffect(() => {
    const first = params.get('first');
    if (first) {
      form.setFieldsValue({ firstFrameAssetId: first, task: 'auto' });
      params.delete('first');
      setParams(params, { replace: true });
    }
  }, [params, setParams, form]);

  useReuseFromTask('video', form);
  // The deployed variant sets the resolution cap (variant maxShortEdge, else 544p for stable-diffusion.cpp runtimes); no cap in demo mode
  const { data: sys } = useSystem();
  const vmod = sys?.modules?.video;
  const vvar = MODEL_VARIANTS.find((v) => v.id === vmod?.variantId);
  const maxShortEdge = vmod?.provider === 'sagemaker' ? (vvar?.maxShortEdge ?? (vvar?.runtime === 'sdcpp' ? 544 : 768)) : 768;
  useEffect(() => {
    if ((form.getFieldValue('short_edge') ?? 768) > maxShortEdge) form.setFieldValue('short_edge', maxShortEdge);
  }, [maxShortEdge, form]);
  const watch = Form.useWatch([], form) ?? {};
  const hasFirst = !!watch.firstFrameAssetId;
  const hasLast = !!watch.lastFrameAssetId;
  const hasRef = !!(watch.refImageAssetId || watch.refVideoAssetId || watch.refAudioAssetId);
  const autoTask = hasRef ? 'ref2va' : hasFirst || hasLast ? 'fl2va' : 't2va';

  async function direct() {
    if (!brief.trim()) return message.warning(t('ui.mod.briefRequired'));
    const task = form.getFieldValue('task');
    const mode =
      task === 'auto'
        ? hasRef
          ? 'ref2va'
          : hasFirst && hasLast
            ? 'fl2va'
            : hasFirst
              ? 'i2va'
              : 't2va'
        : task === 'fl2va' && !hasLast
          ? 'i2va'
          : task;
    try {
      const text = await assist.mutateAsync({
        kind: 'video_director',
        input: brief,
        duration: form.getFieldValue('duration_seconds'),
        mode,
        hasFirstFrame: hasFirst,
        language: lang,
      });
      form.setFieldValue('prompt', text);
      setEditorMode('storyboard');
      message.success(t('ui.mod.aiFilled'));
    } catch (e) {
      message.error(assistError(e));
    }
  }

  async function submit() {
    setEditorMode('storyboard');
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
        module: 'video',
        count,
        title: v.title,
        prompt: v.prompt,
        task: v.task,
        duration_seconds: v.duration_seconds,
        aspect_ratio: v.aspect_ratio,
        short_edge: v.short_edge,
        seed: v.seed ?? undefined,
        firstFrameAssetId: v.firstFrameAssetId ?? null,
        lastFrameAssetId: v.lastFrameAssetId ?? null,
        refImageAssetId: v.refImageAssetId ?? null,
        refVideoAssetId: v.refVideoAssetId ?? null,
        refAudioAssetId: v.refAudioAssetId ?? null,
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
      initialValues={{ task: 'auto', duration_seconds: 5, aspect_ratio: '16:9', short_edge: 480, seed: randomSeed() }}
    >
      <Composer
        main={
          <>
            <TitleField>
              <Form.Item name="title" noStyle>
                <Input variant="borderless" placeholder={t('ui.mod.titlePh')} aria-label={t('ui.module.title')} />
              </Form.Item>
            </TitleField>
            <p className="creator-guide">{t('ui.refine.videoGuide')}</p>
            <Segmented
              className="storyboard-mode"
              block
              value={editorMode}
              onChange={(v) => setEditorMode(String(v))}
              options={[
                { value: 'idea', label: t('ui.refine.inspiration') },
                { value: 'storyboard', label: t('ui.refine.storyboard') },
              ]}
            />
            <div hidden={editorMode !== 'idea'}>
              <PromptIdeas ideas={[t('ui.refine.videoIdea')]} onSelect={setBrief} />
              <Form.Item label={t('ui.module.brief')} style={{ marginBottom: 8 }}>
                <Input.TextArea
                  value={brief}
                  onChange={(e) => setBrief(e.target.value)}
                  autoSize={{ minRows: 2, maxRows: 5 }}
                  placeholder={t('ui.mod.directorBriefPh')}
                />
              </Form.Item>
              <Space style={{ marginBottom: 12 }} wrap>
                <Select
                  size="small"
                  value={lang}
                  onChange={setLang}
                  style={{ width: 120 }}
                  options={DIRECTOR_LANGS.map((l) => ({ value: l, label: l }))}
                />
                <AssistButton
                  label={assist.isPending ? t('ui.module.assisting') : t('ui.module.aiDirector')}
                  loading={assist.isPending}
                  onClick={direct}
                />
              </Space>
            </div>
            <div hidden={editorMode !== 'storyboard'}>
              <Form.Item
                name="prompt"
                label={t('ui.mod.structuredPrompt')}
                rules={[{ required: true, message: t('ui.mod.promptRequired') }]}
              >
                <Input.TextArea
                  autoSize={{ minRows: 8, maxRows: 16 }}
                  className="mono manuscript-text"
                  style={{ fontSize: 12 }}
                  placeholder={t('ui.mod.structuredPh')}
                />
              </Form.Item>
            </div>
          </>
        }
        aside={
          <>
            <Form.Item
              name="task"
              label={t('ui.module.task')}
              extra={watch.task === 'auto' ? <span className="mono">→ {autoTask}</span> : undefined}
            >
              <Select
                options={[
                  { value: 'auto', label: t('ui.mod.taskAuto') },
                  { value: 't2va', label: t('ui.mod.taskT2va') },
                  { value: 'fl2va', label: t('ui.mod.taskFl2va') },
                  { value: 'ref2va', label: t('ui.mod.taskRef2va') },
                ]}
              />
            </Form.Item>
            <Form.Item name="aspect_ratio" label={t('ui.module.aspect')}>
              <AspectPicker ratios={VIDEO_ASPECTS.filter((a) => a !== 'auto')} allowAuto />
            </Form.Item>
            <Form.Item name="short_edge" label={t('ui.module.resolution')} extra={t('ui.module.videoResHint')}>
              <ResolutionPicker
                options={VIDEO_RESOLUTIONS.map((r) => ({
                  value: r.shortEdge,
                  label: pick(r.name),
                  size: videoSize(watch.aspect_ratio ?? '16:9', r.shortEdge),
                  note: pick(r.note),
                  disabled: r.shortEdge > maxShortEdge,
                }))}
              />
            </Form.Item>
            <Form.Item name="duration_seconds" label={`${t('ui.module.duration')} · ${watch.duration_seconds ?? 8}s`}>
              <Slider min={1} max={15} step={1} marks={{ 1: '1s', 5: '5s', 15: '15s' }} />
            </Form.Item>
            <Collapse
              ghost
              className="creation-advanced"
              items={[
                {
                  key: 'references',
                  label: t('ui.common.advanced'),
                  children: (
                    <>
                      {' '}
                      <Form.Item name="seed" label={t('ui.module.seed')}>
                        <SeedInput />
                      </Form.Item>
                      <FieldGroup title={t('ui.mod.conditions')}>
                        <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
                          {t('ui.mod.conditionsHint')}
                        </Typography.Paragraph>
                        <div className="aside-pair">
                          <Form.Item name="firstFrameAssetId" label={t('ui.module.firstFrame')}>
                            <PickerField kind="image" />
                          </Form.Item>
                          <Form.Item name="lastFrameAssetId" label={t('ui.module.lastFrame')}>
                            <PickerField kind="image" />
                          </Form.Item>
                        </div>
                        <Form.Item name="refImageAssetId" label={t('ui.module.refImage')}>
                          <PickerField kind="image" />
                        </Form.Item>
                        <Form.Item name="refVideoAssetId" label={t('ui.module.refVideo')}>
                          <PickerField kind="video" />
                        </Form.Item>
                        <Form.Item name="refAudioAssetId" label={t('ui.module.refAudio')}>
                          <PickerField kind="audio" />
                        </Form.Item>
                      </FieldGroup>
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
              {t('ui.design.generate', { kind: t('ui.nav.video') })}
            </Button>
          </>
        }
      />
    </Form>
  );

  return (
    <ModuleShell
      submittedTaskId={submittedTaskId}
      module="video"
      eyebrow="Text / image → video"
      sub={t('ui.home.videoDesc')}
      form={formNode}
    />
  );
}
