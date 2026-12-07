import { Badge, Button, Tooltip } from 'antd';
import { LoadingOutlined, FieldTimeOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useTasks } from '../lib/hooks';
import { registerStrings } from '../lib/i18n';

registerStrings({
  zh: {
    queue: {
      title: '任务队列',
      none: '没有排队或运行中的任务',
      some: '运行中 {{running}} 个 · 排队中 {{queued}} 个 · 等待审核 {{review}} 个',
    },
  },
  en: {
    queue: {
      title: 'Task queue',
      none: 'Nothing queued or running',
      some: '{{running}} running · {{queued}} queued · {{review}} awaiting review',
    },
  },
});

/** Top bar: queued / running task count (live via SSE task events); click to open "In progress" in the task center */
export function TaskQueueButton() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { data: tasks = [] } = useTasks({ limit: 200 });
  const running = tasks.filter((x) => x.status === 'running');
  const queued = tasks.filter((x) => x.status === 'queued').length;
  const review = running.filter((x) => Object.values(x.nodeStates ?? {}).some((s) => s.review?.status === 'waiting')).length;
  const n = running.length + queued;
  return (
    <Tooltip title={n ? t('ui.queue.some', { running: running.length - review, queued, review }) : t('ui.queue.none')}>
      <Badge count={n} size="small" offset={[-4, 4]} color={review ? '#8a4f7d' : undefined}>
        <Button
          type="text"
          aria-label={t('ui.queue.title')}
          icon={n ? <LoadingOutlined /> : <FieldTimeOutlined />}
          onClick={() => nav('/works?status=active')}
        />
      </Badge>
    </Tooltip>
  );
}
