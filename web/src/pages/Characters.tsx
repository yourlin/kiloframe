import { useState } from 'react';
import { App as AntApp, Button, Drawer, Empty, Form, Image, Input, Popconfirm, Segmented, Select, Space, Tag, Typography } from 'antd';
import { DeleteOutlined, PlusOutlined, UserOutlined, AppstoreOutlined, SmileOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { pick, registerStrings } from '../lib/i18n';
import { TTS_VOICES } from '@kiloframe/shared';
import { useProject } from '../lib/project';
import { charImageUrl, mainOf, useCharacters, type Character, type CharImage } from '../lib/characters';
import { PageHead } from '../components/PageHead';
import { AssetPicker } from '../components/AssetPicker';

registerStrings({
  zh: {
    chars: {
      eyebrow: 'Characters · 角色库',
      title: '角色库',
      sub: '跨项目复用的角色：固定的外貌描述 + 参考图 / 三视图 / 表情九宫格。在工作流里用「角色」节点接到提示词和首帧，保证每个镜头里是同一个人。',
      section: '素材',
      create: '新建角色',
      pick: '选择角色',
      none: '角色库是空的：在「角色库」页面新建',
      empty: '还没有角色',
      name: '角色名',
      appearance: '外貌描述（每次生成原样复用）',
      appearancePh: '如：二十出头的女孩，齐肩黑色短发，左眼角一颗泪痣，穿米色风衣、白色运动鞋',
      persona: '人设（性格、背景，可选）',
      voice: '预置音色（没有声音样本时使用）',
      sample: '声音样本（声音克隆）',
      sampleHint: '选一段 5–15 秒、只有这个人说话的清晰录音。「配音」节点选这个角色时会克隆这个声音（CosyVoice3）。',
      sampleSet: '已设置声音样本',
      sampleNone: '未设置：用上面的预置音色',
      sampleText: '样本原文（可选，不填会在第一次配音时自动识别）',
      sampleRemove: '移除样本',
      save: '保存',
      saved: '已保存',
      images: '图片',
      add: '从作品库添加',
      addAs: '添加为',
      role: { main: '主参考图', turnaround: '三视图', expressions: '表情九宫格', other: '其他' },
      genTurn: '生成三视图',
      genFace: '生成表情九宫格',
      genHint: '用主参考图 + 外貌描述在当前项目生成，完成后自动存入这个角色',
      started: '已提交，完成后自动存入角色',
      del: '删除角色',
      delConfirm: '删除角色和它的所有图片？（作品库里的原图不受影响）',
      noImages: '还没有图片：先从作品库添加一张主参考图',
    },
  },
  en: {
    chars: {
      eyebrow: 'Characters',
      title: 'Characters',
      sub: 'Reusable characters across projects: a fixed appearance description plus reference / turnaround / expression sheets. Use the Character node in workflows so every shot shows the same person.',
      section: 'Assets',
      create: 'New character',
      pick: 'Pick a character',
      none: 'No characters yet — create one on the Characters page',
      empty: 'No characters yet',
      name: 'Name',
      appearance: 'Appearance (reused verbatim in every prompt)',
      appearancePh: 'e.g. early twenties, shoulder-length black bob, a beauty mark under the left eye, beige trench coat, white sneakers',
      persona: 'Persona (optional)',
      voice: 'Preset voice (used when there is no voice sample)',
      sample: 'Voice sample (cloning)',
      sampleHint: 'A clean 5–15 s recording of only this person. Text to Speech clones this voice (CosyVoice3) for the character.',
      sampleSet: 'Voice sample set',
      sampleNone: 'Not set: the preset voice above is used',
      sampleText: 'Sample transcript (optional — auto-transcribed on first use)',
      sampleRemove: 'Remove sample',
      save: 'Save',
      saved: 'Saved',
      images: 'Images',
      add: 'Add from Library',
      addAs: 'Add as',
      role: { main: 'Main reference', turnaround: 'Turnaround', expressions: 'Expressions', other: 'Other' },
      genTurn: 'Generate turnaround',
      genFace: 'Generate expressions',
      genHint: 'Generated in the current project from the main reference + appearance, then saved to this character',
      started: 'Submitted — it will be saved to the character when done',
      del: 'Delete character',
      delConfirm: 'Delete the character and its images? (Originals in the Library stay)',
      noImages: 'No images yet — add a main reference from the Library first',
    },
  },
});

function Editor({ c, onClose }: { c: Character | null; onClose(): void }) {
  const { t } = useTranslation();
  const { message } = AntApp.useApp();
  const qc = useQueryClient();
  const { projectId } = useProject();
  const [form] = Form.useForm();
  const [role, setRole] = useState<CharImage['role']>('main');
  const refresh = () => qc.invalidateQueries({ queryKey: ['characters'] });
  if (!c) return null;
  return (
    <div className="char-editor">
      <Form
        form={form}
        layout="vertical"
        initialValues={{ name: c.name, appearance: c.appearance, persona: c.persona, voice: c.voice ?? undefined }}
        onFinish={async (v) => {
          await api(`/api/characters/${c.id}`, { method: 'PATCH', body: v });
          message.success(t('ui.chars.saved'));
          refresh();
        }}
      >
        <Form.Item name="name" label={t('ui.chars.name')} rules={[{ required: true }]}>
          <Input />
        </Form.Item>
        <Form.Item name="appearance" label={t('ui.chars.appearance')}>
          <Input.TextArea autoSize={{ minRows: 2, maxRows: 6 }} placeholder={t('ui.chars.appearancePh')} />
        </Form.Item>
        <Form.Item name="persona" label={t('ui.chars.persona')}>
          <Input.TextArea autoSize={{ minRows: 2, maxRows: 6 }} />
        </Form.Item>
        <Form.Item name="voice" label={t('ui.chars.voice')}>
          <Select allowClear options={TTS_VOICES.map((v) => ({ value: v.value, label: pick(v.label) }))} />
        </Form.Item>
        <Button type="primary" htmlType="submit">
          {t('ui.chars.save')}
        </Button>
      </Form>
      <div className="eyebrow" style={{ margin: '22px 0 6px' }}>
        {t('ui.chars.sample')}
      </div>
      <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginBottom: 8 }}>
        {t('ui.chars.sampleHint')}
      </Typography.Paragraph>
      <Space wrap>
        <Tag color={c.hasVoiceSample ? 'green' : undefined} variant="filled">
          {c.hasVoiceSample ? t('ui.chars.sampleSet') : t('ui.chars.sampleNone')}
        </Tag>
        <AssetPicker
          kind="audio"
          label={t('ui.chars.sample')}
          value={null}
          onChange={async (assetId) => {
            if (!assetId) return;
            try {
              await api(`/api/characters/${c.id}/voice-sample`, { method: 'PUT', body: { assetId } });
              refresh();
            } catch (e) {
              message.error((e as Error).message);
            }
          }}
        />
        {c.hasVoiceSample && (
          <Button
            size="small"
            danger
            type="text"
            onClick={async () => {
              await api(`/api/characters/${c.id}/voice-sample`, { method: 'PUT', body: { assetId: null } });
              refresh();
            }}
          >
            {t('ui.chars.sampleRemove')}
          </Button>
        )}
      </Space>
      {c.hasVoiceSample && (
        <Input.TextArea
          style={{ marginTop: 8 }}
          autoSize={{ minRows: 1, maxRows: 4 }}
          placeholder={t('ui.chars.sampleText')}
          defaultValue={c.voiceText}
          onBlur={async (e) => {
            await api(`/api/characters/${c.id}/voice-sample`, { method: 'PATCH', body: { text: e.target.value } });
            refresh();
          }}
        />
      )}
      <div className="eyebrow" style={{ margin: '22px 0 8px' }}>
        {t('ui.chars.images')}
      </div>
      {c.images.length === 0 && <Typography.Text type="secondary">{t('ui.chars.noImages')}</Typography.Text>}
      <div className="char-images">
        <Image.PreviewGroup>
          {c.images.map((im) => (
            <div key={im.id} className="char-image">
              <Image src={charImageUrl(c.id, im.id)} />
              <div className="char-image-bar">
                <Tag variant="filled" color={im.role === 'main' ? 'gold' : undefined}>
                  {t(`chars.role.${im.role}`)}
                </Tag>
                <Button
                  size="small"
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={async () => {
                    await api(`/api/characters/${c.id}/images/${im.id}`, { method: 'DELETE' });
                    refresh();
                  }}
                />
              </div>
            </div>
          ))}
        </Image.PreviewGroup>
      </div>
      <Space wrap style={{ marginTop: 12 }}>
        <span>{t('ui.chars.addAs')}</span>
        <Segmented
          size="small"
          value={role}
          onChange={(v) => setRole(v as CharImage['role'])}
          options={(['main', 'turnaround', 'expressions', 'other'] as const).map((r) => ({ value: r, label: t(`chars.role.${r}`) }))}
        />
        <AssetPicker
          kind="image"
          label={t('ui.chars.add')}
          value={null}
          onChange={async (assetId) => {
            if (!assetId) return;
            try {
              await api(`/api/characters/${c.id}/images`, { body: { assetId, role } });
              refresh();
            } catch (e) {
              message.error((e as Error).message);
            }
          }}
        />
      </Space>
      <div style={{ marginTop: 18 }}>
        <Space wrap>
          {(['turnaround', 'expressions'] as const).map((kind) => (
            <Button
              key={kind}
              icon={kind === 'turnaround' ? <AppstoreOutlined /> : <SmileOutlined />}
              disabled={!projectId}
              onClick={async () => {
                try {
                  await api(`/api/characters/${c.id}/sheet`, { body: { projectId, kind } });
                  message.success(t('ui.chars.started'));
                  qc.invalidateQueries({ queryKey: ['tasks'] });
                } catch (e) {
                  message.error((e as Error).message);
                }
              }}
            >
              {t(kind === 'turnaround' ? 'chars.genTurn' : 'chars.genFace')}
            </Button>
          ))}
        </Space>
        <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginTop: 6 }}>
          {t('ui.chars.genHint')}
        </Typography.Paragraph>
      </div>
      <Popconfirm
        title={t('ui.chars.delConfirm')}
        onConfirm={async () => {
          await api(`/api/characters/${c.id}`, { method: 'DELETE' });
          refresh();
          onClose();
        }}
      >
        <Button danger type="text" icon={<DeleteOutlined />} style={{ marginTop: 18 }}>
          {t('ui.chars.del')}
        </Button>
      </Popconfirm>
    </div>
  );
}

export default function Characters() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data = [] } = useCharacters();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = data.find((c) => c.id === openId) ?? null;
  return (
    <div className="collection-page characters-page">
      <PageHead
        eyebrow={t('ui.chars.eyebrow')}
        section={t('ui.chars.section')}
        title={t('ui.chars.title')}
        sub={t('ui.chars.sub')}
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={async () => {
              const r = await api<{ character: Character }>('/api/characters', { body: { name: t('ui.chars.create') } });
              await qc.invalidateQueries({ queryKey: ['characters'] });
              setOpenId(r.character.id);
            }}
          >
            {t('ui.chars.create')}
          </Button>
        }
      />
      {data.length === 0 ? (
        <Empty style={{ marginTop: 80 }} description={t('ui.chars.empty')} />
      ) : (
        <div className="char-grid">
          {data.map((c) => {
            const m = mainOf(c);
            return (
              <button key={c.id} type="button" className="char-card" onClick={() => setOpenId(c.id)}>
                <div className="char-card-img">{m ? <img src={charImageUrl(c.id, m.id)} alt={c.name} /> : <UserOutlined />}</div>
                <div className="char-card-body">
                  <b>{c.name}</b>
                  <span>{c.appearance || '—'}</span>
                  <span className="mono">
                    {c.images.length} ·{' '}
                    {c.images
                      .map((i) => t(`chars.role.${i.role}`))
                      .filter((v, i, a) => a.indexOf(v) === i)
                      .join(' / ')}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
      <Drawer
        open={!!open}
        width={560}
        onClose={() => setOpenId(null)}
        title={<span className="display">{open?.name}</span>}
        destroyOnHidden
      >
        <Editor key={open?.id} c={open} onClose={() => setOpenId(null)} />
      </Drawer>
    </div>
  );
}
