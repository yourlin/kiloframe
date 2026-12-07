import { useState, type ReactNode } from 'react';
import { Button, Image, Input, Segmented, Tooltip, Typography } from 'antd';
import {
  CheckOutlined,
  CloseOutlined,
  DownOutlined,
  ExclamationCircleFilled,
  LoadingOutlined,
  MessageOutlined,
  PartitionOutlined,
  SendOutlined,
  StopOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { ChatMessage } from '../../lib/api';
import { splitOptions } from '../chat/options';
import { fmtDuration } from '../manage/util';
import {
  currentStage,
  notesByStage,
  progressOf,
  shownStages,
  stillsOf,
  subjectOf,
  type Decision,
  type Stage,
  type StageKey,
  type Still,
} from './agentSteps';
import { useToolLabel } from './StepSummary';
import './strings';
import './guide.css';

/** Slate-style step bar: every stage that happened (plus delivery), the current one highlighted */
export function StepBar({ stages, elapsedMs }: { stages: Stage[]; elapsedMs: number }) {
  const { t } = useTranslation();
  const shown = shownStages(stages);
  const p = progressOf(stages);
  const cur = currentStage(stages);
  return (
    <div className="kf-stepbar">
      <div className="kf-stepbar-meta">
        <strong>
          {cur ? t('ui.steps.now', { what: t(`steps.stages.${cur.key}`) }) : t('ui.steps.progress', { done: p.done, total: p.total })}
        </strong>
        <span className="mono">
          {p.pct}%{elapsedMs >= 1000 && ` · ${t('ui.steps.elapsed', { t: fmtDuration(elapsedMs) })}`}
        </span>
      </div>
      <ol className="kf-stepbar-track" style={{ ['--n' as string]: shown.length }}>
        {shown.map((s) => (
          <li key={s.key} className={`is-${s.status}`} title={s.note}>
            <i />
            <span>{t(`steps.stages.${s.key}`)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Stills({ stills }: { stills: Still[] }) {
  return (
    <Image.PreviewGroup>
      <div className="kf-stills">
        {stills.map((s, i) => (
          <figure key={`${s.url}-${i}`}>
            <Image src={s.url} alt="" />
            <figcaption className="mono">{s.at.toFixed(1)}s</figcaption>
          </figure>
        ))}
      </div>
    </Image.PreviewGroup>
  );
}

/** Middle area when there is no run to show yet: the latest preview frames, or what the agent is doing */
export function StageBody({ stills, stages, busy, started }: { stills: Still[]; stages: Stage[]; busy: boolean; started: boolean }) {
  const { t } = useTranslation();
  const label = useToolLabel();
  const cur = currentStage(stages);
  const liveCall = cur?.calls.find((c) => c.status === 'pending' || c.status === 'in_progress');
  if (stills.length) return <Stills stills={stills} />;
  return (
    <div className="kf-stage is-empty">
      <div className="kf-stage-empty">
        {busy ? <LoadingOutlined /> : <MessageOutlined />}
        <span>
          {!started
            ? t('ui.guide.building')
            : busy
              ? liveCall
                ? t('ui.steps.waitingAgent', { what: label(liveCall) })
                : t('ui.steps.thinking')
              : t('ui.steps.idle')}
        </span>
        {!started && (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {t('ui.guide.empty')}
          </Typography.Text>
        )}
      </div>
    </div>
  );
}

function stageDuration(s: Stage, now: number) {
  if (!s.startedAt) return '';
  const end = s.status === 'live' ? now : (s.endedAt ?? s.startedAt);
  return end - s.startedAt >= 1000 ? fmtDuration(end - s.startedAt) : '';
}

/** "Step by step" list under the stage: one row per stage, expandable to its frames, sources, notes */
export function StepList({ stages, messages, now }: { stages: Stage[]; messages: ChatMessage[]; now: number }) {
  const { t } = useTranslation();
  const label = useToolLabel();
  const [open, setOpen] = useState<StageKey | null>(null);
  const notes = notesByStage(messages);
  const shown = shownStages(stages);
  return (
    <section className="kf-gs">
      <h3>{t('ui.steps.stepsTitle')}</h3>
      <ol>
        {shown.map((s) => {
          const ns = notes.get(s.key) ?? [];
          const stills = s.key === 'preview' ? s.calls.flatMap(stillsOf) : [];
          const subjects = [...new Set(s.calls.map(subjectOf).filter(Boolean))];
          const lastAgent = [...ns].reverse().find((n) => n.who === 'agent')?.text;
          const can = !!(ns.length || stills.length || s.calls.length);
          const isOpen = open === s.key;
          const dur = stageDuration(s, now);
          return (
            <li key={s.key} className={`is-${s.status}`}>
              <button
                type="button"
                className="kf-gs-h"
                aria-expanded={isOpen}
                disabled={!can}
                onClick={() => setOpen(isOpen ? null : s.key)}
              >
                <span className="kf-gs-mk">
                  {s.status === 'done' ? (
                    <CheckOutlined />
                  ) : s.status === 'failed' ? (
                    <CloseOutlined />
                  ) : s.status === 'live' ? (
                    <LoadingOutlined />
                  ) : null}
                </span>
                <b>{t(`steps.stages.${s.key}`)}</b>
                <span className="kf-gs-note">
                  {s.note}
                  {lastAgent && lastAgent !== s.note && <em>{lastAgent}</em>}
                </span>
                {dur && <time className="mono">{dur}</time>}
                {can && <DownOutlined className="kf-gs-chev" />}
              </button>
              {!isOpen &&
                ns
                  .filter((n) => n.who === 'user')
                  .map((n, i) => (
                    <p key={i} className="kf-gs-say is-user is-inline">
                      <b>{t('ui.steps.yourNote')}</b>
                      {n.text}
                    </p>
                  ))}
              {isOpen && (
                <div className="kf-gs-detail">
                  {s.note && <p>{s.note}</p>}
                  {stills.length > 0 && <Stills stills={stills.slice(-12)} />}
                  {s.key !== 'preview' && subjects.length > 0 && s.key !== 'understand' && (
                    <ul className="kf-gs-subjects">
                      {s.calls.map((c) => (
                        <li key={c.id}>{label(c)}</li>
                      ))}
                    </ul>
                  )}
                  {ns.map((n, i) => (
                    <p key={i} className={`kf-gs-say is-${n.who}`}>
                      {n.who === 'user' && <b>{t('ui.steps.yourNote')}</b>}
                      {n.text}
                    </p>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Things only the user can decide, shown at the top of the main area instead of inside the conversation */
export function DecisionCard({
  decision,
  onSend,
  onCanvas,
}: {
  decision: Decision | null;
  onSend(text: string): void;
  onCanvas?: () => void;
}) {
  const { t } = useTranslation();
  const [reply, setReply] = useState('');
  if (!decision) return null;
  const answer = () => {
    if (!reply.trim()) return;
    onSend(reply.trim());
    setReply('');
  };
  let body: ReactNode;
  if (decision.kind === 'interrupted')
    body = (
      <>
        <p>{t('ui.steps.interrupted')}</p>
        <div className="kf-decide-actions">
          <Button type="primary" onClick={() => onSend(t('ui.steps.resumeMsg'))}>
            {t('ui.steps.resume')}
          </Button>
        </div>
      </>
    );
  else if (decision.kind === 'canvas')
    body = (
      <>
        <p>{t('ui.steps.canvasWait')}</p>
        <div className="kf-decide-actions">
          {onCanvas && (
            <Button icon={<PartitionOutlined />} onClick={onCanvas}>
              {t('ui.steps.openCanvas')}
            </Button>
          )}
          <Button type="primary" onClick={() => onSend(t('ui.steps.canvasDoneMsg'))}>
            {t('ui.steps.canvasDone')}
          </Button>
        </div>
      </>
    );
  else
    body = (
      <>
        <p className="kf-decide-q">
          <span className="eyebrow">{t('ui.steps.agentAsks')}</span>
          {decision.text}
        </p>
        {decision.options.length > 0 && (
          <div className="kf-decide-actions">
            {decision.options.map((o) => (
              <Button key={o} onClick={() => onSend(o)}>
                {o}
              </Button>
            ))}
          </div>
        )}
        <div className="kf-decide-reply">
          <Input value={reply} onChange={(e) => setReply(e.target.value)} onPressEnter={answer} placeholder={t('ui.steps.ask')} />
          <Button type="primary" disabled={!reply.trim()} onClick={answer}>
            {t('ui.steps.reply')}
          </Button>
        </div>
      </>
    );
  return (
    <div className="kf-decide" role="alert">
      <ExclamationCircleFilled />
      <div>{body}</div>
    </div>
  );
}

/** Bottom bar of the in-progress view: one line to the agent, stop, and the full conversation as a secondary entry */
export function AskBar({
  busy,
  done,
  onSend,
  onStop,
  onChat,
  engine,
  onEngine,
}: {
  busy: boolean;
  done: boolean;
  onSend(t: string): void;
  onStop(): void;
  onChat(): void;
  /** Music works: which engine the next change may use (muser only, or the song model too) */
  engine?: 'procedural' | 'model';
  onEngine?(v: 'procedural' | 'model'): void;
}) {
  const { t } = useTranslation();
  const [v, setV] = useState('');
  const go = () => {
    if (!v.trim()) return;
    onSend(v.trim());
    setV('');
  };
  return (
    <div className="kf-askbar">
      {engine && onEngine && (
        <Tooltip title={t('ui.steps.engineHint')}>
          <Segmented
            value={engine}
            onChange={(v) => onEngine(v as 'procedural' | 'model')}
            options={[
              { value: 'procedural', label: t('ui.steps.engineProc') },
              { value: 'model', label: t('ui.steps.engineModel') },
            ]}
          />
        </Tooltip>
      )}
      <Input
        size="large"
        value={v}
        onChange={(e) => setV(e.target.value)}
        onPressEnter={go}
        placeholder={done ? t('ui.steps.askDone') : t('ui.steps.ask')}
        suffix={
          <Button
            type="primary"
            shape="circle"
            size="small"
            icon={<SendOutlined />}
            disabled={!v.trim()}
            onClick={go}
            aria-label={t('ui.steps.send')}
          />
        }
      />
      {busy && (
        <Button icon={<StopOutlined />} onClick={onStop}>
          {t('ui.steps.stop')}
        </Button>
      )}
      <Button type="text" icon={<MessageOutlined />} onClick={onChat}>
        {t('ui.steps.fullChat')}
      </Button>
    </div>
  );
}
