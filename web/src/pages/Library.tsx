import { SongPlayer } from '../components/SongPlayer';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import {
  App as AntApp,
  Button,
  Descriptions,
  Skeleton,
  Flex,
  Image,
  Input,
  Modal,
  Tag,
  Popconfirm,
  Popover,
  Segmented,
  Space,
  Switch,
  Tooltip,
  Typography,
  Upload,
} from 'antd';
import {
  CustomerServiceFilled,
  DeleteOutlined,
  DownloadOutlined,
  FileTextFilled,
  PictureFilled,
  VideoCameraFilled,
  InfoCircleOutlined,
  StarFilled,
  StarOutlined,
  UploadOutlined,
  VideoCameraAddOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api, fileUrl, thumbUrl, type Asset } from '../lib/api';
import { HoverVideo } from '../components/HoverVideo';
import { StylesGallery } from '../components/motion/StylesGallery';
import { useMotionStyles } from '../components/motion/hooks';
import { Model3DButton, Model3DModal, model3dOf } from '../components/motion/Model3DViewer';
import { useAssets } from '../lib/hooks';
import { useProject } from '../lib/project';
import { PageHead } from '../components/PageHead';
import { CollectionEmpty } from '../components/PageElements';
import { AssetText, AudioWave } from '../components/MediaPreview';
import { MODULE_COLOR, PALETTE } from '../theme';
import '../i18n/manage';
import '../components/works/strings';

const KINDS = ['all', 'image', 'video', 'audio', 'abc', 'lyrics', 'text'] as const;
const META_KEYS = ['prompt', 'style', 'lyrics', 'seed', 'model_id', 'task', 'cot', 'width', 'height', 'num_images', 'steps', 'target'];

function MetaPopover({ a }: { a: Asset }) {
  const { t } = useTranslation();
  const req = a.meta?.request ?? {};
  const rows = META_KEYS.filter((k) => req[k] !== undefined && req[k] !== null && req[k] !== '');
  return (
    <div style={{ maxWidth: 420, maxHeight: 360, overflow: 'auto' }}>
      <Descriptions
        size="small"
        column={1}
        items={[
          ...rows.map((k) => ({
            key: k,
            label: k,
            children: (
              <span style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>
                {/* nosemgrep: no-stringify-keys -- display text of one request parameter, never used as a key or compared */}
                {typeof req[k] === 'object' ? JSON.stringify(req[k]) : String(req[k]).slice(0, 600)}
              </span>
            ),
          })),
          ...(a.meta?.provider || a.meta?.mock
            ? [{ key: 'p', label: 'provider', children: a.meta.mock ? t('ui.common.demo') : 'SageMaker' }]
            : []),
          { key: 'c', label: t('ui.mg.createdAt'), children: dayjs(a.createdAt).format('YYYY-MM-DD HH:mm') },
          { key: 's', label: 'size', children: `${(a.size / 1024 / 1024).toFixed(2)} MB` },
        ]}
      />
    </div>
  );
}

const KIND_ICON: Record<string, ReactNode> = {
  image: <PictureFilled />,
  video: <VideoCameraFilled />,
  audio: <CustomerServiceFilled />,
};

/** Uniform 16:9 library preview: images/videos cover-cropped, audio as a record panel with waveform, text truncated; type badge top-right */
function LibThumb({ a, color, onOpen }: { a: Asset; color: string; onOpen(): void }) {
  const { t } = useTranslation();
  const badge = (
    <span className="work-kind" style={{ background: `color-mix(in srgb, ${color} 88%, transparent)` }}>
      {KIND_ICON[a.kind] ?? <FileTextFilled />}
      {['audio', 'video', 'image'].includes(a.kind) ? t(`works.kind.${a.kind === 'audio' ? 'music' : a.kind}`) : t(`lib.kinds.${a.kind}`)}
    </span>
  );
  return (
    <div
      className={`lib-thumb is-${a.kind}${a.kind === 'image' ? '' : ' is-openable'}`}
      style={{ ['--kc' as string]: color }}
      // Images open in the built-in preview; everything else in the viewer (3D assets in the 3D viewer)
      onClick={a.kind === 'image' ? undefined : (e) => !(e.target as HTMLElement).closest('button, audio, input') && onOpen()}
      role={a.kind === 'image' ? undefined : 'button'}
    >
      {a.kind === 'image' && a.url ? (
        <Image src={thumbUrl(a)} preview={{ src: fileUrl(a) }} alt={a.name} rootClassName="lib-img" />
      ) : a.kind === 'video' && a.url ? (
        <HoverVideo asset={a} />
      ) : a.kind === 'audio' && a.url ? (
        <div className="lib-audio">
          <img className="audio-cover-art" src="/brand/music-cover.png" alt="" />
          <AudioWave src={fileUrl(a)} height={44} color="#fbf8f1" />
        </div>
      ) : (
        <pre className="mono lib-text">{a.text}</pre>
      )}
      {badge}
    </div>
  );
}

/** Click-to-view: full-size video, audio with its lyrics and style, full text */
function AssetViewer({ a, open, onClose }: { a: Asset; open: boolean; onClose(): void }) {
  const { t } = useTranslation();
  const req = (a.meta?.request ?? {}) as Record<string, unknown>;
  const lyrics = typeof req.lyrics === 'string' ? req.lyrics.trim() : '';
  const style = typeof req.style === 'string' ? req.style.trim() : '';
  const prompt = typeof req.prompt === 'string' ? req.prompt.trim() : '';
  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={
        a.url ? (
          <Button icon={<DownloadOutlined />} href={fileUrl(a, true)}>
            {t('ui.common.download')}
          </Button>
        ) : null
      }
      width={a.kind === 'video' ? 1000 : 720}
      title={a.name}
      destroyOnHidden
    >
      {a.kind === 'video' && a.url && (
        <video src={fileUrl(a)} controls autoPlay style={{ width: '100%', maxHeight: '70vh', background: '#000', borderRadius: 6 }} />
      )}
      {a.kind === 'audio' && a.url && (
        <Flex vertical gap={14}>
          <SongPlayer src={fileUrl(a)} lyrics={lyrics} autoPlay height="50vh" />
          {style && (
            <Flex wrap gap={4}>
              {style
                .split(/[,，]/)
                .map((x) => x.trim())
                .filter(Boolean)
                .map((x) => (
                  <Tag key={x}>{x}</Tag>
                ))}
            </Flex>
          )}
        </Flex>
      )}
      {a.kind === 'video' && prompt && (
        <Typography.Paragraph type="secondary" ellipsis={{ rows: 3, expandable: 'collapsible' }} style={{ marginTop: 12 }}>
          {prompt}
        </Typography.Paragraph>
      )}
      {!['video', 'audio', 'image'].includes(a.kind) && (
        <div style={{ maxHeight: '65vh', overflow: 'auto' }}>
          <pre className="lib-viewer-text" style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: 0 }}>
            <AssetText asset={a} />
          </pre>
        </div>
      )}
    </Modal>
  );
}

function AssetCard({ a }: { a: Asset }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const nav = useNavigate();
  const { message } = AntApp.useApp();
  const refresh = () => qc.invalidateQueries({ queryKey: ['assets'] });
  const patch = (body: object) => api(`/api/assets/${a.id}`, { method: 'PATCH', body }).then(refresh);
  const color =
    a.kind === 'audio'
      ? MODULE_COLOR.music
      : a.kind === 'image'
        ? MODULE_COLOR.image
        : a.kind === 'video'
          ? MODULE_COLOR.video
          : PALETTE.ink3;
  const [view, setView] = useState(false);
  const m3d = !!model3dOf(a);
  return (
    <div className="paper-card lib-card" style={{ ['--asset-accent' as string]: color }}>
      <LibThumb a={a} color={color} onOpen={() => setView(true)} />
      {m3d ? (
        <Model3DModal a={a} open={view} onClose={() => setView(false)} />
      ) : (
        <AssetViewer a={a} open={view} onClose={() => setView(false)} />
      )}
      <Typography.Text
        editable={{
          onChange: (v) => v.trim() && v !== a.name && patch({ name: v.trim() }).then(() => message.success(t('ui.mg.renameOk'))),
        }}
        ellipsis={{ tooltip: a.name }}
        style={{ fontSize: 13, fontWeight: 600 }}
      >
        {a.name}
      </Typography.Text>
      <Flex justify="space-between" align="center">
        <span className="mono" style={{ color: PALETTE.ink3 }}>
          {dayjs(a.createdAt).format('MM-DD HH:mm')}
        </span>
        <Space size={0}>
          <Tooltip title={t('ui.common.favorite')}>
            <Button
              type="text"
              size="small"
              aria-label="favorite"
              onClick={() => patch({ favorite: !a.favorite })}
              icon={a.favorite ? <StarFilled style={{ color: PALETTE.gold }} /> : <StarOutlined />}
            />
          </Tooltip>
          {model3dOf(a) && (
            <Tooltip title={t('ui.model3d.open')}>
              <span>
                <Model3DButton a={a} />
              </span>
            </Tooltip>
          )}
          <Popover content={<MetaPopover a={a} />} title={t('ui.mg.meta')} trigger="click">
            <Button type="text" size="small" icon={<InfoCircleOutlined />} aria-label="info" />
          </Popover>
          {a.kind === 'image' && (
            <Tooltip title={t('ui.mg.asFirstFrame')}>
              <Button
                type="text"
                size="small"
                icon={<VideoCameraAddOutlined />}
                aria-label="first frame"
                onClick={() => nav(`/video?first=${a.id}`)}
              />
            </Tooltip>
          )}
          {a.url && (
            <Tooltip title={t('ui.common.download')}>
              <Button type="text" size="small" icon={<DownloadOutlined />} href={fileUrl(a, true)} aria-label="download" />
            </Tooltip>
          )}
          <Popconfirm
            title={`${t('ui.common.delete')}「${a.name}」?`}
            onConfirm={() => api(`/api/assets/${a.id}`, { method: 'DELETE' }).then(refresh)}
          >
            <Button type="text" size="small" danger icon={<DeleteOutlined />} aria-label="delete" />
          </Popconfirm>
        </Space>
      </Flex>
    </div>
  );
}

export default function Library() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { message } = AntApp.useApp();
  const { projectId } = useProject();
  const [kind, setKind] = useState<string>('all');
  const [q, setQ] = useState('');
  const [fav, setFav] = useState(false);
  const styles = kind === 'styles';
  const models = kind === 'model3d';
  const { data: found = [], isLoading } = useAssets({
    kind: kind === 'all' || styles ? undefined : models ? 'video' : kind,
    favorite: fav,
    q: q || undefined,
  });
  const { data: motionStyles } = useMotionStyles();
  // 3D assets are stored as their turntable video with meta.model3d
  const assets = models ? found.filter((a) => model3dOf(a)) : found;

  async function upload(file: File) {
    const form = new FormData();
    form.append('file', file);
    try {
      await api(`/api/projects/${projectId}/assets/upload`, { form });
      message.success(t('ui.mg.uploaded'));
      qc.invalidateQueries({ queryKey: ['assets'] });
    } catch (e) {
      message.error((e as Error).message);
    }
    return false;
  }

  return (
    <div className="collection-page library-page">
      <PageHead
        section={t('ui.refine.library')}
        sub={t('ui.refine.librarySub')}
        title={t('ui.lib.title')}
        extra={
          <Upload accept="image/*,video/*,audio/*" showUploadList={false} beforeUpload={upload} multiple>
            <Button type="primary" icon={<UploadOutlined />}>
              {t('ui.common.upload')}
            </Button>
          </Upload>
        }
      />
      <Flex className="page-toolbar library-toolbar" gap={12} wrap align="center">
        <Segmented
          value={kind}
          onChange={(v) => setKind(String(v))}
          options={[
            ...KINDS.map((k) => ({ value: k, label: t(`lib.kinds.${k}`) })),
            ...(motionStyles?.length
              ? [
                  { value: 'model3d', label: t('ui.model3d.tab') },
                  { value: 'styles', label: t('ui.motion.styles') },
                ]
              : []),
          ]}
        />
        {styles ? null : (
          <>
            <Input.Search
              allowClear
              placeholder={t('ui.refine.searchAssets')}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onSearch={setQ}
              className="collection-search"
            />
            <Space>
              <Switch aria-label={t('ui.lib.favorites')} checked={fav} onChange={setFav} size="small" />
              <span>{t('ui.lib.favorites')}</span>
            </Space>
          </>
        )}
      </Flex>
      {styles ? (
        <StylesGallery />
      ) : (
        <>
          <div className="collection-result-line">
            <span>{t('ui.refine.results', { n: assets.length })}</span>
            {(kind !== 'all' || q || fav) && (
              <Button
                type="text"
                size="small"
                onClick={() => {
                  setKind('all');
                  setQ('');
                  setFav(false);
                }}
              >
                {t('ui.refine.reset')}
              </Button>
            )}
          </div>
          {isLoading ? (
            <Skeleton active />
          ) : assets.length === 0 ? (
            <CollectionEmpty
              icon={<UploadOutlined />}
              title={
                models && !q && !fav ? t('ui.model3d.tab') : t(kind !== 'all' || q || fav ? 'refine.noMatches' : 'refine.libraryEmpty')
              }
              description={
                models && !q && !fav
                  ? t('ui.model3d.empty')
                  : t(kind !== 'all' || q || fav ? 'refine.noMatchesSub' : 'refine.libraryEmptySub')
              }
              action={kind !== 'all' || q || fav ? t('ui.refine.reset') : undefined}
              onAction={() => {
                setKind('all');
                setQ('');
                setFav(false);
              }}
            />
          ) : (
            <div className="media-grid">
              {assets.map((a) => (
                <AssetCard key={a.id} a={a} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
