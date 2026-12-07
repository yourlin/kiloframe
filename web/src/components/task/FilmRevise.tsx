import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { App as AntApp, Button, Input, Modal, Popconfirm, Segmented, Tag, Tooltip, Typography } from 'antd';
import {
  ArrowUpOutlined,
  DownOutlined,
  UpOutlined,
  CloseOutlined,
  EyeOutlined,
  LoadingOutlined,
  StopOutlined,
  MessageOutlined,
} from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { Asset, ChatMessage, Task } from '../../lib/api';
import { useStudioEvent } from '../../lib/events';
import { currentStage, lastLineOf, stagesOf } from '../guide/agentSteps';
import { StepBar } from '../guide/GuideProgress';
import { useToolLabel } from '../guide/StepSummary';
import '../guide/strings';
import { useNow } from './taskUtil';
import { api, apiPages, fileUrl } from '../../lib/api';
import { useTasks } from '../../lib/hooks';
import { registerStrings } from '../../lib/i18n';
import { viewPath, wizardView } from '../../lib/viewPref';
import { AddMaterials, MaterialList, pasteFiles } from '../compose/Attachments';
import { useAttachments } from '../compose/useAttachments';
import { attachmentsAsk } from '../compose/materials';
import { useProject } from '../../lib/project';
import { PermissionDialog, type PermissionReq } from '../chat/PermissionDialog';
import type { PlanAnswer } from '../chat/Readable';
import dayjs from 'dayjs';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface HistoryItem {
  chatId: string;
  at: number;
  scope: string;
  text: string;
  polish: boolean;
  reply: string;
}

registerStrings({
  zh: {
    revise: {
      title: '修改这部片',
      sub: '点一个镜头只改它，或者直接说全片哪里不满意；Agent 只改受影响的镜头，没改的直接复用，改完出新的一版',
      whole: '全片',
      scene: '第 {{n}} 镜',
      onlyScene: '只改：第 {{n}} 镜 {{title}}',
      ph: '哪里不满意？例如：第 3 镜的字太小；配乐换成更安静的；结尾多停 2 秒',
      phScene: '这一镜怎么改？例如：标签别挡住光线；动画慢一点；换个颜色',
      send: '发给 Agent',
      polish: '再优化',
      polishHint: '内容不变，Agent 逐镜检查画面、节奏、字幕和配乐，挑最多 3 处打磨',
      sent: '已发给 Agent，{{scope}}',
      working: 'Agent 正在修改…',
      idle: '上一次修改',
      waiting: 'Agent 在等你确认（费用或问题）',
      answer: '去确认',
      chat: '看对话',
      busy: 'Agent 还在改上一条，改完再发；进度在上面',
      newRun: '新的一版',
      open: '打开',
      stop: '中断本次修改',
      stopConfirm: '中断后，Agent 停下这一轮，已开始的渲染也会取消；已经改好的镜头保留在画布上',
      stopped: '已中断',
      phBusy: 'Agent 还在改。可以先写下一条：排队提交会在这一轮结束后接着改，也可以中断这一轮直接按新的改',
      queue: '排队提交',
      interruptSend: '中断并按这条改',
      queuedOk: '已排队（{{scope}}），这一轮改完就接着处理',
      switched: '已中断上一轮，马上按这条改（{{scope}}）',
      queued: '排队中 {{n}} 条，这一轮结束后一起处理：',
      unqueue: '撤回排队',
      preview: '放大预览',
      history: '修改记录（{{n}}）',
      board: '分镜',
      boardHint: '{{n}} 镜 · 点一镜只改它',
      range: '{{a}} 到 {{b}}',
      you: '你',
      agent: 'Agent',
      done: '第 {{n}} 版做好了',
      doneOne: '成片做好了',
      details: '详细步骤和日志',
      polishAsk: '再优化一遍',
      wholeSong: '整首',
      phSong: '哪里不满意？例如：更宏大一点；鼓再重；结尾多留 2 秒；换成大调',
      engineProc: '只用程序作曲',
      engineModel: '允许生成模型',
      engineHint: '修改时用什么作曲：只用 muser 程序作曲（本机免费），或允许 Agent 改用生成模型（付费，能做人声和合唱）',
      more: '展开',
      less: '收起',
    },
  },
  en: {
    revise: {
      title: 'Change this film',
      sub: 'Click a scene to change only it, or say what you do not like about the whole film; the agent changes only the affected scenes, reuses the rest and makes a new version',
      whole: 'Whole film',
      scene: 'Scene {{n}}',
      onlyScene: 'Only: scene {{n}} {{title}}',
      ph: 'What should change? e.g. scene 3 text is too small; quieter music; hold the ending 2 s longer',
      phScene: 'How should this scene change? e.g. keep the label off the light rays; slower animation; another colour',
      send: 'Send to the agent',
      polish: 'Polish',
      polishHint: 'Same content; the agent checks each scene (picture, pacing, captions, music) and fixes at most 3 things',
      sent: 'Sent to the agent, {{scope}}',
      working: 'The agent is changing it…',
      idle: 'Last change',
      waiting: 'The agent is waiting for you (a cost or a question)',
      answer: 'Answer',
      chat: 'Open the chat',
      busy: 'The agent is still on the last request; send this when it is done (progress above)',
      newRun: 'New version',
      open: 'Open',
      stop: 'Stop this change',
      stopConfirm: 'The agent stops this round and any render it started is cancelled; scenes already changed stay on the canvas',
      stopped: 'Stopped',
      phBusy:
        'The agent is still on it. Write the next change: queue it for when this round ends, or stop this round and go with the new one',
      queue: 'Queue',
      interruptSend: 'Stop and do this instead',
      queuedOk: 'Queued ({{scope}}); handled right after this round',
      switched: 'Stopped the last round; doing this one now ({{scope}})',
      queued: '{{n}} queued, handled together after this round:',
      unqueue: 'Withdraw',
      preview: 'Preview',
      history: 'Change history ({{n}})',
      board: 'Storyboard',
      boardHint: '{{n}} scenes · click one to change only it',
      range: '{{a}} to {{b}}',
      you: 'You',
      agent: 'Agent',
      done: 'Version {{n}} is ready',
      doneOne: 'The film is ready',
      details: 'Steps and logs',
      polishAsk: 'Polish it once more',
      wholeSong: 'Whole track',
      phSong: 'What should change? e.g. bigger; heavier drums; hold the ending 2 s longer; a major key',
      engineProc: 'Programmatic only',
      engineModel: 'Allow the song model',
      engineHint:
        'What the change may use: muser programmatic music only (local, free), or let the agent switch to the song model (paid; vocals and choirs)',
      more: 'More',
      less: 'Less',
    },
  },
});

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * Slate-style changes to a finished code-animation film. One hook holds the state the pieces share (the scene picked as
 * the scope, the request being written, the agent's revision chat); the page lays the pieces out: the storyboard under
 * the player, the feed (the ask, past changes and the agent's answers, how this version was made) and the request box beside it.
 */
export function useFilmRevise(task: Task, assets: Asset[]) {
  const { t, i18n } = useTranslation();
  const toolLabel = useToolLabel();
  const qc = useQueryClient();
  const nav = useNavigate();
  const { message } = AntApp.useApp();
  const [scope, setScope] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [chatId, setChatId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const { projectId } = useProject();
  const mats = useAttachments(projectId);
  const wid = task.workflowId!;

  const film = task.graph.nodes.find((n) => n.type === 'edit.compose');
  const order = task.graph.edges
    .filter((e) => e.target === film?.id && /^clip_\d+$/.test(e.targetHandle))
    .sort((x, y) => Number(x.targetHandle.slice(5)) - Number(y.targetHandle.slice(5)))
    .map((e) => e.source);
  // Where each scene sits in the film (dissolves overlap neighbours)
  const overlap = film?.data?.params?.transition === 'fade' ? Number(film.data.params.transition_seconds ?? 0.5) : 0;
  const parts = order.map((nid, i) => {
    const node = task.graph.nodes.find((n) => n.id === nid);
    const out = task.nodeStates[nid]?.outputs?.video as { assetId?: string; seconds?: number } | undefined;
    // A reused render may point at an earlier run's clip: the thumbnail works by id either way
    const asset = out?.assetId ? (assets.find((a) => a.id === out.assetId) ?? { id: out.assetId }) : undefined;
    const seconds = Number(out?.seconds ?? node?.data?.params?.seconds ?? 0);
    return { nid, n: i + 1, title: String(node?.data?.label ?? ''), seconds, asset };
  });
  const scenes = parts.map((p, i) => {
    const from = parts.slice(0, i).reduce((sum, x) => sum + Math.max(0, x.seconds - overlap), 0);
    return { ...p, from, to: from + p.seconds };
  });
  // A muser track instead of a film: no scenes; changes may be held to programmatic music
  const music = !film && task.graph.nodes.some((n) => n.type === 'music.procedural');
  const [engine, setEngineState] = useState<'procedural' | 'model'>(
    () => (localStorage.getItem(`kf-music-engine:${wid}`) as 'procedural' | 'model' | null) ?? 'procedural',
  );
  const setEngine = (v: 'procedural' | 'model') => {
    localStorage.setItem(`kf-music-engine:${wid}`, v);
    setEngineState(v);
  };
  const vertical = ['9:16', '3:4', '4:5'].includes(String(task.graph.nodes.find((n) => n.type === 'motion.scene')?.data?.params?.aspect));

  // The chat changes go to (found on load too, so a reload keeps showing a revision in progress)
  const { data: found } = useQuery({
    queryKey: ['revise-chat', task.id],
    queryFn: () =>
      api<{
        ask: { at: number; text: string; reply: string } | null;
        chatId: string | null;
        busy: boolean;
        history: HistoryItem[];
        queued: { text: string; at: number }[];
      }>(`/api/tasks/${task.id}/revise`),
    refetchInterval: 5000,
  });
  const cid = chatId ?? found?.chatId ?? null;
  const { data: chat } = useQuery({
    queryKey: ['revise-msgs', cid],
    queryFn: () =>
      apiPages<ChatMessage, { status: { busy: boolean; pending?: PermissionReq[] } }>(`/api/chats/${cid}/messages`, 'messages'),
    enabled: !!cid,
    refetchInterval: (q) => (q.state.data?.status.busy ? 2500 : 15000),
  });
  // The agent's reply streams as events (tool calls included) and is only saved when the turn ends
  const [live, setLive] = useState<ChatMessage[]>([]);
  useStudioEvent(
    'chat.message',
    (m: ChatMessage) => {
      if (m?.chatId !== cid) return;
      setLive((l) => [...l.filter((x) => x.id !== m.id), m]);
    },
    [cid],
  );
  useStudioEvent('chat.status', (d) => d?.chatId === cid && void qc.invalidateQueries({ queryKey: ['revise-msgs', cid] }), [cid]);
  const busy = !!chat?.status.busy;
  // The agent is waiting for the user (a cost dialog, a question): answered in the chat
  const waiting = !!chat?.status.pending?.length;
  // Answered here, in the same dialog the chat shows (opened by the "Confirm" button)
  const [asking, setAsking] = useState(false);
  const pendingReq = asking ? (chat?.status.pending?.[0] ?? null) : null;
  useStudioEvent(
    'chat.permission',
    (p: PermissionReq) => p?.chatId === cid && void qc.invalidateQueries({ queryKey: ['revise-msgs', cid] }),
    [cid],
  );
  const answer = async (optionId: string | null, extra: Omit<PlanAnswer, 'optionId'> = {}) => {
    const p = chat?.status.pending?.[0];
    setAsking(false);
    if (!p) return;
    await api(`/api/chats/${p.chatId}/permission`, { body: { requestId: p.requestId, optionId, ...extra } }).catch(() => {});
    void qc.invalidateQueries({ queryKey: ['revise-msgs', cid] });
    if (extra.canvas) nav(viewPath(wid, 'canvas'));
  };
  const { data: runs = [] } = useTasks({ workflowId: wid, limit: 5 });
  const newer = runs.find((r) => r.id !== task.id && r.createdAt > task.createdAt);
  const saved = chat?.messages ?? [];
  // Saved messages win; streamed ones fill in what is not saved yet (the reply in progress)
  const msgs = [...saved, ...live.filter((x) => !saved.some((m) => m.id === x.id))].sort((x, y) => x.createdAt - y.createdAt);
  // This revision: messages from the latest change request on
  const startIdx = msgs
    .map((m) => m.role === 'user' && /^【(修改|再优化)(成片|音乐)】|^\[(Change|Polish) the (film|music)\]/.test(m.content ?? ''))
    .lastIndexOf(true);
  const rev = startIdx >= 0 ? msgs.slice(startIdx) : [];
  const zh = i18n.language !== 'en';
  const stages = rev.length ? stagesOf(rev, { zh, busy, task: newer ?? null }) : [];
  const cur = currentStage(stages);
  const liveCall = busy ? cur?.calls.find((c) => c.status === 'pending' || c.status === 'in_progress') : undefined;
  const lastAgent = [...rev].reverse().find((m) => m.role === 'assistant' && lastLineOf(m.content ?? ''));
  const statusLine = liveCall
    ? t('ui.steps.waitingAgent', { what: toolLabel(liveCall) })
    : busy
      ? lastAgent
        ? lastLineOf(lastAgent.content)
        : t('ui.steps.thinking')
      : '';
  const startedAt = rev[0]?.createdAt ?? 0;
  const now = useNow(busy);
  const elapsed = startedAt ? (busy ? now : (rev.at(-1)?.createdAt ?? startedAt)) - startedAt : 0;

  const sel = scenes.find((s) => s.nid === scope);
  const send = async (polish = false, interrupt = false) => {
    if (!mats.validate(false)) return;
    setSending(true);
    try {
      const materials = attachmentsAsk(t, mats.list, false);
      const r = await api<{ chatId: string; queued?: number }>(`/api/tasks/${task.id}/revise`, {
        body: {
          text: polish ? '' : text.trim(),
          scope: polish ? null : scope,
          polish,
          materials,
          interrupt,
          engine: music ? engine : undefined,
        },
      });
      setChatId(r.chatId);
      if (!polish) setText('');
      for (const a of mats.list) mats.remove(a.key);
      void qc.invalidateQueries({ queryKey: ['revise-msgs', r.chatId] });
      void qc.invalidateQueries({ queryKey: ['revise-chat', task.id] });
      const where = polish
        ? t('ui.revise.polish')
        : sel
          ? t('ui.revise.onlyScene', { n: sel.n, title: sel.title })
          : t(music ? 'revise.wholeSong' : 'revise.whole');
      message.success(
        r.queued ? t(interrupt ? 'revise.switched' : 'revise.queuedOk', { scope: where }) : t('ui.revise.sent', { scope: where }),
      );
    } catch (e) {
      message.error(/busy/.test(String((e as Error).message)) ? t('ui.revise.busy') : (e as Error).message);
    } finally {
      setSending(false);
    }
  };
  const toChat = () => nav(viewPath(wid, wizardView(task.graph)));
  const queued = found?.queued ?? [];
  const stopNow = async () => {
    await api(`/api/tasks/${task.id}/revise/stop`, { method: 'POST' });
    void qc.invalidateQueries({ queryKey: ['revise-chat', task.id] });
    void qc.invalidateQueries({ queryKey: ['revise-msgs', cid] });
    message.success(t('ui.revise.stopped'));
  };
  const unqueue = async () => {
    await api(`/api/tasks/${task.id}/revise/queue`, { method: 'DELETE' });
    void qc.invalidateQueries({ queryKey: ['revise-chat', task.id] });
  };
  return {
    task,
    music,
    engine,
    setEngine,
    scenes,
    vertical,
    scope,
    setScope,
    sel,
    text,
    setText,
    sending,
    send,
    busy,
    waiting,
    newer,
    stages,
    statusLine,
    elapsed,
    cid,
    toChat,
    confirm: () => setAsking(true),
    dialog: <PermissionDialog permission={pendingReq} canCanvas onAnswer={(o, extra) => void answer(o, extra)} />,
    stopNow,
    queued,
    unqueue,
    mats,
    history: found?.history ?? [],
    ask: found?.ask ?? null,
  };
}
export type FilmReviseState = ReturnType<typeof useFilmRevise>;

/** The storyboard under the player: each scene's frame, number, title and where it sits in the film; a click scopes the next change to it */
export function SceneBoard({ r }: { r: FilmReviseState }) {
  const { t } = useTranslation();
  const [preview, setPreview] = useState<string | null>(null);
  const shown = r.scenes.find((s) => s.nid === preview);
  if (!r.scenes.length) return null;
  const pickScene = (nid: string) => r.setScope((c) => (c === nid ? null : nid));
  return (
    <section className="kf-board" aria-label={t('ui.revise.board')}>
      <div className="kf-board-head">
        <strong>{t('ui.revise.board')}</strong>
        <span>{t('ui.revise.boardHint', { n: r.scenes.length })}</span>
      </div>
      <div className={`kf-board-strip${r.vertical ? ' is-vertical' : ''}`} role="listbox" aria-label={t('ui.revise.board')}>
        {r.scenes.map((s) => (
          <div
            key={s.nid}
            role="option"
            tabIndex={0}
            aria-selected={r.scope === s.nid}
            className={`kf-board-scene${r.scope === s.nid ? ' is-on' : ''}`}
            onClick={() => pickScene(s.nid)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), pickScene(s.nid))}
            title={s.title}
          >
            <span className="kf-board-frame">
              {s.asset ? (
                <video
                  src={`${fileUrl(s.asset)}#t=${Math.max(0.5, (s.seconds || 4) * 0.6).toFixed(1)}`}
                  preload="metadata"
                  muted
                  playsInline
                />
              ) : null}
              {s.asset && (
                <button
                  type="button"
                  className="kf-revise-eye"
                  aria-label={t('ui.revise.preview')}
                  title={t('ui.revise.preview')}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPreview(s.nid);
                  }}
                >
                  <EyeOutlined />
                </button>
              )}
            </span>
            <span className="kf-board-t">
              <span className="mono">{s.n}</span> {s.title}
            </span>
            {s.seconds > 0 && <span className="kf-board-at mono">{t('ui.revise.range', { a: clock(s.from), b: clock(s.to) })}</span>}
          </div>
        ))}
      </div>
      <Modal
        open={!!shown}
        onCancel={() => setPreview(null)}
        footer={null}
        destroyOnHidden
        centered
        width={r.vertical ? 460 : 960}
        title={shown ? `${t('ui.revise.scene', { n: shown.n })} ${shown.title}` : ''}
      >
        {shown?.asset && <video className="kf-revise-player" src={fileUrl(shown.asset)} controls autoPlay playsInline />}
      </Modal>
    </section>
  );
}

function Ask({ at, text, chips }: { at: number; text: string; chips: string[] }) {
  const { t } = useTranslation();
  return (
    <div className="kf-feed-you">
      <div className="kf-feed-you-head">
        <strong>{t('ui.revise.you')}</strong>
        <span>{dayjs(at).format('M-D HH:mm')}</span>
      </div>
      {text && (
        <Typography.Paragraph className="kf-feed-you-text" ellipsis={{ rows: 4, expandable: 'collapsible' }}>
          {text}
        </Typography.Paragraph>
      )}
      {chips.length > 0 && (
        <div className="kf-feed-chips">
          {chips.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
      )}
    </div>
  );
}

/** One round of the conversation (an ask and the agent's answer), folded to one line until clicked */
function Turn({ at, text, chip, chips = [], reply }: { at: number; text: string; chip?: string; chips?: string[]; reply: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (open)
    return (
      <div className="kf-feed-turn">
        <button type="button" className="kf-feed-fold" onClick={() => setOpen(false)}>
          <UpOutlined /> {t('ui.revise.less')}
        </button>
        <Ask at={at} text={text} chips={chip ? [chip, ...chips] : chips} />
        {reply && <Says text={reply} />}
      </div>
    );
  return (
    <button type="button" className="kf-feed-row" onClick={() => setOpen(true)} aria-expanded={false}>
      <strong>{t('ui.revise.you')}</strong>
      <span className="kf-feed-row-text">{text}</span>
      {chip && <span className="kf-feed-row-chip">{chip}</span>}
      <span className="kf-feed-row-at">{dayjs(at).format('M-D HH:mm')}</span>
      <DownOutlined />
    </button>
  );
}

/** The agent's answer, as the Markdown it writes; long ones folded to a few lines */
function Says({ text: raw }: { text: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  // The quick-reply buttons the chat shows (an ```options block) mean nothing here
  const text = raw.replace(/```options[\s\S]*?(```|$)/g, '').trim();
  const long = text.length > 260;
  return (
    <div className={`kf-feed-agent${long && !open ? ' is-folded' : ''}`}>
      <div className="kf-feed-md">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
      </div>
      {long && (
        <button type="button" className="kf-feed-more" onClick={() => setOpen((o) => !o)}>
          {open ? t('ui.revise.less') : t('ui.revise.more')}
        </button>
      )}
    </div>
  );
}

/**
 * The feed beside the player, oldest first: the ask that started the work, each change asked since and the agent's answer,
 * how this version was made (a few lines), "version N is ready", then a change in progress.
 */
export function ReviseFeed({
  r,
  brief,
  briefAt,
  chips,
  version,
  steps,
  onDetails,
}: {
  r: FilmReviseState;
  brief: string;
  briefAt: number;
  chips: string[];
  version?: number;
  steps: ReactNode;
  onDetails: () => void;
}) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const items = [...r.history].reverse();
  const before = items.filter((h) => h.at <= r.task.createdAt);
  const after = items.filter((h) => h.at > r.task.createdAt);
  const change = (h: HistoryItem) => (
    <Turn
      key={`${h.chatId}-${h.at}`}
      at={h.at}
      text={h.polish ? t('ui.revise.polishAsk') : h.text}
      chip={h.polish ? t('ui.revise.polish') : h.scope || t('ui.revise.whole')}
      reply={h.reply}
    />
  );
  // Open at the newest
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [items.length, r.busy]);
  return (
    <div className="kf-feed-scroll" ref={box}>
      {(r.ask?.text || brief) && <Turn at={r.ask?.at ?? briefAt} text={r.ask?.text || brief} chips={chips} reply={r.ask?.reply ?? ''} />}
      {before.map(change)}
      <div className="kf-feed-run">
        {steps}
        <button type="button" className="kf-feed-more" onClick={onDetails}>
          {t('ui.revise.details')}
        </button>
      </div>
      <div className="kf-feed-done">{version ? t('ui.revise.done', { n: version }) : t('ui.revise.doneOne')}</div>
      {after.map(change)}
      {(r.busy || r.waiting) && (
        <div className={`kf-revise-progress${r.busy ? ' is-live' : ''}`} role="status" aria-live="polite">
          <div className="kf-revise-progress-head">
            <strong>{t('ui.revise.working')}</strong>
            {r.busy && (
              <Popconfirm title={t('ui.revise.stopConfirm')} okText={t('ui.revise.stop')} onConfirm={() => void r.stopNow()}>
                <Button size="small" danger icon={<StopOutlined />}>
                  {t('ui.revise.stop')}
                </Button>
              </Popconfirm>
            )}
            {r.cid && (
              <Button size="small" type="link" icon={<MessageOutlined />} onClick={r.toChat}>
                {t('ui.revise.chat')}
              </Button>
            )}
          </div>
          {r.waiting && (
            <div className="kf-revise-wait">
              {t('ui.revise.waiting')}
              <Button size="small" type="primary" onClick={r.confirm}>
                {t('ui.revise.answer')}
              </Button>
              {r.dialog}
            </div>
          )}
          {r.busy && r.stages.length > 0 && <StepBar stages={r.stages} elapsedMs={r.elapsed} />}
          {r.statusLine && (
            <p className="kf-revise-line">
              <LoadingOutlined /> {r.statusLine}
            </p>
          )}
        </div>
      )}
      {r.newer && (
        <div className="kf-revise-new">
          {t('ui.revise.newRun')} · {t(`status.${r.newer.status}`)}
          <Button size="small" type="primary" ghost onClick={() => nav(`/works/${r.newer!.id}`)}>
            {t('ui.revise.open')}
          </Button>
        </div>
      )}
      {r.queued.length > 0 && (
        <div className="kf-revise-queued">
          <span>{t('ui.revise.queued', { n: r.queued.length })}</span>
          <ol>
            {r.queued.map((q) => (
              <li key={q.at}>{q.text}</li>
            ))}
          </ol>
          <Button size="small" type="link" onClick={() => void r.unqueue()}>
            {t('ui.revise.unqueue')}
          </Button>
        </div>
      )}
    </div>
  );
}

/** The request box at the foot of the feed: the scope (whole film or the picked scene), the text, materials, send */
export function ReviseBox({ r }: { r: FilmReviseState }) {
  const { t } = useTranslation();
  const go = () => r.text.trim() && !r.sending && void r.send();
  return (
    <div className="kf-feed-box">
      <div className="kf-feed-box-top">
        {r.sel ? (
          <Tag closable closeIcon={<CloseOutlined />} onClose={() => r.setScope(null)} color="processing">
            {t('ui.revise.onlyScene', { n: r.sel.n, title: r.sel.title })}
          </Tag>
        ) : (
          <Tag>{t(r.music ? 'revise.wholeSong' : 'revise.whole')}</Tag>
        )}
        {r.music && (
          <Tooltip title={t('ui.revise.engineHint')}>
            <Segmented
              size="small"
              className="kf-feed-engine"
              value={r.engine}
              onChange={(v) => r.setEngine(v as 'procedural' | 'model')}
              options={[
                { value: 'procedural', label: t('ui.revise.engineProc') },
                { value: 'model', label: t('ui.revise.engineModel') },
              ]}
            />
          </Tooltip>
        )}
      </div>
      <MaterialList api={r.mats} photos={false} />
      <Input.TextArea
        variant="borderless"
        value={r.text}
        onChange={(e) => r.setText(e.target.value)}
        placeholder={r.busy ? t('ui.revise.phBusy') : r.sel ? t('ui.revise.phScene') : t(r.music ? 'revise.phSong' : 'revise.ph')}
        onPaste={(e) => pasteFiles(e, r.mats)}
        autoSize={{ minRows: 2, maxRows: 6 }}
        onPressEnter={(e) => {
          if (!e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            go();
          }
        }}
      />
      <div className="kf-feed-box-foot">
        <AddMaterials api={r.mats} photos={false} />
        {r.busy && (
          <Button size="small" danger disabled={!r.text.trim() || r.sending} onClick={() => void r.send(false, true)}>
            {t('ui.revise.interruptSend')}
          </Button>
        )}
        <Button
          type="primary"
          shape="circle"
          icon={<ArrowUpOutlined />}
          loading={r.sending}
          disabled={!r.text.trim()}
          onClick={go}
          aria-label={r.busy ? t('ui.revise.queue') : t('ui.revise.send')}
          title={r.busy ? t('ui.revise.queue') : t('ui.revise.send')}
        />
      </div>
    </div>
  );
}
