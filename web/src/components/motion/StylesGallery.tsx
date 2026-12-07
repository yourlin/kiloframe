import { useState } from 'react';
import { App as AntApp, Button, Card, Empty, Flex, Modal, Skeleton, Space, Tag, Tooltip, Typography } from 'antd';
import { CopyOutlined, PlayCircleOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { useMotionStyles, type MotionStyleInfo } from './hooks';
import './strings';

/** Visual styles for code animation: thumbnail, what it fits, demo scenes (rendered on demand, cached) */
export function StylesGallery() {
  const { t } = useTranslation();
  const { message } = AntApp.useApp();
  const { data, isLoading, error } = useMotionStyles();
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ title: string; url: string } | null>(null);

  async function play(s: MotionStyleInfo, d: MotionStyleInfo['demos'][number]) {
    const k = `${s.id}/${d.id}`;
    setBusy(k);
    try {
      const r = await api<{ url: string }>(`/api/motion/styles/${s.id}/demos/${d.id}/preview`, { method: 'POST' });
      setPreview({ title: `${s.name} · ${d.title}`, url: r.url });
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  async function copy(s: MotionStyleInfo, d: MotionStyleInfo['demos'][number]) {
    try {
      const r = await api<{ code: string }>(`/api/motion/styles/${s.id}/demos/${d.id}/code`);
      await navigator.clipboard.writeText(r.code);
      message.success(t('ui.motion.copied'));
    } catch (e) {
      message.error((e as Error).message);
    }
  }

  if (isLoading) return <Skeleton active />;
  if (error || !data?.length) return <Empty description={t('ui.motion.noStyles')} />;
  return (
    <>
      <Typography.Paragraph type="secondary">{t('ui.motion.stylesHint')}</Typography.Paragraph>
      <div className="motion-style-grid">
        {data.map((s) => (
          <Card
            key={s.id}
            size="small"
            cover={
              s.id.startsWith('u-') ? undefined : (
                <img alt={s.name} src={`/api/motion/styles/${s.id}/thumb`} style={{ aspectRatio: '16 / 9', objectFit: 'cover' }} />
              )
            }
          >
            <Flex justify="space-between" align="baseline" gap={8}>
              <Typography.Text strong>{s.name}</Typography.Text>
              {s.cat && <Tag bordered={false}>{s.cat}</Tag>}
            </Flex>
            <Typography.Paragraph type="secondary" ellipsis={{ rows: 3, tooltip: s.summary }} style={{ margin: '6px 0 8px' }}>
              {s.summary}
            </Typography.Paragraph>
            <Space direction="vertical" size={2} style={{ width: '100%' }}>
              {s.demos.map((d) => (
                <Flex key={d.id} align="center" gap={4}>
                  <Button
                    size="small"
                    type="text"
                    icon={<PlayCircleOutlined />}
                    loading={busy === `${s.id}/${d.id}`}
                    disabled={!!busy && busy !== `${s.id}/${d.id}`}
                    onClick={() => play(s, d)}
                  >
                    {d.id} · {d.seconds}s
                  </Button>
                  <Typography.Text type="secondary" ellipsis={{ tooltip: d.title }} style={{ flex: 1, fontSize: 12 }}>
                    {d.title}
                  </Typography.Text>
                  <Tooltip title={t('ui.motion.copyCode')}>
                    <Button size="small" type="text" icon={<CopyOutlined />} onClick={() => copy(s, d)} />
                  </Tooltip>
                </Flex>
              ))}
            </Space>
          </Card>
        ))}
      </div>
      <Modal open={!!preview} title={preview?.title} footer={null} width={960} onCancel={() => setPreview(null)} destroyOnHidden>
        {preview && <video src={preview.url} controls autoPlay style={{ width: '100%', borderRadius: 6 }} />}
      </Modal>
    </>
  );
}
