import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Button, Result, Typography } from 'antd';
import { ArrowLeftOutlined, ArrowRightOutlined, CloseOutlined, LoadingOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { InlineTitle } from '../components/InlineTitle';
import '../components/works/strings';
import { api, taskRunMs, type Workflow } from '../lib/api';
import { registerStrings } from '../lib/i18n';
import { useTask, useTaskAssets, useTasks } from '../lib/hooks';
import { ChatPanel, type ChatController, type ChatState } from '../components/chat/ChatPanel';
import { ModeSwitch } from '../components/ModeSwitch';
import { TaskStage } from '../components/task/TaskStage';
import { Outputs } from '../components/guide/Outputs';
import { useNow } from '../components/task/taskUtil';
import { fmtDuration } from '../components/manage/util';
import { setWorkflowView, viewPath, wizardView } from '../lib/viewPref';
import { currentStage, isConfirmed, lastLineOf, latestStills, pendingDecision, stagesOf } from '../components/guide/agentSteps';
import { AskBar, DecisionCard, StageBody, StepBar, StepList } from '../components/guide/GuideProgress';
import { useToolLabel } from '../components/guide/StepSummary';

registerStrings({
  zh: {
    guide: {
      back: '画布',
      brief: '你的描述',
      empty: 'Agent 会在这里和你确认需求、搭好流程并开始生成；做出来的东西会显示在左边。',
      building: '还没有开始生成：在右边和 Agent 说说你想要什么',
      lastRun: '最近一次运行',
      openTask: '任务详情',
      storyboard: '打开故事板',
      notFound: '找不到这个画布',
      placeholder: '继续和 Agent 说：改哪里、换什么风格、加一段…',
    },
  },
  en: {
    guide: {
      back: 'Canvases',
      brief: 'Your brief',
      empty: 'The agent confirms what you want, builds the flow and starts generating here; results show on the left.',
      building: 'Nothing generated yet: tell the agent what you want on the right',
      lastRun: 'Latest run',
      openTask: 'Task details',
      storyboard: 'Open the storyboard',
      notFound: 'Canvas not found',
      placeholder: 'Keep talking to the agent: what to change, another style, one more scene…',
    },
  },
});

/** Guided view of a workflow (Slate-style). Before the plan is confirmed: progress on the left, the agent conversation on
 *  the right. Once it is (cost approved, or paid / render steps started, or a run exists): a full-width "in progress" view —
 *  step bar, the current stage, the step list, decisions as cards on top, one line to talk to the agent; the full
 *  conversation stays mounted in a drawer (its dialogs, streaming and send / stop keep working). */
export default function GuidePage() {
  const { id = '' } = useParams();
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const label = useToolLabel();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const { data: wf, isLoading } = useQuery({
    queryKey: ['workflow', id],
    queryFn: () => api<{ workflow: Workflow }>(`/api/workflows/${id}`).then((r) => r.workflow),
  });
  // This workflow's runs plus what its chats generated directly (a song, the film workflow the agent built)
  const { data: runs = [] } = useTasks({ workflowId: id, withChats: 1, limit: 20 });
  // The version shown on the stage: the newest run, or the one picked under it (back to the newest when a new run starts)
  const [pickRun, setPickRun] = useState<string | null>(null);
  const [newest, setNewest] = useState(runs[0]?.id);
  if (newest !== runs[0]?.id) {
    setNewest(runs[0]?.id);
    setPickRun(null);
  }
  const { data: task } = useTask(pickRun ?? runs[0]?.id);
  const done = task?.status === 'succeeded' || task?.status === 'failed' || task?.status === 'cancelled';
  const { data: assets = [] } = useTaskAssets(task?.id ?? '', !!task && (done || task.progress > 0));
  const active = task?.status === 'running' || task?.status === 'queued';

  const [chat, setChat] = useState<ChatState>({ chatId: null, messages: [], busy: false, waiting: false, interrupted: false });
  const onState = useCallback((s: ChatState) => setChat(s), []);
  const [drawer, setDrawer] = useState(false);
  // Music made with muser: every follow-up says which engine to keep (the first ask's choice does not carry over on its own)
  const [engine, setEngineState] = useState<'procedural' | 'model'>(
    () => (localStorage.getItem(`kf-music-engine:${id}`) as 'procedural' | 'model' | null) ?? 'procedural',
  );
  const setEngine = (v: 'procedural' | 'model') => {
    localStorage.setItem(`kf-music-engine:${id}`, v);
    setEngineState(v);
  };
  const now = useNow(!!active || chat.busy);
  const zh = i18n.language.startsWith('zh');
  const stages = useMemo(
    () =>
      stagesOf(chat.messages, {
        zh,
        busy: chat.busy,
        task: task ? { status: task.status, startedAt: task.startedAt, finishedAt: task.finishedAt, progress: task.progress } : null,
      }),
    [chat.messages, chat.busy, zh, task],
  );
  const started = chat.messages.some((m) => m.role === 'user');
  const making = started && isConfirmed(stages, !!task);
  const finished = making && task?.status === 'succeeded' && !chat.busy;
  const stills = useMemo(() => latestStills(chat.messages), [chat.messages]);

  // The create page hands over the first message as ?agent=: send it once the chat is ready, then drop the param
  const ctrl = useRef<ChatController | null>(null);
  // `?agent=1`: the message waits in session storage (older links carry the text itself)
  const askParam = params.get('agent');
  const ask = askParam === '1' ? sessionStorage.getItem(`kf-ask:${id}`) : askParam;
  const [sent, setSent] = useState<string | null>(null);
  useEffect(() => {
    if (!ask || sent === ask) return;
    let tries = 0;
    const h = setInterval(() => {
      const c = ctrl.current;
      if (!c && ++tries < 60) return;
      clearInterval(h);
      c?.send(ask);
      setSent(ask);
      sessionStorage.removeItem(`kf-ask:${id}`);
      setParams(
        (p) => {
          p.delete('agent');
          return p;
        },
        { replace: true },
      );
    }, 250);
    return () => clearInterval(h);
  }, [ask, sent, setParams]);

  if (isLoading) return null;
  if (!wf) return <Result status="404" title={t('ui.guide.notFound')} extra={<Link to="/workflows">{t('ui.guide.back')}</Link>} />;
  const brief = (wf.description ?? '').trim();
  const toCanvas = () => {
    setWorkflowView(id, 'canvas');
    nav(viewPath(id, 'canvas'));
  };
  const firstAsk = chat.messages.find((m) => m.role === 'user')?.content ?? '';
  const procedural = /make_music|muser|程序编曲/.test(firstAsk) || !!wf.graph?.nodes?.some((n) => n.type === 'music.procedural');
  const send = (text: string) => ctrl.current?.send(procedural ? `${text}\n\n${t(`steps.engineAsk.${engine}`)}` : text);

  // Elapsed: from the first message to now while working, else to the last activity
  const times = chat.messages.map((m) => m.createdAt);
  const first = times.length ? Math.min(...times) : 0;
  const lastAt = Math.max(first, ...times, task?.finishedAt ?? 0);
  const elapsed = first ? (chat.busy || active ? now : lastAt) - first : 0;
  const decision = pendingDecision(chat.messages, stages, chat.busy || chat.waiting, chat.interrupted);

  // Status line: what the agent is doing right now, else its latest sentence
  const cur = currentStage(stages);
  const liveCall = chat.busy ? cur?.calls.find((c) => c.status === 'pending' || c.status === 'in_progress') : undefined;
  const lastAgent = [...chat.messages].reverse().find((m) => m.role === 'assistant' && lastLineOf(m.content ?? ''));
  const status = liveCall
    ? t('ui.steps.waitingAgent', { what: label(liveCall) })
    : lastAgent
      ? lastLineOf(lastAgent.content)
      : chat.busy
        ? t('ui.steps.thinking')
        : '';

  const stage = task ? (
    <div className="kf-guide-left">
      <TaskStage task={task} assets={assets} now={now} />
      <Link to={`/works/${task.id}`} className="kf-guide-run">
        <span>{t('ui.guide.lastRun')}</span>
        <span className="mono">{task.title}</span>
        <span className="kf-guide-run-go">
          {t('ui.guide.openTask')} <ArrowRightOutlined />
        </span>
      </Link>
    </div>
  ) : (
    <div className="kf-guide-left">
      <StageBody stills={stills} stages={stages} busy={chat.busy} started={started} />
      {!started && wizardView(wf.graph) === 'storyboard' && (
        <Button type="link" onClick={() => nav(viewPath(id, 'storyboard'))}>
          {t('ui.guide.storyboard')}
        </Button>
      )}
    </div>
  );

  return (
    <div className={`kf-task kf-guide${making ? ' is-making' : ''}`}>
      <header className="kf-task-head">
        <Link to="/workflows" className="kf-task-back">
          <ArrowLeftOutlined /> {t('ui.guide.back')}
        </Link>
        <InlineTitle
          value={wf.name}
          label={t('ui.works.renameWork')}
          onSave={async (v) => {
            await api(`/api/workflows/${wf.id}/title`, { body: { title: v } });
            for (const k of ['workflow', 'workflows', 'tasks', 'task']) void qc.invalidateQueries({ queryKey: [k] });
          }}
        />
        {making && <span className="kf-guide-mode">{finished ? t('ui.steps.delivered') : t('ui.steps.making')}</span>}
        {task && (
          <span className={`kf-task-pill is-${task.status}`}>
            {active && <LoadingOutlined />}
            {t(`status.${task.status}`)}
            <span className="mono">{fmtDuration(taskRunMs(task, now))}</span>
          </span>
        )}
        <ModeSwitch value="wizard" onChange={(m) => m === 'workflow' && toCanvas()} />
      </header>
      {brief && (
        <div className="kf-task-brief">
          <span>{t('ui.guide.brief')}</span>
          <Typography.Paragraph ellipsis={{ rows: 2, expandable: 'collapsible' }}>{brief}</Typography.Paragraph>
        </div>
      )}
      <div className="kf-task-grid kf-guide-grid">
        <main className="kf-guide-main">
          {making && <DecisionCard decision={decision} onSend={send} onCanvas={toCanvas} />}
          {started && <StepBar stages={stages} elapsedMs={elapsed} />}
          {making && status && decision?.kind !== 'ask' && (
            <p className={`kf-guide-status${chat.busy ? ' is-live' : ''}`} aria-live="polite">
              {chat.busy && <LoadingOutlined />}
              <span>{status}</span>
            </p>
          )}
          {stage}
          <Outputs tasks={runs} current={task?.id} onPick={setPickRun} />
          {started && <StepList stages={stages} messages={chat.messages} now={now} />}
          {making && (
            <AskBar
              busy={chat.busy}
              done={finished}
              onSend={send}
              engine={procedural ? engine : undefined}
              onEngine={setEngine}
              onStop={() => ctrl.current?.stop()}
              onChat={() => setDrawer(true)}
            />
          )}
        </main>
        {making && drawer && <div className="kf-guide-mask" onClick={() => setDrawer(false)} />}
        <aside
          className={`kf-task-side kf-guide-chat${making ? ' is-drawer' : ''}${making && drawer ? ' is-open' : ''}`}
          aria-hidden={making && !drawer ? true : undefined}
          aria-label={t('ui.steps.chatTitle')}
        >
          {making && (
            <div className="kf-guide-drawer-head">
              <strong>{t('ui.steps.chatTitle')}</strong>
              <Button
                type="text"
                size="small"
                icon={<CloseOutlined />}
                onClick={() => setDrawer(false)}
                aria-label={t('ui.common.close')}
              />
            </div>
          )}
          <ChatPanel workflowId={id} compact controllerRef={ctrl} placeholder={t('ui.guide.placeholder')} height="100%" onState={onState} />
        </aside>
      </div>
    </div>
  );
}
