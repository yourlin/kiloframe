import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Badge, Button, Empty, Flex, List, Popover, Space, Typography } from 'antd';
import { BellOutlined, CheckCircleFilled, CloseCircleFilled, InfoCircleFilled } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { api, type Notice } from '../lib/api';
import { useNotifications } from '../lib/hooks';
import { PALETTE } from '../theme';
import { fromNow } from './manage/util';

const ICON = {
  success: <CheckCircleFilled style={{ color: PALETTE.image }} />,
  error: <CloseCircleFilled style={{ color: 'var(--danger)' }} />,
  info: <InfoCircleFilled style={{ color: PALETTE.video }} />,
};

/** Notification center: task completed / failed (from SageMaker Async → SNS → SQS → Studio) */
export function NotificationBell() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied');
  const { data } = useNotifications();
  const list = data?.notifications ?? [];
  const refresh = () => qc.invalidateQueries({ queryKey: ['notifications'] });

  async function click(n: Notice) {
    if (!n.read) await api('/api/notifications/read', { body: { ids: [n.id] } }).then(refresh);
    setOpen(false);
    if (n.taskId) nav(`/works/${n.taskId}`);
  }

  const content = (
    <div style={{ width: 360 }}>
      <Flex justify="space-between" align="center" style={{ marginBottom: 8 }}>
        <span className="display" style={{ fontSize: 22 }}>
          {t('ui.notif.title')}
        </span>
        <Space size={0}>
          <Button
            type="link"
            size="small"
            disabled={!data?.unread}
            onClick={() => api('/api/notifications/read', { body: {} }).then(refresh)}
          >
            {t('ui.notif.markAll')}
          </Button>
          <Button
            type="link"
            size="small"
            danger
            disabled={!list.length}
            onClick={() => api('/api/notifications', { method: 'DELETE' }).then(refresh)}
          >
            {t('ui.notif.clear')}
          </Button>
        </Space>
      </Flex>
      {perm === 'default' && (
        <Button block size="small" style={{ marginBottom: 8 }} onClick={() => Notification.requestPermission().then(setPerm)}>
          {t('ui.notif.enableBrowser')}
        </Button>
      )}
      {list.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('ui.notif.empty')} />
      ) : (
        <List
          style={{ maxHeight: 420, overflow: 'auto' }}
          dataSource={list}
          renderItem={(n) => (
            <List.Item
              onClick={() => click(n)}
              style={{ cursor: 'pointer', padding: '10px 6px', background: n.read ? undefined : 'rgba(217,67,43,0.05)', borderRadius: 6 }}
            >
              <List.Item.Meta
                avatar={ICON[n.level] ?? ICON.info}
                title={
                  <Flex justify="space-between" gap={8}>
                    <Typography.Text strong={!n.read} ellipsis>
                      {n.title}
                    </Typography.Text>
                    <span className="mono" style={{ color: PALETTE.ink3, whiteSpace: 'nowrap' }}>
                      {fromNow(n.createdAt)}
                    </span>
                  </Flex>
                }
                description={
                  <Typography.Text type="secondary" style={{ fontSize: 12 }} ellipsis={{ tooltip: n.body }}>
                    {n.body}
                  </Typography.Text>
                }
              />
            </List.Item>
          )}
        />
      )}
    </div>
  );
  return (
    <Popover content={content} trigger="click" open={open} onOpenChange={setOpen} placement="bottomRight">
      <Badge count={data?.unread ?? 0} size="small" offset={[-4, 4]}>
        <Button type="text" icon={<BellOutlined />} aria-label={t('ui.notif.title')} />
      </Badge>
    </Popover>
  );
}
