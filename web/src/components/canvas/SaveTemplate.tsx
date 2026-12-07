import { useState } from 'react';
import { App as AntApp, Button, Tooltip } from 'antd';
import { StarOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import type { WorkflowGraph } from '@kiloframe/shared';
import { api } from '../../lib/api';
import { registerStrings } from '../../lib/i18n';

registerStrings({
  zh: {
    saveTpl: {
      btn: '存为模板',
      tip: '一键把这张画布存进模板库（用画布名称命名，同一画布再存只会更新），以后在首页「创作精选 · 我的模板」复用；上传的素材会清空成待填位置。Agent 在对话里搭的流程会自动存。',
      ok: '已存为模板「{{name}}」',
      empty: '画布是空的，先放几个节点再存',
    },
  },
  en: {
    saveTpl: {
      btn: 'Save as template',
      tip: 'One click saves this canvas to your template library (named after the canvas; saving again updates it). Reuse it from Home → Featured → My templates. Flows the agent builds are saved automatically.',
      ok: 'Saved template “{{name}}”',
      empty: 'The canvas is empty — add some nodes first',
    },
  },
});

/** Canvas top bar "Save as template": saves the current canvas (including unsaved changes), de-duplicated by source canvas */
export function SaveTemplateButton({ graph, name, workflowId }: { graph: () => WorkflowGraph; name: string; workflowId?: string }) {
  const { t } = useTranslation();
  const { message } = AntApp.useApp();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  async function save() {
    const g = graph();
    if (!g.nodes.length) return message.warning(t('ui.savetpl.empty'));
    setBusy(true);
    try {
      const n = name.trim() || t('ui.savetpl.btn');
      await api('/api/workflow-templates', { body: { name: n, graph: g, sourceWorkflowId: workflowId } });
      qc.invalidateQueries({ queryKey: ['templates'] });
      message.success(t('ui.savetpl.ok', { name: n }));
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Tooltip title={t('ui.savetpl.tip')}>
      <Button icon={<StarOutlined />} loading={busy} onClick={save} aria-label={t('ui.savetpl.btn')} />
    </Tooltip>
  );
}
