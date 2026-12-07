import { useRef, useState } from 'react';
import { App as AntApp, Button, Modal, Space, Typography } from 'antd';
import { AimOutlined, CameraOutlined, ClearOutlined, CopyOutlined, StepBackwardOutlined, StepForwardOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { MediaRef } from '@kiloframe/shared';
import { fileUrl, thumbUrl } from '../../lib/api';
import { AudioWave } from '../MediaPreview';
import { type Mark } from './media';
import './strings';

/**
 * Large node result viewer: mark regions on images (U20) to create edit nodes; grab frames in the video player (U21) to create frame nodes.
 */
export function MediaViewer({
  open,
  title,
  media,
  text,
  index,
  onIndex,
  onClose,
  onGrab,
  onMark,
}: {
  open: boolean;
  title: string;
  media: MediaRef[];
  text?: string;
  index: number;
  onIndex(i: number): void;
  onClose(): void;
  onGrab?(m: MediaRef, at: 'first' | 'last' | 'time', time?: number): void;
  onMark?(m: MediaRef, marks: Mark[]): void;
}) {
  const { t } = useTranslation();
  const { message } = AntApp.useApp();
  const video = useRef<HTMLVideoElement>(null);
  const [marking, setMarking] = useState(false);
  const [marks, setMarks] = useState<Mark[]>([]);
  const cur = media[Math.min(index, media.length - 1)];
  const close = () => {
    setMarking(false);
    setMarks([]);
    onClose();
  };
  return (
    <Modal open={open} onCancel={close} footer={null} width={900} title={title} destroyOnHidden centered>
      {cur?.kind === 'image' && (
        <>
          <div
            className={`cv-viewer-stage${marking ? ' is-marking' : ''}`}
            onClick={(e) => {
              if (!marking) return;
              const r = (e.currentTarget.querySelector('img') as HTMLImageElement).getBoundingClientRect();
              const x = ((e.clientX - r.left) / r.width) * 100,
                y = ((e.clientY - r.top) / r.height) * 100;
              if (x < 0 || y < 0 || x > 100 || y > 100) return;
              setMarks([...marks, { x: Math.round(x), y: Math.round(y) }]);
            }}
          >
            <div className="cv-viewer-imgwrap">
              <img src={fileUrl({ id: cur.assetId })} alt={cur.name} draggable={false} />
              {marks.map((m, i) => (
                <span key={i} className="cv-mark" style={{ left: `${m.x}%`, top: `${m.y}%` }}>
                  {i + 1}
                </span>
              ))}
            </div>
          </div>
          {onMark && (
            <Space className="cv-viewer-actions" wrap>
              <Button
                icon={<AimOutlined />}
                type={marking ? 'primary' : 'default'}
                onClick={() => {
                  setMarking(!marking);
                  if (marking) setMarks([]);
                }}
              >
                {t('canvas.viewer.mark')}
              </Button>
              {marking && (
                <>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {t('canvas.viewer.markHint')}
                  </Typography.Text>
                  <Button icon={<ClearOutlined />} disabled={!marks.length} onClick={() => setMarks([])}>
                    {t('canvas.viewer.markClear')}
                  </Button>
                  <Button
                    type="primary"
                    disabled={!marks.length}
                    onClick={() => {
                      onMark(cur, marks);
                      close();
                    }}
                  >
                    {t('canvas.viewer.markApply', { n: marks.length })}
                  </Button>
                </>
              )}
            </Space>
          )}
        </>
      )}
      {cur?.kind === 'video' && (
        <>
          <video ref={video} className="cv-viewer-video" src={fileUrl({ id: cur.assetId })} controls playsInline preload="metadata" />
          {onGrab && (
            <Space className="cv-viewer-actions" wrap>
              <Button
                type="primary"
                icon={<CameraOutlined />}
                onClick={() => {
                  const v = video.current;
                  onGrab(cur, 'time', v ? Math.round(v.currentTime * 10) / 10 : 0);
                  message.success(t('canvas.viewer.grabbed'));
                }}
              >
                {t('canvas.viewer.grabNow')}
              </Button>
              <Button
                icon={<StepBackwardOutlined />}
                onClick={() => {
                  onGrab(cur, 'first');
                  message.success(t('canvas.viewer.grabbed'));
                }}
              >
                {t('canvas.viewer.grabFirst')}
              </Button>
              <Button
                icon={<StepForwardOutlined />}
                onClick={() => {
                  onGrab(cur, 'last');
                  message.success(t('canvas.viewer.grabbed'));
                }}
              >
                {t('canvas.viewer.grabLast')}
              </Button>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {t('canvas.viewer.grabHint')}
              </Typography.Text>
            </Space>
          )}
        </>
      )}
      {cur?.kind === 'audio' && <AudioWave src={fileUrl({ id: cur.assetId })} height={72} />}
      {!cur && (
        <>
          <pre className="cv-viewer-text">{text || t('canvas.viewer.noText')}</pre>
          {text && (
            <Button
              icon={<CopyOutlined />}
              onClick={() => {
                navigator.clipboard?.writeText(text);
                message.success(t('ui.common.copied'));
              }}
            >
              {t('canvas.viewer.copy')}
            </Button>
          )}
        </>
      )}
      {media.length > 1 && (
        <div className="cv-viewer-strip">
          {media.map((m, i) => (
            <button
              type="button"
              key={m.assetId}
              className={i === index ? 'is-active' : undefined}
              onClick={() => {
                setMarks([]);
                onIndex(i);
              }}
            >
              {m.kind === 'audio' ? '♪' : <img src={thumbUrl({ id: m.assetId })} alt="" />}
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}
