import { useState } from 'react';
import { Button, Flex, Image, Tag, Typography } from 'antd';
import { DownloadOutlined, FileTextOutlined, SoundOutlined } from '@ant-design/icons';
import { ThumbPager } from '../task/ThumbPager';
import { useQueries } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api, apiPages, fileUrl, thumbUrl, type Asset, type Task } from '../../lib/api';
import { registerStrings } from '../../lib/i18n';
import { SongPlayer } from '../SongPlayer';

registerStrings({
  zh: { outputs: { version: '第 {{n}} 版', title: '产出', lyrics: '歌词', hideLyrics: '收起歌词', style: '风格', none: '还没有产出' } },
  en: {
    outputs: {
      version: 'Version {{n}}',
      title: 'Results',
      lyrics: 'Lyrics',
      hideLyrics: 'Hide lyrics',
      style: 'Style',
      none: 'Nothing yet',
    },
  },
});

function Song({ a }: { a: Asset }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  const req = (a.meta?.request ?? {}) as { lyrics?: string; style?: string };
  const lyrics = (req.lyrics ?? '').trim();
  const tags = (req.style ?? '')
    .split(/[,，]/)
    .map((x) => x.trim())
    .filter(Boolean);
  return (
    <div className="kf-out-song">
      <Flex justify="space-between" align="center" gap={8}>
        <Typography.Text strong ellipsis>
          {a.name}
        </Typography.Text>
        <Flex gap={4}>
          {lyrics && (
            <Button size="small" icon={<FileTextOutlined />} onClick={() => setOpen((o) => !o)}>
              {open ? t('ui.outputs.hideLyrics') : t('ui.outputs.lyrics')}
            </Button>
          )}
          <Button size="small" type="text" icon={<DownloadOutlined />} href={fileUrl(a, true)} aria-label="download" />
        </Flex>
      </Flex>
      <SongPlayer src={fileUrl(a)} lyrics={open ? lyrics : ''} height={260} />
      {tags.length > 0 && (
        <Flex wrap gap={4}>
          {tags.slice(0, 12).map((x) => (
            <Tag key={x}>{x}</Tag>
          ))}
        </Flex>
      )}
    </div>
  );
}

/**
 * Everything this workflow and its chats produced (newest first): songs play here with their lyrics, films / clips
 * play, images preview. The big stage above shows only the latest run.
 */
export function Outputs({ tasks, current, onPick }: { tasks: Task[]; current?: string; onPick?(taskId: string): void }) {
  const { t } = useTranslation();
  const done = tasks.filter((x) => x.status === 'succeeded').slice(0, 8);
  const lists = useQueries({
    queries: done.map((x) => ({
      queryKey: ['assets', 'task', x.id],
      queryFn: () => apiPages<Asset>(`/api/tasks/${x.id}/assets`, 'assets').then((r) => r.assets),
    })),
  });
  // Per task: its songs and images, but only the final video (a film task also keeps every scene clip)
  const assets = lists.flatMap((q) => {
    const list = (q.data ?? []).filter((a) => ['audio', 'video', 'image'].includes(a.kind));
    const vids = list.filter((a) => a.kind === 'video');
    const film = vids.reduce<Asset | null>((b, a) => (!b || Number(a.meta?.seconds ?? 0) > Number(b.meta?.seconds ?? 0) ? a : b), null);
    return list.filter((a) => a.kind !== 'video' || a === film);
  });
  if (!assets.length) return null;
  const songs = assets.filter((a) => a.kind === 'audio');
  const videos = assets.filter((a) => a.kind === 'video');
  const images = assets.filter((a) => a.kind === 'image');
  return (
    <section className="kf-out" aria-label={t('ui.outputs.title')}>
      <h3>{t('ui.outputs.title')}</h3>
      {/* Songs: one card per version, left / right; the one picked plays in the stage above */}
      {onPick && songs.length > 0 ? (
        <ThumbPager
          className="kf-out-cards"
          label={t('ui.outputs.title')}
          current={Math.max(
            0,
            songs.findIndex((a) => a.taskId === current),
          )}
        >
          {songs.map((a, i) => (
            <button
              key={a.id}
              type="button"
              className={`kf-out-card${a.taskId === current ? ' is-on' : ''}`}
              onClick={() => a.taskId && onPick(a.taskId)}
              title={a.name}
            >
              <span className="kf-out-card-n mono">{t('ui.outputs.version', { n: songs.length - i })}</span>
              <span className="kf-out-card-t">{a.name}</span>
              <span className="kf-out-card-m mono">
                <SoundOutlined /> {a.meta?.seconds ? `${Math.round(Number(a.meta.seconds))}s` : ''}
              </span>
            </button>
          ))}
        </ThumbPager>
      ) : (
        songs.map((a) => <Song key={a.id} a={a} />)
      )}
      {videos.length > 0 && (
        <div className="kf-out-grid">
          {videos.map((a) => (
            <figure key={a.id}>
              <video src={fileUrl(a)} poster={thumbUrl(a)} controls preload="none" />
              <figcaption>{a.name}</figcaption>
            </figure>
          ))}
        </div>
      )}
      {images.length > 0 && (
        <Image.PreviewGroup>
          <div className="kf-out-grid is-images">
            {images.map((a) => (
              <Image key={a.id} src={thumbUrl(a)} preview={{ src: fileUrl(a) }} alt={a.name} />
            ))}
          </div>
        </Image.PreviewGroup>
      )}
    </section>
  );
}
