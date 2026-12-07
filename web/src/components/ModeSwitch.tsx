import { Segmented, Tooltip } from 'antd';
import { ApartmentOutlined, CompassOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { registerStrings } from '../lib/i18n';
import type { UiMode } from '../lib/viewPref';

registerStrings({
  zh: {
    uiMode: {
      wizard: '向导',
      workflow: 'Workflow',
      wizardHint: '向导式：一句话 + 预览 + 和 Agent 对话（默认）',
      workflowHint: 'Workflow：在画布上看到和编辑每个节点',
    },
  },
  en: {
    uiMode: {
      wizard: 'Guided',
      workflow: 'Workflow',
      wizardHint: 'Guided: one sentence, a preview and a conversation with the agent (default)',
      workflowHint: 'Workflow: see and edit every node on the canvas',
    },
  },
});

/** Guided / Workflow switch shown on the create page, task and work pages and every view of a workflow */
export function ModeSwitch({ value, onChange, size = 'middle' }: { value: UiMode; onChange(m: UiMode): void; size?: 'small' | 'middle' }) {
  const { t } = useTranslation();
  return (
    <Segmented
      size={size}
      className="kf-mode-switch"
      value={value}
      onChange={(v) => onChange(v as UiMode)}
      options={[
        {
          value: 'wizard',
          label: (
            <Tooltip title={t('ui.uimode.wizardHint')}>
              <span>
                <CompassOutlined /> {t('ui.uimode.wizard')}
              </span>
            </Tooltip>
          ),
        },
        {
          value: 'workflow',
          label: (
            <Tooltip title={t('ui.uimode.workflowHint')}>
              <span>
                <ApartmentOutlined /> {t('ui.uimode.workflow')}
              </span>
            </Tooltip>
          ),
        },
      ]}
    />
  );
}
