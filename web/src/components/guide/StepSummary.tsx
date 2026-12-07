import { useState } from 'react';
import { CheckCircleFilled, CloseCircleFilled, DownOutlined, LoadingOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { stageOf, subjectOf, toolName, type StageKey, type ToolCall } from './agentSteps';
import './strings';
import './guide.css';

/** A tool call in plain words: "查资料 · 透镜（wikipedia.org）", never a path or raw arguments */
export function useToolLabel() {
  const { t } = useTranslation();
  return (tc: ToolCall) => {
    const n = toolName(tc.title);
    const name = t(`steps.tools.${n}`, { defaultValue: '' }) || t(`steps.stages.${stageOf(tc)}`);
    const sub = subjectOf(tc);
    return sub ? `${name} · ${sub}` : name;
  };
}

const ICON = (s?: string) =>
  s === 'failed' ? (
    <CloseCircleFilled className="kf-ss-bad" />
  ) : s === 'pending' || s === 'in_progress' ? (
    <LoadingOutlined className="kf-ss-live" />
  ) : (
    <CheckCircleFilled className="kf-ss-ok" />
  );

/** One compact line per reply instead of every tool call: the stages it touched and how many steps are done; expandable */
export function StepSummary({ tools }: { tools: ToolCall[] }) {
  const { t } = useTranslation();
  const label = useToolLabel();
  const [open, setOpen] = useState(false);
  const live = tools.find((x) => x.status === 'pending' || x.status === 'in_progress');
  const done = tools.filter((x) => x.status === 'completed').length;
  const stages = [...new Set(tools.map(stageOf))] as StageKey[];
  return (
    <div className="kf-ss">
      <button type="button" className="kf-ss-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {live ? <LoadingOutlined className="kf-ss-live" /> : <CheckCircleFilled className="kf-ss-ok" />}
        <span className="kf-ss-title">
          {live ? t('ui.steps.working', { what: label(live) }) : stages.map((k) => t(`steps.stages.${k}`)).join(' → ')}
        </span>
        <span className="kf-ss-count">{t('ui.steps.doneOf', { done, total: tools.length })}</span>
        <DownOutlined className="kf-ss-chev" />
      </button>
      {open && (
        <ol className="kf-ss-list">
          {tools.map((x) => (
            <li key={x.id}>
              {ICON(x.status)}
              <span>{label(x)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
