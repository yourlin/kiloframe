import { useState } from 'react';
import { App as AntApp, Button, Input, Space } from 'antd';
import { CheckOutlined, CloseOutlined, EyeOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { NODE_TYPE_MAP, type MediaRef, type NodeRunState } from '@kiloframe/shared';
import { api, type Asset, type Task } from '../lib/api';
import { pick, registerStrings } from '../lib/i18n';
import { MediaPreview } from './MediaPreview';

registerStrings({
  zh: {
    rv: {
      title: '需要你审核',
      qcTitle: '质量检查未通过 · 请人工决定',
      instructions: '审核说明',
      content: '待审内容',
      editable: '可直接修改后再通过',
      comment: '备注（可选，驳回时建议填写原因）',
      approve: '通过',
      approveEdited: '修改后通过',
      reject: '驳回',
      deadline: '{{time}} 前未处理将自动超时',
      done: '已提交审核结果',
      missing: '找不到待审作品（可能已被删除）',
      qcReport: '质检报告',
      score: 'AI 评分',
    },
  },
  en: {
    rv: {
      title: 'Needs your review',
      qcTitle: 'Quality check failed · your call',
      instructions: 'Instructions',
      content: 'Content',
      editable: 'You can edit it before approving',
      comment: 'Comment (optional; recommended when rejecting)',
      approve: 'Approve',
      approveEdited: 'Approve edited',
      reject: 'Reject',
      deadline: 'Times out at {{time}}',
      done: 'Review submitted',
      missing: 'Cannot find the media under review (deleted?)',
      qcReport: 'QC report',
      score: 'AI score',
    },
  },
});

export const waitingReviews = (task: Task) =>
  Object.entries(task.nodeStates ?? {}).filter(([, s]) => s.status === 'running' && s.review?.status === 'waiting');

const isMedia = (v: unknown): v is MediaRef => !!v && typeof v === 'object' && 'assetId' in (v as object);

/** Human review panel inside a task card: shows the pending content (editable text / work preview) + approve / reject */
export function ReviewPanel({ task, nodeId, state, assets }: { task: Task; nodeId: string; state: NodeRunState; assets: Asset[] }) {
  const { t } = useTranslation();
  const { message } = AntApp.useApp();
  const qc = useQueryClient();
  const rv = state.review!;
  const node = task.graph.nodes.find((n) => n.id === nodeId);
  const spec = node ? NODE_TYPE_MAP[node.type] : undefined;
  const isQc = node?.type === 'quality.check';
  const textInput = typeof rv.input === 'string' ? rv.input : null;
  const [text, setText] = useState(textInput ?? '');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const media = isMedia(rv.input) ? assets.find((a) => a.id === (rv.input as MediaRef).assetId) : undefined;
  const edited = textInput !== null && text !== textInput;
  const report = (state.detail as any)?.report as { score?: number } | undefined;

  async function decide(decision: 'approve' | 'reject') {
    setBusy(decision);
    try {
      await api(`/api/tasks/${task.id}/review/${nodeId}`, {
        body: { decision, comment: comment.trim() || undefined, value: rv.allowEdit && edited ? text : undefined },
      });
      message.success(t('ui.rv.done'));
      await qc.invalidateQueries({ queryKey: ['tasks'] });
      await qc.invalidateQueries({ queryKey: ['task', task.id] });
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="review-panel" onClick={(e) => e.stopPropagation()}>
      <div className="review-head">
        {isQc ? <SafetyCertificateOutlined /> : <EyeOutlined />}
        <b>{isQc ? t('ui.rv.qcTitle') : t('ui.rv.title')}</b>
        <span className="review-node mono">
          {spec ? pick(spec.title) : nodeId} · {nodeId}
        </span>
        {typeof report?.score === 'number' && (
          <span className="review-score mono">
            {t('ui.rv.score')} {report.score}/10
          </span>
        )}
      </div>
      {rv.instructions && (
        <div className="review-instructions">
          <span className="eyebrow">{isQc ? t('ui.rv.qcReport') : t('ui.rv.instructions')}</span>
          <div>{rv.instructions}</div>
        </div>
      )}
      <div className="review-content">
        <span className="eyebrow">{t('ui.rv.content')}</span>
        {textInput !== null ? (
          rv.allowEdit ? (
            <>
              <Input.TextArea value={text} onChange={(e) => setText(e.target.value)} autoSize={{ minRows: 4, maxRows: 16 }} />
              <div className="review-hint">{t('ui.rv.editable')}</div>
            </>
          ) : (
            <pre className="review-text">{textInput}</pre>
          )
        ) : media ? (
          <div className="review-media">
            <MediaPreview asset={media} />
          </div>
        ) : (
          <div className="review-hint">{t('ui.rv.missing')}</div>
        )}
      </div>
      <Input
        size="small"
        placeholder={t('ui.rv.comment')}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        style={{ marginTop: 10 }}
      />
      <div className="review-actions">
        <span className="review-hint">{rv.deadline ? t('ui.rv.deadline', { time: dayjs(rv.deadline).format('MM-DD HH:mm') }) : ''}</span>
        <Space>
          <Button danger icon={<CloseOutlined />} loading={busy === 'reject'} disabled={!!busy} onClick={() => decide('reject')}>
            {t('ui.rv.reject')}
          </Button>
          <Button type="primary" icon={<CheckOutlined />} loading={busy === 'approve'} disabled={!!busy} onClick={() => decide('approve')}>
            {edited ? t('ui.rv.approveEdited') : t('ui.rv.approve')}
          </Button>
        </Space>
      </div>
    </div>
  );
}
