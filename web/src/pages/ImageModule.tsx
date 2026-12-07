import { useMemo, useState } from 'react';
import { App as AntApp, Button, Collapse, Form, Input, InputNumber, Select, Slider, Space, Tag, Typography, Alert } from 'antd';
import { useTranslation } from 'react-i18next';
import { IMAGE_MODELS, IMAGE_ASPECTS, imageSize } from '@kiloframe/shared';
import { useAssist, useGenerate } from '../lib/hooks';
import { pick } from '../lib/i18n';
import { PromptIdeas } from '../components/module/PromptIdeas';
import { AssetPicker } from '../components/AssetPicker';
import { ModuleShell, FieldGroup, Composer, TitleField, DrawCount } from '../components/module/ModuleShell';
import { AspectPicker, ResolutionPicker } from '../components/module/FramePicker';
import { useReuseFromTask } from '../lib/taskInput';
import { SeedInput, AssistButton } from '../components/module/fields';
import { assistError, randomSeed } from '../components/module/utils';

// Long-edge presets (multiples of 32: model output is 32-aligned, so preview matches output)
const LONG_EDGES = [
  { value: 1024, zh: '1K', en: '1K' },
  { value: 1344, zh: '1.3K 推荐', en: '1.3K' },
  { value: 1536, zh: '1.5K', en: '1.5K' },
  { value: 2048, zh: '2K 高清', en: '2K' },
];

export default function ImageModule() {
  const { t } = useTranslation();
  const { message } = AntApp.useApp();
  const [form] = Form.useForm();
  const generate = useGenerate();
  const [submittedTaskId, setSubmittedTaskId] = useState<string | null>(null);
  const [count, setCount] = useState(1);
  const assist = useAssist();
  const modelId: string = Form.useWatch('model_id', form) ?? IMAGE_MODELS[0].id;
  const aspect: string = Form.useWatch('aspect', form) ?? '1:1';
  const preset = useMemo(() => IMAGE_MODELS.find((m) => m.id === modelId) ?? IMAGE_MODELS[0], [modelId]);
  useReuseFromTask('image', form);

  async function expand() {
    const input = String(form.getFieldValue('prompt') ?? '').trim();
    if (!input) return message.warning(t('ui.mod.briefRequired'));
    try {
      const text = await assist.mutateAsync({ kind: 'image_prompt', input });
      form.setFieldValue('prompt', text);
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
        module: 'image',
        count,
        title: v.title,
        prompt: v.prompt,
        model_id: v.model_id,
        aspect: v.aspect,
        long_edge: Math.min(v.long_edge, preset.maxEdge),
        num_images: v.num_images,
        seed: v.seed ?? undefined,
        negative_prompt: v.negative_prompt,
        steps: v.steps || 0,
        guidance_scale: v.guidance_scale ?? undefined,
        editAssetId: preset.supportsEdit ? (v.editAssetId ?? null) : null,
      });
      setSubmittedTaskId(result.taskId);
      message.success(count > 1 ? t('ui.module.submittedN', { n: count }) : t('ui.module.submitted'));
      form.setFieldValue('seed', randomSeed());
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
        model_id: IMAGE_MODELS[0].id,
        aspect: '1:1',
        long_edge: 1344,
        num_images: 1,
        seed: randomSeed(),
        steps: 0,
        prompt: t('ui.design.botanical'),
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
            <p className="creator-guide">{t('ui.refine.imageGuide')}</p>
            <Form.Item
              name="prompt"
              rules={[{ required: true, message: t('ui.mod.promptRequired') }]}
              label={
                <Space>
                  {t('ui.module.prompt')}
                  <AssistButton
                    label={assist.isPending ? t('ui.module.assisting') : t('ui.module.aiExpand')}
                    loading={assist.isPending}
                    onClick={expand}
                  />
                </Space>
              }
            >
              <Input.TextArea className="manuscript-text" autoSize={{ minRows: 8, maxRows: 14 }} placeholder={t('ui.mod.promptPh')} />
            </Form.Item>
            <Collapse
              ghost
              className="creation-ideas"
              items={[
                {
                  key: 'ideas',
                  label: t('ui.asynccreator.ideas'),
                  children: (
                    <>
                      <PromptIdeas
                        ideas={[t('ui.refine.imageIdea1'), t('ui.refine.imageIdea2')]}
                        onSelect={(idea) => form.setFieldValue('prompt', idea)}
                      />
                    </>
                  ),
                },
              ]}
            />
          </>
        }
        aside={
          <>
            <Form.Item
              name="model_id"
              label={t('ui.module.model')}
              extra={
                <Space size={4} wrap style={{ marginTop: 4 }}>
                  <Tag variant="filled">
                    {t('ui.mod.license')}: {preset.license}
                  </Tag>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {pick(preset.note)}
                  </Typography.Text>
                </Space>
              }
            >
              <Select
                onChange={(id) => {
                  const model = IMAGE_MODELS.find((item) => item.id === id);
                  if (model && form.getFieldValue('long_edge') > model.maxEdge)
                    form.setFieldValue('long_edge', [...LONG_EDGES].reverse().find((edge) => edge.value <= model.maxEdge)?.value ?? 1024);
                }}
                options={IMAGE_MODELS.map((m) => ({
                  value: m.id,
                  label: (
                    <Space>
                      <b>{m.name}</b>
                      <span className="mono" style={{ color: 'var(--ink-3)' }}>
                        {m.id}
                      </span>
                    </Space>
                  ),
                }))}
              />
            </Form.Item>
            <Form.Item name="aspect" label={t('ui.module.aspect')}>
              <AspectPicker ratios={Object.keys(IMAGE_ASPECTS)} />
            </Form.Item>
            <Form.Item name="long_edge" label={t('ui.module.resolution')} extra={t('ui.module.resolutionHint')}>
              <ResolutionPicker
                options={LONG_EDGES.map((o) => ({
                  value: o.value,
                  label: pick(o),
                  size: imageSize(aspect, o.value),
                  disabled: o.value > preset.maxEdge,
                  note: o.value > preset.maxEdge ? `${preset.name} ≤ ${preset.maxEdge}px` : undefined,
                }))}
              />
            </Form.Item>
            <Collapse
              ghost
              size="small"
              style={{ margin: '8px -12px' }}
              items={[
                {
                  key: 'adv',
                  label: <span className="eyebrow">{t('ui.common.advanced')}</span>,
                  children: (
                    <>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 12 }}>
                        <Form.Item name="num_images" label={t('ui.module.count')}>
                          <InputNumber min={1} max={4} precision={0} style={{ width: '100%' }} />
                        </Form.Item>
                        <Form.Item name="seed" label={t('ui.module.seed')}>
                          <SeedInput />
                        </Form.Item>
                      </div>
                      <FieldGroup title={t('ui.module.editImage')}>
                        {!preset.supportsEdit && (
                          <Alert type="info" showIcon style={{ marginBottom: 8 }} title={t('ui.mod.editUnsupported')} />
                        )}
                        <Form.Item name="editAssetId" noStyle>
                          {preset.supportsEdit ? <AssetPickerField /> : <div />}
                        </Form.Item>
                      </FieldGroup>

                      <Form.Item name="negative_prompt" label={t('ui.module.negative')}>
                        <Input.TextArea autoSize={{ minRows: 2, maxRows: 6 }} placeholder={t('ui.mod.negativePh')} />
                      </Form.Item>
                      <Form.Item name="steps" label={t('ui.module.steps')} extra={t('ui.mod.defaultSteps', { n: preset.steps })}>
                        <InputNumber min={0} max={100} precision={0} style={{ width: '100%' }} />
                      </Form.Item>
                      <Form.Item
                        name="guidance_scale"
                        label={t('ui.module.guidance')}
                        extra={preset.guidance === null ? t('ui.mod.cfgDefault') : `${t('ui.mod.cfgDefault')} (${preset.guidance})`}
                      >
                        <Slider min={0} max={10} step={0.1} />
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
              {t('ui.design.generate', { kind: t('ui.nav.image') })}
            </Button>
          </>
        }
      />
    </Form>
  );

  return (
    <ModuleShell
      submittedTaskId={submittedTaskId}
      module="image"
      eyebrow="Text / image → image"
      sub={t('ui.home.imageDesc')}
      form={formNode}
    />
  );
}

/** Form.Item wrapper for AssetPicker (value/onChange injected) */
function AssetPickerField({ value, onChange }: { value?: string | null; onChange?: (v: string | null) => void }) {
  return <AssetPicker kind="image" value={value} onChange={(v) => onChange?.(v)} />;
}
