import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { StepSummary } from '../guide/StepSummary';
import { useNavigate } from 'react-router';
import { type PlanAnswer } from './Readable';
import { setWorkflowView, viewPath } from '../../lib/viewPref';
import { Alert, App as AntApp, Button, Flex, Input, Drawer, Select, Space, Tag, Tooltip, Typography } from 'antd';
import {
  PlusOutlined,
  MenuOutlined,
  ReloadOutlined,
  ExpandOutlined,
  CompressOutlined,
  EditOutlined,
  DeleteOutlined,
  BulbOutlined,
  PictureOutlined,
  VideoCameraOutlined,
  CustomerServiceOutlined,
  ApartmentOutlined,
} from '@ant-design/icons';
import { AddMaterials, MaterialList } from '../compose/Attachments';
import { useAttachments } from '../compose/useAttachments';
import { attachmentsAsk } from '../compose/materials';
import { Bubble, Conversations, Prompts, Sender, Think, ThoughtChain, Welcome } from '@ant-design/x';
import type { BubbleItemType } from '@ant-design/x/es/bubble/interface';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiPages, type Chat, type ChatMessage } from '../../lib/api';
import { useSystem } from '../../lib/hooks';
import { useProject } from '../../lib/project';
import { useStudioEvent } from '../../lib/events';
import { TaskProgressCard } from '../TaskProgressCard';
import { ChatCollab } from './ChatCollab';
import { MessageAttachments, splitAttachments } from './MessageAttachments';
import '../../i18n/chat';
import './chat.css';
import { splitOptions } from './options';
import { PermissionDialog, type PermissionReq } from './PermissionDialog';

export interface ChatPanelProps {
  /** Bound workflow (canvas AI assistant); empty means a regular chat */
  workflowId?: string | null;
  /** Specific session; when empty, pick or create the latest session for this context */
  chatId?: string | null;
  onChatChange?: (chatId: string) => void;
  /** Compact mode: for the canvas side panel, hides the session list */
  compact?: boolean;
  /** Prefilled suggested prompts */
  suggestions?: string[];
  height?: number | string;
  /** Rewrite the message before sending (the Agent dock uses it to add the mode prefix) */
  transformOutgoing?: (text: string) => string;
  /** Extra content below the welcome area in an empty session (entry cards) */
  welcomeExtra?: ReactNode;
  /** Extra content above the input (mode chips, etc.) */
  senderHeader?: ReactNode;
  /** External control: send a message directly / fill the input */
  controllerRef?: RefObject<ChatController | null>;
  /** Hide the header title (when the outer dock already has one) */
  hideTitle?: boolean;
  /** Input placeholder */
  placeholder?: string;
  /** Reports the conversation state (the guide view builds its step progress from it) */
  onState?: (s: ChatState) => void;
}

export interface ChatState {
  chatId: string | null;
  messages: ChatMessage[];
  busy: boolean;
  /** A decision dialog (cost / permission) is open */
  waiting: boolean;
  /** The last turn was cut off (reload / restart): the user's message has no reply */
  interrupted: boolean;
}

export interface ChatController {
  send(text: string): void;
  fill(text: string): void;
  /** Stop the agent's current turn */
  stop(): void;
}

/** Leading 【…】 mode prefix in user messages: shown as a tag in the bubble, body shows only the user input */
const MODE_PREFIX = /^【([^】\n]{1,20})】[^\n]*\n\n/;

type Phase = 'idle' | 'connecting' | 'thinking';

export function ChatPanel({
  workflowId = null,
  chatId: controlledId,
  onChatChange,
  compact = false,
  suggestions,
  height = '100%',
  transformOutgoing,
  welcomeExtra,
  senderHeader,
  controllerRef,
  hideTitle,
  placeholder,
  onState,
}: ChatPanelProps) {
  // Maximized: the conversation over the page (long plans, storyboard tables); Esc or the mask restores it
  const [max, setMax] = useState(false);
  useEffect(() => {
    if (!max) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMax(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [max]);
  const { t, i18n } = useTranslation();
  const { message, modal } = AntApp.useApp();
  const qc = useQueryClient();
  const { projectId } = useProject();
  const [mobileHistory, setMobileHistory] = useState(false);
  const { data: sys } = useSystem();

  const chatsKey = ['chats', projectId, workflowId ?? ''];
  const { data: chats = [] } = useQuery({
    queryKey: chatsKey,
    enabled: !!projectId,
    queryFn: () =>
      api<{ chats: Chat[] }>(`/api/projects/${projectId}/chats${workflowId ? `?workflowId=${workflowId}` : ''}`).then((r) => r.chats),
  });

  const [internalId, setInternalId] = useState<string | null>(null);
  // Without a specified session, default to the latest one (derived value, no effect needed)
  const activeId = controlledId ?? internalId ?? chats[0]?.id ?? null;
  const activeRef = useRef<string | null>(activeId);
  useEffect(() => {
    activeRef.current = activeId;
  }, [activeId]);
  const select = useCallback(
    (id: string) => {
      setInternalId(id);
      setMobileHistory(false);
      activeRef.current = id;
      onChatChange?.(id);
    },
    [onChatChange],
  );

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [phase, setPhase] = useState<Phase>('idle');
  const [agentName, setAgentName] = useState<string | undefined>();
  const [input, setInput] = useState('');
  const [permission, setPermission] = useState<PermissionReq | null>(null);
  const nav = useNavigate();
  // The last turn was cut off (page reload / studio restart while the agent worked): the user's message has no reply
  const lastMsg = messages.filter((m) => m.role !== 'system').at(-1);
  const interrupted = !!activeId && phase === 'idle' && !permission && lastMsg?.role === 'user';

  // Reset local state when the session changes (adjusted during render to avoid synchronous setState in an effect)
  const [loadedFor, setLoadedFor] = useState<string | null>(activeId);
  if (loadedFor !== activeId) {
    setLoadedFor(activeId);
    setMessages([]);
    setPhase('idle');
  }

  useEffect(() => {
    if (!activeId) return;
    let alive = true;
    apiPages<ChatMessage, { status: { busy: boolean; agent?: string; pending?: PermissionReq[]; draft?: ChatMessage } }>(
      `/api/chats/${activeId}/messages`,
      'messages',
    )
      .then((r) => {
        if (!alive) return;
        // Cloud: the reply streamed so far by a turn that is still running (a newer copy from an event wins)
        const draft = r.status.draft;
        setMessages((prev) => {
          const all = mergeAll(r.messages, prev);
          return draft && !all.some((m) => m.id === draft.id) ? upsert(all, draft) : all;
        });
        setPhase(r.status.busy ? 'thinking' : 'idle');
        setAgentName(r.status.agent);
        // A dialog the agent is still waiting on (e.g. the page was reloaded while it was open): show it again
        if (r.status.pending?.length) setPermission(r.status.pending[0]);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [activeId]);

  useStudioEvent(
    'chat.message',
    (m: ChatMessage) => {
      if (m.chatId !== activeRef.current) {
        qc.invalidateQueries({ queryKey: ['chats'] });
        return;
      }
      setMessages((prev) => upsert(prev, m));
    },
    [qc],
  );
  useStudioEvent(
    'chat.status',
    (s: { chatId: string; phase: Phase; agent?: string }) => {
      if (s.chatId !== activeRef.current) return;
      setPhase(s.phase);
      if (s.agent) setAgentName(s.agent);
      if (s.phase === 'idle') qc.invalidateQueries({ queryKey: ['chats'] });
    },
    [qc],
  );
  useStudioEvent(
    'chat.permission',
    (p: PermissionReq) => {
      if (p.chatId === activeRef.current || chats.some((c) => c.id === p.chatId)) setPermission(p);
    },
    [chats],
  );

  const streaming = messages.some((m) => m.role === 'assistant' && m.meta?.streaming);
  const busy = phase !== 'idle' || streaming;
  const activeChat = chats.find((c) => c.id === activeId);
  // No progress for a long time (often a 429 from the model service while the Agent backs off and retries) → show a hint instead of spinning forever
  const lastActivity = useRef(0);
  const [idleFor, setIdleFor] = useState(0);
  useEffect(() => {
    lastActivity.current = Date.now();
  }, [messages, phase]);
  useEffect(() => {
    if (!busy) return;
    const h = setInterval(() => setIdleFor(Math.round((Date.now() - lastActivity.current) / 1000)), 5000);
    return () => {
      clearInterval(h);
      setIdleFor(0);
    };
  }, [busy]);
  const stalled = busy && idleFor >= 60;

  async function createChat(): Promise<string> {
    const r = await api<{ chat: { id: string } }>(`/api/projects/${projectId}/chats`, { body: { workflowId: workflowId ?? undefined } });
    await qc.invalidateQueries({ queryKey: ['chats'] });
    select(r.chat.id);
    return r.chat.id;
  }

  const mats = useAttachments(projectId);
  async function send(text: string) {
    const typed = text.trim();
    if ((!typed && !mats.list.length) || !projectId) return;
    if (!mats.validate(false)) return;
    // Pasted / added materials go with the message (images as assets, links and text as their content)
    const body = `${typed}${attachmentsAsk(t, mats.list, false)}`.trim();
    if (busy) {
      message.warning(t('ui.chatx.busy'));
      return;
    }
    try {
      const id = activeRef.current ?? (await createChat());
      setInput('');
      for (const a of mats.list) mats.remove(a.key);
      setPhase('connecting');
      await api(`/api/chats/${id}/messages`, { body: { text: transformOutgoing ? transformOutgoing(body) : body, lang: i18n.language } });
    } catch (e) {
      setPhase('idle');
      message.error((e as Error).message === 'busy' ? t('ui.chatx.busy') : (e as Error).message);
    }
  }

  async function answerPermission(optionId: string | null, extra: Omit<PlanAnswer, 'optionId'> = {}) {
    if (!permission) return;
    await api(`/api/chats/${permission.chatId}/permission`, { body: { requestId: permission.requestId, optionId, ...extra } }).catch(
      () => {},
    );
    setPermission(null);
    // "Edit on the canvas": open this chat's workflow in the canvas view
    if (extra.canvas && workflowId) {
      setWorkflowView(workflowId, 'canvas');
      nav(viewPath(workflowId, 'canvas'));
    }
  }

  function renameChat(c: Chat) {
    let value = c.title;
    modal.confirm({
      title: t('ui.chatx.renameTitle'),
      icon: null,
      content: (
        <Input
          defaultValue={c.title}
          onChange={(e) => {
            value = e.target.value;
          }}
          maxLength={60}
        />
      ),
      onOk: async () => {
        await api(`/api/chats/${c.id}`, { method: 'PATCH', body: { title: value } });
        qc.invalidateQueries({ queryKey: ['chats'] });
      },
    });
  }
  function deleteChat(c: Chat) {
    modal.confirm({
      title: t('ui.chatx.deleteConfirm'),
      okButtonProps: { danger: true },
      onOk: async () => {
        await api(`/api/chats/${c.id}`, { method: 'DELETE' });
        if (c.id === activeRef.current) {
          setInternalId(null);
          activeRef.current = null;
          setMessages([]);
        }
        qc.invalidateQueries({ queryKey: ['chats'] });
      },
    });
  }

  const suggestionList = suggestions ?? (workflowId ? [] : [t('ui.chat.s1'), t('ui.chat.s2'), t('ui.chat.s3'), t('ui.chat.s4')]);
  const promptIcons = [
    <PictureOutlined key="i" />,
    <CustomerServiceOutlined key="m" />,
    <VideoCameraOutlined key="v" />,
    <ApartmentOutlined key="w" />,
  ];

  const items = useMemo<BubbleItemType[]>(
    () =>
      messages
        .filter((m) => m.role !== 'system')
        .map((m) => ({
          key: m.id,
          role: m.role === 'assistant' ? 'ai' : m.role,
          content: m,
          loading: m.role === 'assistant' && m.meta?.streaming && !m.content && !m.meta?.tools?.length && !m.meta?.thoughts,
        })),
    [messages],
  );

  const lastAiId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;
  const sendRef = useRef<(text: string) => void>(() => {});
  useEffect(() => {
    sendRef.current = (text: string) => void send(text);
    if (controllerRef)
      controllerRef.current = {
        send: (text) => sendRef.current(text),
        fill: (text) => setInput(text),
        stop: () => void (activeRef.current && api(`/api/chats/${activeRef.current}/cancel`, { method: 'POST' })),
      };
  });
  const onStateRef = useRef(onState);
  useEffect(() => {
    onStateRef.current = onState;
  });
  useEffect(() => {
    onStateRef.current?.({ chatId: activeId, messages, busy, waiting: !!permission, interrupted });
  }, [activeId, messages, busy, permission, interrupted]);
  const roles = useMemo(
    () => ({
      user: {
        placement: 'end' as const,
        variant: 'filled' as const,
        shape: 'corner' as const,
        avatar: <span className="muse-avatar">{t('ui.chatx.you').slice(0, 1)}</span>,
        contentRender: (m: ChatMessage) => {
          const mode = m.content.match(MODE_PREFIX);
          // The materials block the composer appends for the agent shows as thumbnails, not as its asset_id lines
          const { body, items } = splitAttachments(mode ? m.content.slice(mode[0].length) : m.content);
          return (
            <div style={{ whiteSpace: 'pre-wrap' }}>
              {mode && (
                <Tag className="muse-mode-tag" variant="filled" color="volcano">
                  {mode[1]}
                </Tag>
              )}
              {body}
              <MessageAttachments items={items} />
            </div>
          );
        },
      },
      ai: {
        placement: 'start' as const,
        variant: 'outlined' as const,
        shape: 'corner' as const,
        avatar: (
          <span className="muse-avatar ai">
            <img src="/brand/muse-symbol.png" alt="Kiloframe" />
          </span>
        ),
        // Only the latest reply's quick options are clickable (clicking sends that option)
        contentRender: (m: ChatMessage) => (
          <AssistantContent m={m} onPick={m.id === lastAiId && !busy ? (o) => sendRef.current(o) : undefined} />
        ),
      },
      task: {
        placement: 'start' as const,
        variant: 'borderless' as const,
        // nosemgrep: jsx-not-internationalized -- invisible spacer (visibility: hidden) that keeps task rows aligned with the avatar column; never seen or read
        avatar: (
          <span className="muse-avatar ai" style={{ visibility: 'hidden' }}>
            M
          </span>
        ),
        contentRender: (m: ChatMessage) => (
          <div style={{ width: compact ? 300 : 520, maxWidth: '100%' }}>
            {m.meta?.taskId ? <TaskProgressCard taskId={m.meta.taskId} compact /> : m.content}
          </div>
        ),
      },
    }),
    [t, compact, lastAiId, busy],
  );

  const sideBar = !compact && (
    <div className="muse-chat-side">
      <Button className="muse-conv-new" icon={<PlusOutlined />} block onClick={() => createChat().then(() => setMessages([]))}>
        {t('ui.chat.newChat')}
      </Button>
      <div className="eyebrow" style={{ margin: '6px 8px 6px' }}>
        {t('ui.chatx.conversations')}
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        <Conversations
          items={chats.map((c) => ({
            key: c.id,
            label: c.title,
            icon: c.busy ? <BulbOutlined style={{ color: 'var(--vermilion)' }} /> : undefined,
          }))}
          activeKey={activeId ?? undefined}
          onActiveChange={(k) => select(String(k))}
          menu={(conv) => ({
            items: [
              { key: 'rename', icon: <EditOutlined />, label: t('ui.common.rename') },
              { key: 'delete', icon: <DeleteOutlined />, label: t('ui.common.delete'), danger: true },
            ],
            onClick: ({ key }) => {
              const c = chats.find((x) => x.id === conv.key);
              if (!c) return;
              if (key === 'rename') renameChat(c);
              else deleteChat(c);
            },
          })}
        />
      </div>
    </div>
  );

  return (
    <div className={`muse-chat${max ? ' is-max' : ''}`} style={max ? undefined : { height }}>
      {sideBar}
      {!compact && (
        <Drawer
          className="chat-history-drawer"
          placement="left"
          size={280}
          open={mobileHistory}
          onClose={() => setMobileHistory(false)}
          title={t('ui.refine.conversations')}
        >
          {sideBar}
        </Drawer>
      )}
      <div className="muse-chat-main">
        <div className="muse-chat-bar">
          <Space size={8} style={{ minWidth: 0 }}>
            {!compact && (
              <Button
                type="text"
                className="chat-history-toggle"
                icon={<MenuOutlined />}
                onClick={() => setMobileHistory(true)}
                aria-label={t('ui.refine.conversations')}
              />
            )}

            {/* In compact mode (canvas "AI assistant" tab, dock) the outer container already has a title; do not repeat it, or the narrow panel gets crowded */}
            {hideTitle || compact ? null : (
              <Typography.Text strong ellipsis style={{ maxWidth: 360 }}>
                {activeChat?.title ?? t('ui.chat.title')}
              </Typography.Text>
            )}
            {phase === 'connecting' && (
              <Tag color="gold" variant="filled">
                {t('ui.chat.connecting')}
              </Tag>
            )}
            {phase === 'thinking' && (
              <Tag color="processing" variant="filled">
                {t('ui.chat.thinking')}
              </Tag>
            )}
          </Space>
          <Space size={4}>
            <ChatCollab chat={activeChat} projectId={projectId} compact={compact} disabled={busy} />
            <Tooltip title={agentName ? `${t('ui.chatx.agentReady')} · ${agentName}` : t('ui.chatx.agentOffline')}>
              <Select
                size="small"
                variant="borderless"
                style={{ minWidth: compact ? 120 : 170 }}
                value={activeChat?.agentId ?? sys?.defaultAgentId}
                disabled={!activeChat || busy}
                options={(sys?.agents ?? []).map((a) => ({ value: a.id, label: a.name }))}
                onChange={async (v) => {
                  if (!activeChat) return;
                  await api(`/api/chats/${activeChat.id}`, { method: 'PATCH', body: { agentId: v } });
                  qc.invalidateQueries({ queryKey: ['chats'] });
                  setAgentName(undefined);
                }}
              />
            </Tooltip>
            {compact && (
              <Tooltip title={t('ui.chat.newChat')}>
                <Button size="small" type="text" icon={<PlusOutlined />} onClick={() => createChat().then(() => setMessages([]))} />
              </Tooltip>
            )}
            <Tooltip title={t(max ? 'chatx.restore' : 'chatx.maximize')}>
              <Button
                size="small"
                type="text"
                icon={max ? <CompressOutlined /> : <ExpandOutlined />}
                aria-label={t(max ? 'chatx.restore' : 'chatx.maximize')}
                onClick={() => setMax((m) => !m)}
              />
            </Tooltip>
            <Tooltip title={t('ui.chat.reset')}>
              <Button
                size="small"
                type="text"
                icon={<ReloadOutlined />}
                disabled={!activeId}
                onClick={async () => {
                  if (!activeId) return;
                  await api(`/api/chats/${activeId}/reset`, { method: 'POST' });
                  setPhase('idle');
                  setAgentName(undefined);
                  message.success(t('ui.chatx.resetDone'));
                }}
              />
            </Tooltip>
          </Space>
        </div>

        <div className="muse-chat-list">
          {items.length === 0 ? (
            <div className="muse-chat-welcome rise">
              {compact ? (
                <Typography.Paragraph type="secondary">{t('ui.chatx.emptyCopilot')}</Typography.Paragraph>
              ) : (
                <Welcome
                  variant="borderless"
                  icon={<img src="/brand/muse-symbol.png" width={52} height={52} alt="Kiloframe" />}
                  title={
                    <span className="display" style={{ fontSize: 34 }}>
                      {t('ui.chat.welcome')}
                    </span>
                  }
                  description={t('ui.chat.welcomeDesc')}
                />
              )}
              {suggestionList.length > 0 && (
                <Prompts
                  style={{ marginTop: 20 }}
                  wrap={!compact}
                  vertical={compact}
                  items={suggestionList.map((s, i) => ({ key: String(i), icon: promptIcons[i % promptIcons.length], description: s }))}
                  onItemClick={({ data }) => setInput(String(data.description))}
                />
              )}
              {welcomeExtra}
            </div>
          ) : (
            <Bubble.List items={items} role={roles as any} autoScroll style={{ height: '100%' }} />
          )}
        </div>

        <div className="muse-chat-sender">
          {!compact && !items.length && <p className="chat-prompt-hint">{t('ui.refine.promptHint')}</p>}
          {senderHeader}
          {stalled && <Alert type="warning" showIcon className="chat-stalled" title={t('ui.chatx.stalled', { s: idleFor })} />}
          {interrupted && (
            <Alert
              type="info"
              showIcon
              className="chat-stalled"
              title={t('ui.chatx.interrupted')}
              action={
                <Button size="small" type="primary" onClick={() => send(t('ui.chatx.resumeMsg'))}>
                  {t('ui.chatx.resume')}
                </Button>
              }
            />
          )}
          <MaterialList api={mats} photos={false} />
          <Sender
            prefix={<AddMaterials api={mats} photos={false} />}
            onPasteFile={(files) => void mats.addFiles([...files])}
            value={input}
            onChange={(v) => setInput(v)}
            onSubmit={(v) => send(v)}
            loading={busy}
            onCancel={() => activeId && api(`/api/chats/${activeId}/cancel`, { method: 'POST' })}
            placeholder={placeholder ?? (compact ? t('ui.wf.copilotPh') : t('ui.chat.placeholder'))}
            autoSize={{ minRows: 1, maxRows: 6 }}
          />
        </div>
      </div>

      <PermissionDialog permission={permission} canCanvas={!!workflowId} onAnswer={(o, extra) => void answerPermission(o, extra)} />
    </div>
  );
}

function AssistantContent({ m, onPick }: { m: ChatMessage; onPick?: (text: string) => void }) {
  const { t } = useTranslation();
  const { text: body, options } = splitOptions(m.content ?? '');
  const tools: any[] = m.meta?.tools ?? [];
  const plan: { content: string; status: string }[] = m.meta?.plan ?? [];
  return (
    <Flex vertical gap={8} className="muse-msg-body" style={{ minWidth: 0 }}>
      {m.meta?.thoughts && (
        <Think title={t('ui.chat.thoughts')} loading={m.meta?.streaming && !m.content} defaultExpanded={false}>
          <div style={{ whiteSpace: 'pre-wrap', fontSize: 12.5, color: 'var(--ink-2)' }}>{m.meta.thoughts}</div>
        </Think>
      )}
      {plan.length > 0 && (
        <ThoughtChain
          line="dashed"
          items={plan.map((p, i) => ({
            key: `p${i}`,
            title: p.content,
            status: p.status === 'completed' ? 'success' : p.status === 'in_progress' ? 'loading' : undefined,
          }))}
        />
      )}
      {tools.length > 0 && <StepSummary tools={tools} />}
      {body && (
        <div className="muse-md">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{body}</ReactMarkdown>
        </div>
      )}
      {options.length > 0 && (
        <div className={`muse-options${onPick ? '' : ' is-stale'}`}>
          {options.map((o) => (
            <button key={o} type="button" className="muse-option" disabled={!onPick} onClick={() => onPick?.(o)}>
              {o}
            </button>
          ))}
        </div>
      )}
      {m.meta?.error && <Alert type="error" showIcon title={t('ui.chat.error')} description={m.meta.error} />}
    </Flex>
  );
}

function upsert(list: ChatMessage[], m: ChatMessage): ChatMessage[] {
  const i = list.findIndex((x) => x.id === m.id);
  if (i < 0) return [...list, m].sort((a, b) => a.createdAt - b.createdAt);
  const next = list.slice();
  next[i] = m;
  return next;
}
function mergeAll(server: ChatMessage[], local: ChatMessage[]) {
  let out = server;
  for (const m of local) if (!out.some((x) => x.id === m.id)) out = upsert(out, m);
  return out;
}
