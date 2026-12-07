import { Button, Modal, Space, Typography } from 'antd';
import { ToolOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { PlanReview, Readable, type PlanAnswer, type PlanItem } from './Readable';
import '../../i18n/chat';
import './chat.css';

/** A decision the agent is waiting on: a tool permission (with its cost estimate) or the plan of paid steps */
export interface PermissionReq {
  chatId: string;
  requestId: string;
  toolCall: any;
  options: { optionId: string; name: string; kind: string }[];
  estimate?: { usd: number; seconds: number; instanceType: string; coldStart: boolean; reused?: number } | null;
  budget?: { budgetUsd: number | null; spentUsd: number } | null;
  manual?: boolean;
  /** One dialog for every paid step of the plan (request_budget) */
  plan?: { items: PlanItem[]; totalUsd: number; limitUsd: number; note?: string };
}

/** The dialog for a waiting decision (chat panel, and the work page when its change waits on one) */
export function PermissionDialog({
  permission,
  canCanvas,
  onAnswer,
}: {
  permission: PermissionReq | null;
  canCanvas: boolean;
  onAnswer(optionId: string | null, extra?: Omit<PlanAnswer, 'optionId'>): void;
}) {
  const { t } = useTranslation();
  return (
    <Modal
      open={!!permission}
      title={permission?.plan ? t('ui.plan.dialogTitle') : t('ui.chat.permission')}
      closable={false}
      mask={{ closable: false }}
      width={permission?.plan ? (permission.plan.items.some((x) => x.song) ? 780 : 640) : undefined}
      styles={permission?.plan ? { body: { maxHeight: '72vh', overflowY: 'auto' } } : undefined}
      footer={
        permission &&
        !permission.plan && (
          <Space wrap>
            {permission.options.map((o) => (
              <Button
                key={o.optionId}
                type={o.kind.startsWith('allow') ? 'primary' : 'default'}
                danger={o.kind.startsWith('reject')}
                onClick={() => onAnswer(o.optionId)}
              >
                {o.name}
              </Button>
            ))}
            {!permission.options.some((o) => o.kind.startsWith('reject')) && (
              <Button onClick={() => onAnswer(null)}>{t('ui.chat.deny')}</Button>
            )}
          </Space>
        )
      }
    >
      {permission?.plan && (
        <PlanReview
          key={permission.requestId}
          plan={permission.plan}
          canCanvas={canCanvas}
          onAnswer={({ optionId, ...extra }) => onAnswer(optionId, extra)}
        />
      )}
      {permission && !permission.plan && (
        <>
          <Typography.Paragraph>
            <ToolOutlined /> {t('ui.chatx.permissionTool')}：<b>{permission.toolCall?.title ?? permission.toolCall?.toolCallId}</b>
          </Typography.Paragraph>
          {permission.estimate && (
            <div className="perm-cost">
              <span className="perm-label">{t('ui.chatx.thisRun')}</span>
              <b className="mono">≈ ${permission.estimate.usd.toFixed(2)}</b>
              <span>
                {t('ui.chatx.estimate', {
                  min: Math.max(1, Math.round(permission.estimate.seconds / 60)),
                  type: permission.estimate.instanceType || '—',
                })}
                {permission.estimate.coldStart ? ` · ${t('ui.chatx.coldStart')}` : ''}
              </span>
              {!!permission.estimate.reused && (
                <span className="perm-line">{t('ui.chatx.reusedSteps', { n: permission.estimate.reused })}</span>
              )}
              {permission.budget && (
                <span
                  className={`perm-line${permission.budget.budgetUsd && permission.budget.spentUsd >= permission.budget.budgetUsd ? ' perm-over' : ''}`}
                >
                  {t('ui.chatx.spent', { spent: permission.budget.spentUsd.toFixed(2) })}
                  {permission.budget.budgetUsd ? ` / $${permission.budget.budgetUsd}` : ''}
                </span>
              )}
            </div>
          )}
          {permission.toolCall?.rawInput && (
            <div className="perm-args">
              <Readable value={permission.toolCall.rawInput} />
            </div>
          )}
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {t('ui.chatx.timeoutHint')}
          </Typography.Text>
        </>
      )}
    </Modal>
  );
}
