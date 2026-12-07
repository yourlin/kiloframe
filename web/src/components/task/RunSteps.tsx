import { CheckOutlined, CloseOutlined, LoadingOutlined, MinusOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { NODE_TYPE_MAP, topoSort } from '@kiloframe/shared';
import type { Task } from '../../lib/api';
import { pick, registerStrings } from '../../lib/i18n';
import { fmtDuration } from '../manage/util';
import { useTimeline } from './RunDetails';
import { useNow } from './taskUtil';

registerStrings({
  zh: {
    runSteps: {
      plan: '规划与写稿',
      planSub: 'Agent 定画风、写剧本和分镜',
      scenes: '渲染画面',
      voice: '配音',
      music: '配乐',
      compose: '合成成片',
      scenesN: '{{n}} 镜',
      voiceN: '{{n}} 段',
      reusedN: '{{n}} 个沿用上一版',
      film: '成片 {{s}} 秒',
      reused: '沿用',
    },
  },
  en: {
    runSteps: {
      plan: 'Plan and write',
      planSub: 'The agent picks the look, writes the script and the storyboard',
      scenes: 'Render the picture',
      voice: 'Voice-over',
      music: 'Music',
      compose: 'Put the film together',
      scenesN: '{{n}} scenes',
      voiceN: '{{n}} lines',
      reusedN: '{{n}} kept from the last version',
      film: 'film {{s}} s',
      reused: 'kept',
    },
  },
});

type Status = 'succeeded' | 'failed' | 'running' | 'pending';
interface Group {
  key: string;
  title: string;
  sub: string;
  status: Status;
  time: string;
  error?: string;
}

const ICON: Record<Status, React.ReactNode> = {
  succeeded: <CheckOutlined />,
  failed: <CloseOutlined />,
  running: <LoadingOutlined />,
  pending: <MinusOutlined />,
};

/** Which line of the compact list a node belongs to: the big stages of a film get one line each, anything else one per node type */
const groupOf = (type: string) =>
  type === 'motion.scene'
    ? 'scenes'
    : /^audio\.(tts|polly)$/.test(type)
      ? 'voice'
      : type.startsWith('music.')
        ? 'music'
        : type === 'edit.compose'
          ? 'compose'
          : type.startsWith('input.') || type.startsWith('output.')
            ? null
            : `type:${type}`;

/** A run as a few lines (plan, render, voice, music, compose…): a check, what it did, how long it took */
export function RunSteps({ task }: { task: Task }) {
  const { t } = useTranslation();
  const { data: tl } = useTimeline(task);
  const now = useNow(task.status === 'running');
  const order = topoSort(task.graph) ?? task.graph.nodes.map((n) => n.id);
  const byKey = new Map<string, string[]>();
  for (const nid of order) {
    const node = task.graph.nodes.find((n) => n.id === nid);
    const key = node && groupOf(node.type);
    if (key) byKey.set(key, [...(byKey.get(key) ?? []), nid]);
  }
  const groups: Group[] = [];
  if (tl?.agentMs && tl.agentMs > 1000)
    groups.push({
      key: 'plan',
      title: t('ui.runsteps.plan'),
      sub: t('ui.runsteps.planSub'),
      status: 'succeeded',
      time: fmtDuration(tl.agentMs),
    });
  for (const [key, ids] of byKey) {
    const sts = ids.map((id) => task.nodeStates[id] ?? { status: 'pending' as const });
    const status: Status = sts.some((s) => s.status === 'failed')
      ? 'failed'
      : sts.some((s) => s.status === 'running')
        ? 'running'
        : sts.every((s) => s.status === 'succeeded' || s.status === 'skipped')
          ? 'succeeded'
          : 'pending';
    const reused = ids.filter((id) => tl?.origins[id]).length;
    // Steps run side by side: the time of a line is from its first start to its last finish (kept ones do not count)
    const own = ids.map((id, i) => [id, sts[i]] as const).filter(([id, s]) => !tl?.origins[id] && s.startedAt);
    const start = Math.min(...own.map(([, s]) => s.startedAt!));
    const end = Math.max(...own.map(([, s]) => s.finishedAt ?? now));
    const span = own.length ? end - start : 0;
    const film = key === 'compose' ? (sts[0]?.outputs?.video as { seconds?: number } | undefined)?.seconds : undefined;
    const sub = [
      key === 'scenes' ? t('ui.runsteps.scenesN', { n: ids.length }) : key === 'voice' ? t('ui.runsteps.voiceN', { n: ids.length }) : '',
      film ? t('ui.runsteps.film', { s: film.toFixed(1) }) : '',
      reused ? t('ui.runsteps.reusedN', { n: reused }) : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const type = task.graph.nodes.find((n) => n.id === ids[0])?.type ?? '';
    groups.push({
      key,
      title: key.startsWith('type:') ? pick(NODE_TYPE_MAP[type]?.title ?? { zh: type, en: type }) : t(`runSteps.${key}`),
      sub,
      status,
      time: span >= 1000 ? fmtDuration(span) : reused === ids.length && reused ? t('ui.runsteps.reused') : '',
      error: sts.find((s) => s.error)?.error,
    });
  }
  if (!groups.length) return null;
  return (
    <ol className="kf-rsteps">
      {groups.map((g) => (
        <li key={g.key} className={`is-${g.status}`}>
          <span className="kf-rsteps-dot">{ICON[g.status]}</span>
          <div className="kf-rsteps-body">
            <div className="kf-rsteps-head">
              <strong>{g.title}</strong>
              {g.sub && <span className="kf-rsteps-sub">{g.sub}</span>}
              {g.time && <span className="kf-rsteps-time">{g.time}</span>}
            </div>
            {g.error && <div className="kf-rsteps-err">{g.error}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}
