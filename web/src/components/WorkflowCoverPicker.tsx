import { useState } from 'react';
import { App, Button, Modal, Space, Upload } from 'antd';
import { PictureOutlined, UploadOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { WORKFLOW_COVERS } from '@kiloframe/shared';
import { api } from '../lib/api';
import { pick, registerStrings } from '../lib/i18n';

registerStrings({
  zh: {
    workflowCover: {
      title: '设置封面',
      saved: '封面已保存',
      presets: '选择封面',
      upload: '上传图片',
      hint: '支持 JPG、PNG、WebP，最大 5 MB。建议使用横向图片，封面以 16:9 居中显示。',
      reset: '恢复默认',
      save: '保存封面',
      invalid: '请选择 5 MB 以内的 JPG、PNG 或 WebP 图片',
      preview: '封面预览',
      own: '内置模板的自定义封面仅对你可见。',
    },
  },
  en: {
    workflowCover: {
      title: 'Set cover',
      saved: 'Cover saved',
      presets: 'Choose artwork',
      upload: 'Upload image',
      hint: 'JPG, PNG or WebP, up to 5 MB. Landscape images are shown at 16:9 with a centered crop.',
      reset: 'Reset cover',
      save: 'Save cover',
      invalid: 'Choose a JPG, PNG or WebP image up to 5 MB',
      preview: 'Cover preview',
      own: 'Custom covers for built-in templates are visible only to you.',
    },
  },
});
export interface CoverTarget {
  kind: 'workflow' | 'template';
  id: string;
  name: string;
  coverUrl?: string | null;
  defaultCoverUrl?: string;
}

export function WorkflowCoverPicker({ target, onClose }: { target: CoverTarget | null; onClose: () => void }) {
  return target ? <CoverSession key={`${target.kind}:${target.id}`} target={target} onClose={onClose} /> : null;
}
function CoverSession({ target, onClose }: { target: CoverTarget; onClose: () => void }) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const qc = useQueryClient();
  // nosemgrep: react-props-in-state -- the selection is a draft seeded from the current cover; CoverSession is keyed by target so another target remounts it
  const [selected, setSelected] = useState<string | null>(target.coverUrl ?? null);
  const [saving, setSaving] = useState(false);
  async function save(form?: FormData) {
    if (!target) return;
    setSaving(true);
    try {
      await api(`/api/workflow-covers/${target.kind}/${encodeURIComponent(target.id)}`, {
        method: 'PUT',
        ...(form ? { form } : { body: { coverUrl: selected } }),
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['templates'] }),
        qc.invalidateQueries({ queryKey: ['workflows'] }),
        qc.invalidateQueries({ queryKey: ['workflow', target.id] }),
      ]);
      message.success(t('ui.workflowcover.saved'));
      onClose();
    } catch (error) {
      message.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal
      className="workflow-cover-modal"
      title={`${t('ui.workflowcover.title')} · ${target?.name ?? ''}`}
      open={!!target}
      onCancel={() => {
        if (!saving) onClose();
      }}
      width={680}
      centered
      styles={{ body: { maxHeight: 'calc(100dvh - 180px)', overflowY: 'auto' } }}
      confirmLoading={saving}
      okText={t('ui.workflowcover.save')}
      onOk={() => save()}
    >
      <img
        className="workflow-cover-preview"
        src={selected ?? target?.defaultCoverUrl ?? WORKFLOW_COVERS[4].url}
        alt={t('ui.workflowcover.preview')}
      />
      <p className="workflow-cover-hint">{t('ui.workflowcover.hint')}</p>
      {target?.kind === 'template' && !target.id.startsWith('u:') && <p className="workflow-cover-hint">{t('ui.workflowcover.own')}</p>}
      <div className="workflow-cover-options" role="group" aria-label={t('ui.workflowcover.presets')}>
        {WORKFLOW_COVERS.map((cover) => (
          <button
            key={cover.id}
            type="button"
            aria-pressed={selected === cover.url}
            disabled={saving}
            onClick={() => setSelected(cover.url)}
          >
            <img src={cover.url} alt="" />
            <span>{pick(cover.name)}</span>
          </button>
        ))}
      </div>
      <Space wrap style={{ marginTop: 16 }}>
        <Upload
          accept="image/jpeg,image/png,image/webp"
          showUploadList={false}
          disabled={saving}
          beforeUpload={(file) => {
            if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
              message.error(t('ui.workflowcover.invalid'));
              return false;
            }
            const form = new FormData();
            form.append('image', file);
            void save(form);
            return false;
          }}
        >
          <Button icon={<UploadOutlined />} loading={saving}>
            {t('ui.workflowcover.upload')}
          </Button>
        </Upload>
        <Button disabled={saving} onClick={() => setSelected(null)}>
          {t('ui.workflowcover.reset')}
        </Button>
      </Space>
    </Modal>
  );
}
export function CoverButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <Button
      size="small"
      type="text"
      icon={<PictureOutlined />}
      onClick={onClick}
      title={t('ui.workflowcover.title')}
      aria-label={t('ui.workflowcover.title')}
    />
  );
}
