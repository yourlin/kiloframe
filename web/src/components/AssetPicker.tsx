import { useState } from 'react';
import { Button, Empty, Modal, Space, Typography, Upload, message } from 'antd';
import { CloseOutlined, PictureOutlined, UploadOutlined, VideoCameraOutlined, SoundOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { api, fileUrl, type Asset } from '../lib/api';
import { useAssets } from '../lib/hooks';
import { useProject } from '../lib/project';
import { MediaPreview } from './MediaPreview';

type Kind = 'image' | 'video' | 'audio';
const ICON = { image: <PictureOutlined />, video: <VideoCameraOutlined />, audio: <SoundOutlined /> };
const ACCEPT = { image: 'image/png,image/jpeg,image/webp', video: 'video/mp4,video/quicktime,video/webm', audio: 'audio/*' };

/**
 * Pick an asset (existing in the library, or upload now). value is the assetId.
 * Used for: video first / last frame and references, image-edit source, workflow asset params.
 */
export function AssetPicker({
  kind,
  value,
  onChange,
  label,
}: {
  kind: Kind;
  value?: string | null;
  onChange(id: string | null): void;
  label?: string;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { projectId } = useProject();
  const [open, setOpen] = useState(false);
  const { data: assets = [] } = useAssets({ kind });
  const selected = assets.find((a) => a.id === value);

  async function upload(file: File) {
    const form = new FormData();
    form.append('file', file);
    try {
      const r = await api<{ assetId: string }>(`/api/projects/${projectId}/assets/upload`, { form });
      await qc.invalidateQueries({ queryKey: ['assets'] });
      onChange(r.assetId);
      setOpen(false);
    } catch (e) {
      message.error((e as Error).message);
    }
    return false;
  }

  return (
    <>
      {selected ? (
        <div style={{ position: 'relative', maxWidth: 240 }}>
          {kind === 'image' ? (
            <img src={fileUrl(selected)} alt={selected.name} style={{ width: '100%', borderRadius: 8, display: 'block' }} />
          ) : (
            <MediaPreview asset={selected} compact />
          )}
          <Space style={{ marginTop: 4 }}>
            <Typography.Text ellipsis style={{ maxWidth: 160, fontSize: 12 }}>
              {selected.name}
            </Typography.Text>
            <Button size="small" type="text" icon={<CloseOutlined />} onClick={() => onChange(null)} aria-label="clear" />
          </Space>
        </div>
      ) : (
        <Space>
          <Button icon={ICON[kind]} onClick={() => setOpen(true)}>
            {label ?? t('ui.common.pick')}
          </Button>
          <Upload accept={ACCEPT[kind]} showUploadList={false} beforeUpload={upload}>
            <Button icon={<UploadOutlined />}>{t('ui.common.upload')}</Button>
          </Upload>
        </Space>
      )}
      <Modal open={open} onCancel={() => setOpen(false)} footer={null} width={860} title={label ?? t('ui.common.pick')}>
        <Upload.Dragger accept={ACCEPT[kind]} showUploadList={false} beforeUpload={upload} style={{ marginBottom: 16 }}>
          <p style={{ margin: 0 }}>
            <UploadOutlined /> {t('ui.lib.uploadTip')}
          </p>
        </Upload.Dragger>
        {assets.length === 0 ? (
          <Empty />
        ) : (
          <div className="media-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))' }}>
            {assets.map((a: Asset) => (
              <div
                key={a.id}
                className="paper-card hoverable"
                style={{ padding: 8, cursor: 'pointer' }}
                onClick={() => {
                  onChange(a.id);
                  setOpen(false);
                }}
              >
                {kind === 'image' ? (
                  <div className="media-thumb">
                    <img src={fileUrl(a)} alt={a.name} />
                  </div>
                ) : (
                  <MediaPreview asset={a} compact />
                )}
                <Typography.Text ellipsis style={{ fontSize: 12, display: 'block', marginTop: 6 }}>
                  {a.name}
                </Typography.Text>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </>
  );
}
