import { useState } from 'react';
import { Button, Flex, Input, InputNumber, Space, Tag, Typography } from 'antd';
import { DeleteOutlined, EditOutlined, PartitionOutlined, RedoOutlined, UndoOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { registerStrings } from '../../lib/i18n';

registerStrings({
  zh: {
    readable: {
      keys: {
        title: '标题',
        name: '名称',
        style: '风格',
        lyrics: '歌词',
        prompt: '提示词',
        negative_prompt: '不要出现',
        duration_seconds: '时长（秒）',
        seconds: '时长（秒）',
        variations: '候选数',
        num_images: '张数',
        count: '次数',
        aspect: '画幅',
        aspect_ratio: '画幅',
        ratio: '画幅',
        workflow_id: '画布',
        model: '模型',
        model_id: '模型',
        seed: '随机种子',
        output_format: '格式',
        task: '方式',
        image: '参考图',
        first_frame: '首帧',
        scenes: '镜头',
        narration: '旁白',
        engine: '引擎',
        code: '代码',
      },
      items: '{{n}} 项',
      more: '还有 {{n}} 项',
    },
    plan: {
      dialogTitle: '确认这次的费用',
      title: '这次要做的付费步骤',
      total: '合计约 ${{usd}}',
      limit: '批准后，下面这些步骤直接执行、不再逐个确认；预算上限 ${{limit}}（含估算余量）',
      free: '免费',
      approve: '全部批准',
      approveEdited: '按修改后的批准',
      chat: '在对话里改方案',
      canvas: '在画布里改',
      reject: '不做了',
      feedbackPh: '想怎么改？例如：歌短一点，只要 1 版；封面换成竖版',
      send: '发给 Agent',
      removed: '已去掉',
      colStep: '步骤',
      colCount: '做几份',
      colCost: '估算',
      units: { compose_song: '首', create_image: '张', create_video: '段', run_workflow: '次', default: '份' },
      countHint: '「做几份」是这一步生成的份数，比如歌曲做 2 首就有 2 版可以挑，费用按份数算',
      lyrics: '歌词',
      lyricsHint: '歌词会原样演唱，可以直接在这里改',
      lyricsReset: '恢复原歌词',
      rewritePh: '想让歌词怎么改？例如：更押韵；副歌重复两遍；短一点；换成第一人称',
      rewrite: '让 Agent 重写',
      rewriteAsk: '请重写《{{title}}》的歌词：{{note}}。曲风和歌名不变（除非我另说），写好后再给我确认',
      instrumental: '纯音乐（无人声）',
    },
  },
  en: {
    readable: {
      keys: {
        title: 'Title',
        name: 'Name',
        style: 'Style',
        lyrics: 'Lyrics',
        prompt: 'Prompt',
        negative_prompt: 'Avoid',
        duration_seconds: 'Length (s)',
        seconds: 'Length (s)',
        variations: 'Takes',
        num_images: 'Images',
        count: 'Count',
        aspect: 'Frame',
        aspect_ratio: 'Frame',
        ratio: 'Frame',
        workflow_id: 'Canvas',
        model: 'Model',
        model_id: 'Model',
        seed: 'Seed',
        output_format: 'Format',
        task: 'Mode',
        image: 'Reference',
        first_frame: 'First frame',
        scenes: 'Scenes',
        narration: 'Narration',
        engine: 'Engine',
        code: 'Code',
      },
      items: '{{n}} items',
      more: '{{n}} more',
    },
    plan: {
      dialogTitle: 'Confirm the cost of this plan',
      title: 'Paid steps in this plan',
      total: 'About ${{usd}} in total',
      limit: 'Once approved these steps run without asking again; budget up to ${{limit}} (estimate margin included)',
      free: 'free',
      approve: 'Approve all',
      approveEdited: 'Approve as edited',
      chat: 'Change it in chat',
      canvas: 'Edit on the canvas',
      reject: 'Not now',
      feedbackPh: 'What should change? e.g. a shorter song, just one take; a vertical cover',
      send: 'Send to the agent',
      removed: 'removed',
      colStep: 'Step',
      colCount: 'How many',
      colCost: 'Estimate',
      units: { compose_song: 'songs', create_image: 'images', create_video: 'clips', run_workflow: 'runs', default: 'x' },
      countHint: '"How many" is how many results this step makes, e.g. 2 songs gives you 2 takes to choose from; cost scales with it',
      lyrics: 'Lyrics',
      lyricsHint: 'These lyrics are sung as written; edit them right here',
      lyricsReset: 'Restore',
      rewritePh: 'How should the lyrics change? e.g. more rhymes; repeat the chorus twice; shorter; first person',
      rewrite: 'Ask for a rewrite',
      rewriteAsk: 'Please rewrite the lyrics of "{{title}}": {{note}}. Keep the style and title unless I say otherwise, then show me again',
      instrumental: 'Instrumental (no vocals)',
    },
  },
});

const parse = (v: unknown) => {
  if (typeof v !== 'string') return v;
  const s = v.trim();
  if (!/^[[{]/.test(s)) return v;
  try {
    return JSON.parse(s);
  } catch {
    return v;
  }
};
const HIDDEN = new Set(['abc_sampling', 'semantic_sampling', 'cfg_scale', 'cot', 'plan_only']);

/** Human-readable view of tool arguments / results: labelled fields, long text collapsible, lists as tags, never raw JSON */
export function Readable({ value, depth = 0 }: { value: unknown; depth?: number }) {
  const { t } = useTranslation();
  const v = parse(value);
  if (v == null || v === '') return null;
  if (typeof v !== 'object') {
    const s = String(v);
    return s.length > 160 || s.includes('\n') ? (
      <Typography.Paragraph ellipsis={{ rows: 4, expandable: 'collapsible' }} style={{ whiteSpace: 'pre-wrap', margin: 0, fontSize: 13 }}>
        {s}
      </Typography.Paragraph>
    ) : (
      <span style={{ fontSize: 13 }}>{s}</span>
    );
  }
  if (Array.isArray(v)) {
    if (v.every((x) => typeof x !== 'object' || x === null))
      return (
        <Flex wrap gap={4}>
          {v.slice(0, 30).map((x, i) => (
            <Tag key={i}>{String(x)}</Tag>
          ))}
        </Flex>
      );
    if (depth >= 2) return <Typography.Text type="secondary">{t('ui.readable.items', { n: v.length })}</Typography.Text>;
    return (
      <Flex vertical gap={6}>
        {v.slice(0, 12).map((x, i) => (
          <div key={i} className="readable-item">
            <Readable value={x} depth={depth + 1} />
          </div>
        ))}
        {v.length > 12 && <Typography.Text type="secondary">{t('ui.readable.more', { n: v.length - 12 })}</Typography.Text>}
      </Flex>
    );
  }
  const entries = Object.entries(v as Record<string, unknown>).filter(([k, x]) => !HIDDEN.has(k) && x != null && x !== '');
  if (depth >= 3) return <Typography.Text type="secondary">{t('ui.readable.items', { n: entries.length })}</Typography.Text>;
  return (
    <dl className="readable">
      {entries.map(([k, x]) => (
        <div key={k} className="readable-row">
          <dt>{t(`readable.keys.${k}`, { defaultValue: k.replace(/_/g, ' ') })}</dt>
          <dd>
            <Readable value={x} depth={depth + 1} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

export interface PlanItem {
  label: string;
  tool: string;
  count: number;
  usd: number;
  /** compose_song: the song as the agent wrote it, shown (and editable) before anything is generated */
  song?: { title: string; style: string; lyrics: string };
}
export interface PlanAnswer {
  optionId: 'allow' | 'reject';
  edits?: { index: number; count: number }[];
  feedback?: string;
  canvas?: boolean;
  lyrics?: { index: number; lyrics: string }[];
}

/** A song in the plan: title, style tags and the full lyrics, editable */
function SongDraft({
  song,
  value,
  onChange,
  onRewrite,
}: {
  song: NonNullable<PlanItem['song']>;
  value: string;
  onChange(v: string): void;
  /** Send the agent back to write the lyrics again, with what to change */
  onRewrite?(note: string): void;
}) {
  const { t } = useTranslation();
  const [note, setNote] = useState('');
  const tags = song.style
    .split(/[,，]/)
    .map((x) => x.trim())
    .filter(Boolean);
  const instrumental = /^\s*\[instrumental\]\s*$/i.test(song.lyrics);
  return (
    <div className="plan-song">
      {song.title && <Typography.Text strong>《{song.title}》</Typography.Text>}
      {tags.length > 0 && (
        <Flex wrap gap={4}>
          {tags.slice(0, 14).map((x) => (
            <Tag key={x}>{x}</Tag>
          ))}
        </Flex>
      )}
      {instrumental ? (
        <Typography.Text type="secondary">{t('ui.plan.instrumental')}</Typography.Text>
      ) : (
        <>
          <Flex justify="space-between" align="baseline">
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {t('ui.plan.lyrics')} · {t('ui.plan.lyricsHint')}
            </Typography.Text>
            {value !== song.lyrics && (
              <Button size="small" type="link" icon={<UndoOutlined />} onClick={() => onChange(song.lyrics)}>
                {t('ui.plan.lyricsReset')}
              </Button>
            )}
          </Flex>
          <Input.TextArea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            autoSize={{ minRows: 6, maxRows: 18 }}
            className="plan-lyrics"
          />
          {onRewrite && (
            <Space.Compact className="plan-rewrite">
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t('ui.plan.rewritePh')}
                onPressEnter={() => note.trim() && onRewrite(note.trim())}
              />
              <Button icon={<RedoOutlined />} disabled={!note.trim()} onClick={() => onRewrite(note.trim())}>
                {t('ui.plan.rewrite')}
              </Button>
            </Space.Compact>
          )}
        </>
      )}
    </div>
  );
}

/** One dialog for the whole plan: every paid step with its estimate; recount / remove, change it in chat or on the canvas */
export function PlanReview({
  plan,
  canCanvas,
  onAnswer,
}: {
  plan: { items: PlanItem[]; totalUsd: number; limitUsd: number; note?: string };
  canCanvas: boolean;
  onAnswer(a: PlanAnswer): void;
}) {
  const { t } = useTranslation();
  // nosemgrep: react-props-in-state -- editable draft of the plan; ChatPanel keys PlanReview by requestId so a new plan remounts it, and the original stays in props for the edited check
  const [counts, setCounts] = useState(plan.items.map((x) => x.count));
  const [feedback, setFeedback] = useState<string | null>(null);
  // nosemgrep: react-props-in-state -- editable lyrics draft, same keyed reset as counts above
  const [lyrics, setLyrics] = useState(plan.items.map((x) => x.song?.lyrics ?? ''));
  const lyricsEdited = plan.items.some((x, i) => x.song && lyrics[i].trim() && lyrics[i] !== x.song.lyrics);
  const unit = plan.items.map((x) => (x.count ? x.usd / x.count : 0));
  const total = counts.reduce((a, c, i) => a + c * unit[i], 0);
  const edited = counts.some((c, i) => c !== plan.items[i].count);
  const limit = edited ? Math.max(total * 1.2, total + 0.2) : plan.limitUsd;
  return (
    <Flex vertical gap={12}>
      {plan.note && <Typography.Text>{plan.note}</Typography.Text>}
      <Typography.Text strong>{t('ui.plan.title')}</Typography.Text>
      <div className="plan-items">
        <div className="plan-item plan-head">
          <span>{t('ui.plan.colStep')}</span>
          <span>{t('ui.plan.colCount')}</span>
          <span className="plan-usd">{t('ui.plan.colCost')}</span>
          <span />
        </div>
        {plan.items.map((it, i) => (
          <div key={i} className={`plan-item${counts[i] === 0 ? ' is-off' : ''}`}>
            <span className="plan-label">{it.label}</span>
            {counts[i] > 0 ? (
              <InputNumber
                size="small"
                min={1}
                max={50}
                value={counts[i]}
                onChange={(v) => setCounts((c) => c.map((x, j) => (j === i ? Number(v) || 1 : x)))}
                suffix={t(`plan.units.${it.tool}`, { defaultValue: t('plan.units.default') })}
                style={{ width: 96 }}
              />
            ) : (
              <Typography.Text type="secondary">{t('ui.plan.removed')}</Typography.Text>
            )}
            <span className="mono plan-usd">{unit[i] * counts[i] > 0 ? `$${(unit[i] * counts[i]).toFixed(2)}` : t('ui.plan.free')}</span>
            <Button
              size="small"
              type="text"
              icon={counts[i] === 0 ? <UndoOutlined /> : <DeleteOutlined />}
              onClick={() => setCounts((c) => c.map((x, j) => (j === i ? (x === 0 ? plan.items[i].count || 1 : 0) : x)))}
            />
            {it.song && counts[i] > 0 && (
              <SongDraft
                song={it.song}
                value={lyrics[i]}
                onChange={(v) => setLyrics((l) => l.map((x, j) => (j === i ? v : x)))}
                onRewrite={(note) =>
                  onAnswer({ optionId: 'reject', feedback: t('ui.plan.rewriteAsk', { title: it.song!.title || it.label, note }) })
                }
              />
            )}
          </div>
        ))}
      </div>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {t('ui.plan.countHint')}
      </Typography.Text>
      <div className="perm-cost">
        <b className="mono">{t('ui.plan.total', { usd: total.toFixed(2) })}</b>
        <span>{t('ui.plan.limit', { limit: limit.toFixed(2) })}</span>
      </div>
      {feedback !== null && (
        <Flex vertical gap={8}>
          <Input.TextArea
            autoFocus
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder={t('ui.plan.feedbackPh')}
            autoSize={{ minRows: 2, maxRows: 6 }}
          />
          <Flex justify="end" gap={8}>
            <Button onClick={() => setFeedback(null)}>{t('ui.common.cancel')}</Button>
            <Button type="primary" disabled={!feedback.trim()} onClick={() => onAnswer({ optionId: 'reject', feedback: feedback.trim() })}>
              {t('ui.plan.send')}
            </Button>
          </Flex>
        </Flex>
      )}
      {feedback === null && (
        <Flex wrap gap={8} justify="end">
          <Button onClick={() => onAnswer({ optionId: 'reject' })}>{t('ui.plan.reject')}</Button>
          {canCanvas && (
            <Button icon={<PartitionOutlined />} onClick={() => onAnswer({ optionId: 'reject', canvas: true })}>
              {t('ui.plan.canvas')}
            </Button>
          )}
          <Button icon={<EditOutlined />} onClick={() => setFeedback('')}>
            {t('ui.plan.chat')}
          </Button>
          <Button
            type="primary"
            disabled={counts.every((c) => c === 0)}
            onClick={() =>
              onAnswer({
                optionId: 'allow',
                edits: edited ? counts.map((count, index) => ({ index, count })) : undefined,
                lyrics: lyricsEdited
                  ? plan.items.flatMap((x, index) => (x.song && lyrics[index] !== x.song.lyrics ? [{ index, lyrics: lyrics[index] }] : []))
                  : undefined,
              })
            }
          >
            {edited || lyricsEdited ? t('ui.plan.approveEdited') : t('ui.plan.approve')}
          </Button>
        </Flex>
      )}
    </Flex>
  );
}
