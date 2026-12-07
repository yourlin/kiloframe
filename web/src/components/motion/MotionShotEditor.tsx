import { useState } from 'react';
import { Form, Input, InputNumber, Modal, Select, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import { MOTION_STYLES, type WorkflowNode } from '@kiloframe/shared';
import { pick } from '../../lib/i18n';
import { useMotionStyles } from './hooks';
import './strings';

export interface MotionEdit {
  code: string;
  seconds: number;
  style: string;
}

interface Props {
  node: WorkflowNode | null;
  onCancel(): void;
  onSave(edit: MotionEdit): Promise<void>;
}

/** "Change this scene" in the storyboard view: code, duration and style of one Code Animation node */
export function MotionShotEditor(p: Props) {
  return p.node ? <Editor key={p.node.id} node={p.node} onCancel={p.onCancel} onSave={p.onSave} /> : null;
}

function Editor({ node, onCancel, onSave }: Props & { node: WorkflowNode }) {
  const { t } = useTranslation();
  // nosemgrep: react-props-in-state -- an editable draft seeded from the node; the parent keys Editor by node.id so a different node remounts it
  const [v, setV] = useState<MotionEdit>(() => ({
    code: String(node.data.params.code ?? ''),
    seconds: Number(node.data.params.seconds ?? 5),
    style: String(node.data.params.style ?? ''),
  }));
  const [busy, setBusy] = useState(false);
  const html = node.data.params.engine === 'html';
  const { data: styles } = useMotionStyles();
  return (
    <Modal
      open
      title={t('ui.motion.editTitle', { name: node.data.label || node.id })}
      width={900}
      okText={t('ui.motion.editOk')}
      confirmLoading={busy}
      onCancel={onCancel}
      onOk={async () => {
        setBusy(true);
        try {
          await onSave(v);
        } finally {
          setBusy(false);
        }
      }}
      destroyOnHidden
    >
      <Typography.Paragraph type="secondary">{t('ui.motion.editHint')}</Typography.Paragraph>
      <Form layout="inline" style={{ marginBottom: 12, rowGap: 8 }}>
        <Form.Item label={t('ui.motion.seconds')}>
          <InputNumber min={0.5} max={120} step={0.5} value={v.seconds} onChange={(x) => setV({ ...v, seconds: Number(x ?? 5) })} />
        </Form.Item>
        {!html && (
          <Form.Item label={t('ui.motion.style')}>
            <Select
              style={{ width: 200 }}
              value={v.style}
              onChange={(style) => setV({ ...v, style })}
              options={[
                { value: '', label: t('ui.motion.noStyle') },
                ...MOTION_STYLES.map((s) => ({ value: s.id, label: pick(s.label) })),
                ...(styles ?? []).filter((s) => s.id.startsWith('u-')).map((s) => ({ value: s.id, label: s.name })),
              ]}
            />
          </Form.Item>
        )}
      </Form>
      <Input.TextArea
        value={v.code}
        onChange={(e) => setV({ ...v, code: e.target.value })}
        autoSize={{ minRows: 16, maxRows: 32 }}
        spellCheck={false}
        wrap="off"
        style={{ fontFamily: 'var(--mono)', fontSize: 12, whiteSpace: 'pre', overflowX: 'auto' }}
      />
    </Modal>
  );
}
