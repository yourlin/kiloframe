import { useState } from 'react';
import { App as AntApp, Button, Checkbox, Empty, Input, Modal, Pagination, Segmented, Spin, Switch, Tag, Typography } from 'antd';
import { CheckOutlined, ScissorOutlined, SearchOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api, type Task } from '../../lib/api';
import { registerStrings } from '../../lib/i18n';

registerStrings({
  zh: {
    jy: {
      export: '导出剪映草稿',
      exporting: '正在生成剪映草稿…',
      hint: '镜头按顺序放在视频轨，配乐和外挂字幕各占一轨；可以先挑剪映的字幕样式、转场、滤镜、特效和贴纸，打开剪映后继续加工',
      done: '已生成剪映草稿「{{name}}」：{{clips}} 段{{music}}{{subs}}{{narr}}。打开剪映首页就能看到（剪映开着的话，切到别的页面再回首页刷新）',
      music: '、配乐',
      subs: '、{{n}} 条字幕',
      narr: '、{{n}} 段旁白（选中「旁白」轨，点「文本朗读」配音）',
      vip: '用到了 {{n}} 个剪映会员素材，导出成片需要剪映会员',
      burned: '这部片的字幕烧在画面里，草稿里没有可编辑字幕；想在剪映里改字幕，修改时选「外挂字幕」重做一版',
      failed: '导出失败：{{error}}',
      title: '导出剪映草稿',
      go: '生成草稿',
      kinds: { subtitle: '字幕模板', flower: '花字', transition: '转场', filter: '滤镜', effect: '特效', sticker: '贴纸' },
      kindHints: {
        subtitle: '套到每一条外挂字幕上（样式、动画由模板决定）',
        flower: '没选字幕模板时，给字幕加花字',
        transition: '每两个镜头之间（不选就照原片：硬切或叠化）',
        filter: '套到每一段画面上',
        effect: '铺满全片的画面特效',
        sticker: '片头 3 秒的贴纸（只有剪映里下载过的贴纸会显示）',
      },
      none: '不用',
      search: '搜索名称或分类',
      freeOnly: '只看免费',
      allCats: '全部',
      vipTag: '会员',
      picked: '已选：{{name}}',
      sound: '配音',
      narration: '旁白放一条文字轨，在剪映里用「文本朗读」配音（剪映的全部音色）',
      narrationNone: '这部片没有旁白配音',
      mute: '静音片段原声（去掉 Studio 的配音，只留配乐）',
      summary: '已选 {{n}} 项剪映素材',
      exportPack: '下载剪映草稿包',
      goPack: '生成草稿包',
      pack: '打包下载：草稿和素材打成一个 zip，拿到装了剪映的电脑上解压',
      packOnly: '这台服务器上没有剪映，草稿会和素材一起打成 zip 供下载',
      packed: '已打包剪映草稿「{{name}}」：{{clips}} 段{{music}}{{subs}}{{narr}}，{{size}} MB',
      unzip:
        '把 zip 解压到剪映草稿目录（解压出的文件夹就是草稿），然后重新打开剪映：\nmacOS：~/Movies/JianyingPro/User Data/Projects/com.lveditor.draft\nWindows：%LOCALAPPDATA%\\JianyingPro\\User Data\\Projects\\com.lveditor.draft\n草稿包在服务器上保留约 1 天',
      again: '下载草稿包',
    },
  },
  en: {
    jy: {
      export: 'Export a JianYing draft',
      exporting: 'Making the JianYing draft…',
      hint: "Scenes in order on the video track, music and soft subtitles on their own tracks; pick JianYing's caption styles, transitions, filters, effects and stickers first, then keep editing in JianYing",
      done: 'JianYing draft "{{name}}" made: {{clips}} clips{{music}}{{subs}}{{narr}}. It is on JianYing\'s home page (if JianYing is open, switch pages and back to refresh)',
      music: ', music',
      subs: ', {{n}} subtitles',
      narr: ', {{n}} narration lines (select the Narration track → Text to speech)',
      vip: 'Uses {{n}} JianYing member items: exporting the film needs a JianYing membership',
      burned:
        'This film has its captions burned into the picture, so the draft has no editable subtitles; for those, make a version with soft subtitles',
      failed: 'Export failed: {{error}}',
      title: 'Export a JianYing draft',
      go: 'Make the draft',
      kinds: {
        subtitle: 'Caption template',
        flower: 'Fancy text',
        transition: 'Transition',
        filter: 'Filter',
        effect: 'Effect',
        sticker: 'Sticker',
      },
      kindHints: {
        subtitle: 'On every soft subtitle (style and animation from the template)',
        flower: 'Fancy text on the subtitles when no caption template is picked',
        transition: 'Between scenes (none = as in the film: cut or dissolve)',
        filter: 'On every clip',
        effect: 'A picture effect over the whole film',
        sticker: 'A sticker over the first 3 s (only stickers downloaded in JianYing show)',
      },
      none: 'None',
      search: 'Search names or categories',
      freeOnly: 'Free only',
      allCats: 'All',
      vipTag: 'Member',
      picked: 'Picked: {{name}}',
      sound: 'Voice',
      narration: "Narration on its own text track, voiced in JianYing with Text to speech (all of JianYing's voices)",
      narrationNone: 'This film has no narration',
      mute: "Mute the clips' own sound (drop the Studio voice-over, keep the music)",
      summary: '{{n}} JianYing items picked',
      exportPack: 'Download a JianYing draft package',
      goPack: 'Make the package',
      pack: 'Download as a package: the draft and its media in one zip, to unzip on a computer with JianYing',
      packOnly: 'JianYing is not on this server: the draft and its media are packed as a zip to download',
      packed: 'JianYing draft "{{name}}" packed: {{clips}} clips{{music}}{{subs}}{{narr}}, {{size}} MB',
      unzip:
        "Unzip it into JianYing's drafts folder (the unzipped folder is the draft), then reopen JianYing:\nmacOS: ~/Movies/JianyingPro/User Data/Projects/com.lveditor.draft\nWindows: %LOCALAPPDATA%\\JianyingPro\\User Data\\Projects\\com.lveditor.draft\nThe package is kept on the server for about a day",
      again: 'Download the package',
    },
  },
});

const KINDS = ['subtitle', 'flower', 'transition', 'filter', 'effect', 'sticker'] as const;
type Kind = (typeof KINDS)[number];
interface Item {
  id: string;
  name: string;
  vip: boolean;
  cover: string;
  cats: string[];
}
interface Result {
  mode?: 'local' | 'package';
  /** Package: the zip's download URL and size */
  url?: string;
  size?: number;
  name: string;
  clips: number;
  subtitles: number;
  music: boolean;
  narration: number;
  vip?: unknown[] | null;
}

/** One kind of JianYing library item: search, category, free only; a grid of covers, one pick (or none) */
function Picker({
  kind,
  value,
  onPick,
}: {
  kind: Kind;
  value?: { id: string; name: string };
  onPick(v?: { id: string; name: string }): void;
}) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [free, setFree] = useState(true);
  const [page, setPage] = useState(1);
  const { data, isFetching } = useQuery({
    queryKey: ['jy-assets', kind, q, cat, free, page],
    queryFn: () =>
      api<{ total: number; cats: string[]; items: Item[] }>(
        `/api/jianying/assets?kind=${kind}&q=${encodeURIComponent(q)}&cat=${encodeURIComponent(cat)}&free=${free ? 1 : 0}&offset=${(page - 1) * 48}`,
      ),
    placeholderData: (prev) => prev,
    staleTime: 5 * 60_000,
  });
  return (
    <div className="kf-jy-picker">
      <div className="kf-jy-bar">
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder={t('ui.jy.search')}
          value={q}
          onChange={(e) => (setQ(e.target.value), setPage(1))}
          style={{ width: 260 }}
        />
        <Checkbox checked={free} onChange={(e) => (setFree(e.target.checked), setPage(1))}>
          {t('ui.jy.freeOnly')}
        </Checkbox>
        <span className="kf-jy-hint">{t(`jy.kindHints.${kind}`)}</span>
      </div>
      <div className="kf-jy-cats">
        {['', ...(data?.cats ?? [])].map((c) => (
          <button
            key={c || 'all'}
            type="button"
            className={`kf-jy-cat${cat === c ? ' is-on' : ''}`}
            onClick={() => (setCat(c), setPage(1))}
          >
            {c || t('ui.jy.allCats')}
          </button>
        ))}
      </div>
      <Spin spinning={isFetching}>
        <div className="kf-jy-grid">
          <button type="button" className={`kf-jy-item is-none${!value ? ' is-on' : ''}`} onClick={() => onPick(undefined)}>
            <span className="kf-jy-cover">{t('ui.jy.none')}</span>
            <span className="kf-jy-name">{t('ui.jy.none')}</span>
          </button>
          {(data?.items ?? []).map((a) => (
            <button
              key={a.id}
              type="button"
              className={`kf-jy-item${value?.id === a.id ? ' is-on' : ''}`}
              title={`${a.name}${a.cats.length ? ` · ${a.cats.join(' / ')}` : ''}`}
              onClick={() => onPick(value?.id === a.id ? undefined : { id: a.id, name: a.name })}
            >
              <span className="kf-jy-cover">
                {a.cover && <img src={a.cover} alt="" loading="lazy" referrerPolicy="no-referrer" />}
                {value?.id === a.id && (
                  <span className="kf-jy-check">
                    <CheckOutlined />
                  </span>
                )}
                {a.vip && <Tag className="kf-jy-vip">{t('ui.jy.vipTag')}</Tag>}
              </span>
              <span className="kf-jy-name">{a.name}</span>
            </button>
          ))}
        </div>
        {!isFetching && !data?.items.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />}
      </Spin>
      {(data?.total ?? 0) > 48 && (
        <Pagination
          size="small"
          current={page}
          pageSize={48}
          total={data!.total}
          showSizeChanger={false}
          onChange={setPage}
          style={{ marginTop: 10 }}
        />
      )}
    </div>
  );
}

/** Whether the export can run here; `local`: JianYing's drafts folder is on the server's machine (else a zip package) */
function useJianying() {
  const { data } = useQuery({
    queryKey: ['jianying'],
    queryFn: () => api<{ available: boolean; local?: boolean; package?: boolean }>('/api/jianying'),
    staleTime: 60_000,
  });
  return { available: !!data?.available, local: !!data?.local };
}

/** Whether jianying-pro is installed on this machine (the export is offered only then) */
export function useJianyingAvailable() {
  return useJianying().available;
}

const fetchFile = (url: string) => {
  const a = document.createElement('a');
  a.href = url;
  a.click();
};

/**
 * A finished video work → a JianYing draft on this machine, dressed with JianYing's own library (shown only when jianying-pro is installed).
 * Uncontrolled: a button with a hint line. Controlled (`open` given): just the dialog, opened from a menu; the result comes as a notice.
 */
export function JianyingExport({ task, open: openProp, onClose }: { task: Task; open?: boolean; onClose?: () => void }) {
  const { t } = useTranslation();
  const { message, notification } = AntApp.useApp();
  const controlled = openProp !== undefined;
  const [openState, setOpenState] = useState(false);
  const open = controlled ? openProp : openState;
  const setOpen = (v: boolean) => (controlled ? !v && onClose?.() : setOpenState(v));
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Result | null>(null);
  const [kind, setKind] = useState<Kind>('subtitle');
  const [look, setLook] = useState<Partial<Record<Kind, { id: string; name: string }>>>({});
  const [narration, setNarration] = useState(true);
  const [mute, setMute] = useState(false);
  const { available, local } = useJianying();
  const [packChoice, setPackChoice] = useState(false);
  const pack = !local || packChoice;
  if (!available || task.status !== 'succeeded') return null;
  // Captions drawn by the style kit (not soft): the draft cannot have them as text
  const burned = task.graph.nodes.some((n) => n.type === 'motion.scene' && n.data?.params?.caption_mode !== 'soft');
  // Narration = the text of voice nodes feeding scenes
  const hasNarration = task.graph.edges.some(
    (e) => e.targetHandle === 'voice' && /^audio\.(tts|polly)$/.test(task.graph.nodes.find((n) => n.id === e.source)?.type ?? ''),
  );
  const picked = Object.values(look).filter(Boolean).length;
  const run = async () => {
    setBusy(true);
    try {
      const body = {
        look: Object.fromEntries(Object.entries(look).map(([k, v]) => [k, v?.id])),
        narration: hasNarration && narration,
        muteVoice: hasNarration && narration && mute,
        package: pack,
      };
      const r = await api<Result>(`/api/tasks/${task.id}/jianying`, { body });
      setDone(r);
      setOpen(false);
      if (r.mode === 'package' && r.url) fetchFile(r.url);
      if (controlled)
        notification.success({
          message: t('ui.jy.title'),
          description: [
            doneText(r),
            r.mode === 'package' ? t('ui.jy.unzip') : '',
            r.vip?.length ? t('ui.jy.vip', { n: r.vip.length }) : '',
            !r.subtitles && burned ? t('ui.jy.burned') : '',
          ]
            .filter(Boolean)
            .join('\n'),
          duration: 0,
          style: { whiteSpace: 'pre-line' },
        });
    } catch (e) {
      message.error(t('ui.jy.failed', { error: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  };
  const doneText = (r: Result) =>
    t(r.mode === 'package' ? 'ui.jy.packed' : 'ui.jy.done', {
      size: ((r.size ?? 0) / 1e6).toFixed(1),
      name: r.name,
      clips: r.clips,
      music: r.music ? t('ui.jy.music') : '',
      subs: r.subtitles ? t('ui.jy.subs', { n: r.subtitles }) : '',
      narr: r.narration ? t('ui.jy.narr', { n: r.narration }) : '',
    });
  const dialog = (
    <Modal
      open={open}
      onCancel={() => setOpen(false)}
      title={t('ui.jy.title')}
      centered
      width="min(1280px, calc(100vw - 64px))"
      className="kf-jy-modal"
      okText={pack ? t('ui.jy.goPack') : t('ui.jy.go')}
      okButtonProps={{ loading: busy, icon: <ScissorOutlined /> }}
      onOk={() => void run()}
      destroyOnHidden
    >
      <Segmented
        value={kind}
        onChange={(v) => setKind(v as Kind)}
        options={KINDS.map((k) => ({
          value: k,
          label: (
            <span>
              {t(`jy.kinds.${k}`)}
              {look[k] && <CheckOutlined style={{ marginLeft: 6, color: 'var(--vermilion)' }} />}
            </span>
          ),
        }))}
      />
      {look[kind] && <div className="kf-jy-picked">{t('ui.jy.picked', { name: look[kind]!.name })}</div>}
      <Picker key={kind} kind={kind} value={look[kind]} onPick={(v) => setLook((l) => ({ ...l, [kind]: v }))} />
      <div className="kf-jy-sound">
        <strong>{t('ui.jy.sound')}</strong>
        {hasNarration ? (
          <>
            <label>
              <Switch size="small" checked={narration} onChange={setNarration} /> {t('ui.jy.narration')}
            </label>
            <label>
              <Switch size="small" checked={mute} disabled={!narration} onChange={setMute} /> {t('ui.jy.mute')}
            </label>
          </>
        ) : (
          <Typography.Text type="secondary">{t('ui.jy.narrationNone')}</Typography.Text>
        )}
        {picked > 0 && <span className="kf-jy-count">{t('ui.jy.summary', { n: picked })}</span>}
      </div>
      <div className="kf-jy-sound">
        {local ? (
          <label>
            <Switch size="small" checked={packChoice} onChange={setPackChoice} /> {t('ui.jy.pack')}
          </label>
        ) : (
          <Typography.Text type="secondary">{t('ui.jy.packOnly')}</Typography.Text>
        )}
      </div>
      {pack && (
        <Typography.Paragraph type="secondary" style={{ fontSize: 12, whiteSpace: 'pre-line', marginTop: 8 }}>
          {t('ui.jy.unzip')}
        </Typography.Paragraph>
      )}
    </Modal>
  );
  if (controlled) return dialog;
  return (
    <div className="kf-jy">
      <Button icon={<ScissorOutlined />} loading={busy} onClick={() => setOpen(true)}>
        {busy ? t('ui.jy.exporting') : local ? t('ui.jy.export') : t('ui.jy.exportPack')}
      </Button>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {done ? doneText(done) : t('ui.jy.hint')}
      </Typography.Text>
      {done?.mode === 'package' && done.url && (
        <>
          <Button size="small" type="link" onClick={() => fetchFile(done.url!)}>
            {t('ui.jy.again')}
          </Button>
          <Typography.Text type="secondary" style={{ fontSize: 12, whiteSpace: 'pre-line' }}>
            {t('ui.jy.unzip')}
          </Typography.Text>
        </>
      )}
      {!!done?.vip?.length && (
        <Typography.Text type="warning" style={{ fontSize: 12 }}>
          {t('ui.jy.vip', { n: done.vip.length })}
        </Typography.Text>
      )}
      {done && !done.subtitles && burned && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {t('ui.jy.burned')}
        </Typography.Text>
      )}
      {dialog}
    </div>
  );
}
