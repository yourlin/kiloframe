import { useState } from 'react';
import { App as AntApp, Button, Drawer, Empty, Input, Segmented, Tag, Tooltip } from 'antd';
import { DislikeFilled, DislikeOutlined, LikeFilled, LikeOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { FEEDBACK_REASONS, type ModuleKind } from '@kiloframe/shared';
import { api } from '../../lib/api';
import { useProject } from '../../lib/project';
import { pick, registerStrings } from '../../lib/i18n';
import { MODULE_COLOR } from '../../theme';

registerStrings({
  zh: {
    fb: {
      ask: '这个作品怎么样？',
      up: '好评',
      down: '差评',
      reasons: '哪里不满意？（可多选）',
      comment: '具体说说（可选）：哪里不好、期望是什么样',
      submit: '提交差评',
      saved: '感谢反馈，已用于改进后续的生成',
      thanks: '已好评',
      edit: '修改',
      clear: '取消评价',
      analysis: '反馈分析',
      analysisTitle: '反馈分析 · 改进生成 skill',
      upDown: '好评 {{up}} · 差评 {{down}}',
      reasonDist: '差评原因',
      improvable: '已用于改进提示词',
      statOnly: '仅统计（与提示词无关）',
      lessons: '当前注入 skill 的改进要求',
      lessonsHint: '最近 90 天差评里出现最多的、可由提示词改进的问题；生成提示词时（AI 扩写 / AI 导演 / AI 写词 / AI 曲风）会自动遵守。',
      noLessons: '暂无：还没有可用于改进提示词的差评',
      recent: '最近的差评',
      noFeedback: '还没有反馈',
      skill: { image: 'AI 扩写（生图）', video: 'AI 导演（视频）', lyrics: 'AI 写词', style: 'AI 曲风' },
    },
  },
  en: {
    fb: {
      ask: 'How is this piece?',
      up: 'Good',
      down: 'Bad',
      reasons: 'What went wrong? (multiple)',
      comment: 'Tell us more (optional): what is wrong, what you expected',
      submit: 'Submit',
      saved: 'Thanks — this will improve future generations',
      thanks: 'Rated good',
      edit: 'Edit',
      clear: 'Clear rating',
      analysis: 'Feedback',
      analysisTitle: 'Feedback analysis · skill improvement',
      upDown: '{{up}} good · {{down}} bad',
      reasonDist: 'Reasons for bad ratings',
      improvable: 'Used to improve prompts',
      statOnly: 'Stats only (not prompt-related)',
      lessons: 'Lessons currently injected into skills',
      lessonsHint: 'The most frequent prompt-fixable issues from the last 90 days; prompt-writing skills follow them automatically.',
      noLessons: 'None yet',
      recent: 'Recent bad ratings',
      noFeedback: 'No feedback yet',
      skill: { image: 'AI expand (image)', video: 'AI director (video)', lyrics: 'AI lyrics', style: 'AI style' },
    },
  },
});

interface Fb {
  rating: 'up' | 'down';
  reasons: string[];
  comment: string;
}

/** Feedback bar in work details: thumbs-up submits at once; thumbs-down expands reasons and a comment */
export function FeedbackBar({ taskId, module }: { taskId: string; module: ModuleKind }) {
  const { t } = useTranslation();
  const { message } = AntApp.useApp();
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ['feedback', taskId],
    queryFn: () => api<{ feedback: Fb | null }>(`/api/tasks/${taskId}/feedback`).then((r) => r.feedback),
  });
  // Show the server feedback when not editing; use a local draft while editing (reset when the parent switches works via key={taskId})
  const [local, setLocal] = useState<Fb | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const draft = local === undefined ? (data ?? null) : local;
  const setDraft = (v: Fb | null) => setLocal(v);
  const reasons = FEEDBACK_REASONS[module];
  const save = async (body: Partial<Fb> | { rating: null }) => {
    setBusy(true);
    try {
      await api(`/api/tasks/${taskId}/feedback`, { method: 'PUT', body });
      await qc.invalidateQueries({ queryKey: ['feedback'] });
      if ((body as Fb).rating) message.success((body as Fb).rating === 'down' ? t('ui.fb.saved') : t('ui.fb.thanks'));
      setEditing(false);
      setLocal(undefined);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const rating = draft?.rating;
  const showForm = rating === 'down' && (editing || !data || data.rating !== 'down');
  return (
    <div className={`fb${rating ? ` is-${rating}` : ''}`} style={{ ['--mc' as string]: MODULE_COLOR[module] }}>
      <div className="fb-row">
        <span className="fb-ask">{t('ui.fb.ask')}</span>
        <Button
          size="small"
          type={rating === 'up' ? 'primary' : 'default'}
          icon={rating === 'up' ? <LikeFilled /> : <LikeOutlined />}
          loading={busy && rating === 'up'}
          onClick={() => {
            setDraft({ rating: 'up', reasons: [], comment: '' });
            save({ rating: 'up' });
          }}
        >
          {t('ui.fb.up')}
        </Button>
        <Button
          size="small"
          danger={rating === 'down'}
          type={rating === 'down' ? 'primary' : 'default'}
          icon={rating === 'down' ? <DislikeFilled /> : <DislikeOutlined />}
          onClick={() => {
            setDraft({ rating: 'down', reasons: data?.rating === 'down' ? data.reasons : [], comment: data?.comment ?? '' });
            setEditing(true);
          }}
        >
          {t('ui.fb.down')}
        </Button>
        {data && !showForm && (
          <>
            {data.rating === 'down' && (
              <Button size="small" type="link" onClick={() => setEditing(true)}>
                {t('ui.fb.edit')}
              </Button>
            )}
            <Button size="small" type="link" onClick={() => save({ rating: null })}>
              {t('ui.fb.clear')}
            </Button>
          </>
        )}
      </div>
      {data?.rating === 'down' && !showForm && (
        <div className="fb-saved">
          {data.reasons.map((id) => {
            const r = reasons.find((x) => x.id === id);
            return r ? (
              <Tag key={id} color="red" variant="filled">
                {pick(r.label)}
              </Tag>
            ) : null;
          })}
          {data.comment && <span className="fb-comment">“{data.comment}”</span>}
        </div>
      )}
      {showForm && draft && (
        <div className="fb-form">
          <span className="eyebrow">{t('ui.fb.reasons')}</span>
          <div className="fb-chips">
            {reasons.map((r) => (
              <Tag.CheckableTag
                key={r.id}
                checked={draft.reasons.includes(r.id)}
                onChange={(on) => setDraft({ ...draft, reasons: on ? [...draft.reasons, r.id] : draft.reasons.filter((x) => x !== r.id) })}
              >
                {pick(r.label)}
              </Tag.CheckableTag>
            ))}
          </div>
          <Input.TextArea
            value={draft.comment}
            onChange={(e) => setDraft({ ...draft, comment: e.target.value })}
            placeholder={t('ui.fb.comment')}
            autoSize={{ minRows: 2, maxRows: 6 }}
            maxLength={2000}
          />
          <div className="fb-actions">
            <Button
              size="small"
              onClick={() => {
                setLocal(undefined);
                setEditing(false);
              }}
            >
              {t('ui.common.cancel')}
            </Button>
            <Button size="small" type="primary" danger loading={busy} onClick={() => save(draft)}>
              {t('ui.fb.submit')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

interface Summary {
  up: number;
  down: number;
  reasons: { id: string; label: { zh: string; en: string }; count: number; improvable: boolean }[];
  recent: { taskId: string; title: string | null; reasons: string[]; comment: string; updatedAt: number }[];
  lessons: Record<string, { reason: string; reasonEn?: string; count: number; guide: string; guideZh?: string }[]>;
}

/** Feedback analysis drawer: per-module negative reason breakdown, improvement notes being injected into skills, recent negative comments */
export function FeedbackAnalysis({ open, onClose, onOpenWork }: { open: boolean; onClose(): void; onOpenWork(taskId: string): void }) {
  const { t } = useTranslation();
  const [module, setModule] = useState<ModuleKind>('video');
  const { data } = useQuery({
    queryKey: ['feedback', 'summary', module],
    enabled: open,
    queryFn: () => api<Summary>(`/api/feedback/summary?module=${module}`),
  });
  const max = Math.max(1, ...(data?.reasons ?? []).map((r) => r.count));
  const labelOf = (id: string) => pick(FEEDBACK_REASONS[module].find((r) => r.id === id)?.label ?? { zh: id, en: id });
  return (
    <Drawer open={open} onClose={onClose} width={680} title={<span className="display">{t('ui.fb.analysisTitle')}</span>}>
      <div className="fba" style={{ ['--mc' as string]: MODULE_COLOR[module] }}>
        <div className="fba-head">
          <Segmented
            value={module}
            onChange={(v) => setModule(v as ModuleKind)}
            options={(['video', 'image', 'music'] as ModuleKind[]).map((m) => ({ value: m, label: t(`nav.${m}`) }))}
          />
          {data && <span className="mono fba-count">{t('ui.fb.upDown', { up: data.up, down: data.down })}</span>}
        </div>
        {!data || data.up + data.down === 0 ? (
          <Empty description={t('ui.fb.noFeedback')} style={{ marginTop: 40 }} />
        ) : (
          <>
            <section>
              <div className="eyebrow fba-title">{t('ui.fb.reasonDist')}</div>
              {data.reasons.map((r) => (
                <div key={r.id} className={`fba-bar${r.count ? '' : ' is-zero'}`}>
                  <span className="fba-label">{pick(r.label)}</span>
                  <span className="fba-track">
                    <i style={{ width: `${(r.count / max) * 100}%` }} className={r.improvable ? 'is-improvable' : ''} />
                  </span>
                  <span className="mono fba-n">{r.count}</span>
                  <Tooltip title={r.improvable ? t('ui.fb.improvable') : t('ui.fb.statOnly')}>
                    <span className={`fba-dot${r.improvable ? ' is-on' : ''}`} />
                  </Tooltip>
                </div>
              ))}
            </section>
            <section>
              <div className="eyebrow fba-title">{t('ui.fb.lessons')}</div>
              <div className="fba-hint">{t('ui.fb.lessonsHint')}</div>
              {Object.entries(data.lessons).map(([skill, ls]) => (
                <div key={skill} className="fba-skill">
                  <b>{t(`fb.skill.${skill}`)}</b>
                  {ls.length ? (
                    <ol>
                      {ls.map((l) => (
                        <li key={l.reason}>
                          {pick({ zh: l.guideZh ?? l.guide, en: l.guide })}
                          <span className="mono fba-n">
                            {' '}
                            · {pick({ zh: l.reason, en: l.reasonEn ?? l.reason })} ×{l.count}
                          </span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <div className="fba-hint">{t('ui.fb.noLessons')}</div>
                  )}
                </div>
              ))}
            </section>
            <section>
              <div className="eyebrow fba-title">{t('ui.fb.recent')}</div>
              {data.recent.map((r) => (
                <button key={r.taskId} type="button" className="fba-item" onClick={() => onOpenWork(r.taskId)}>
                  <div className="fba-item-head">
                    <b>{r.title ?? r.taskId}</b>
                    <span className="mono fba-n">{dayjs(r.updatedAt).format('MM-DD HH:mm')}</span>
                  </div>
                  <div>
                    {r.reasons.map((id) => (
                      <Tag key={id} variant="filled" color="red">
                        {labelOf(id)}
                      </Tag>
                    ))}
                  </div>
                  {r.comment && <div className="fba-comment">“{r.comment}”</div>}
                </button>
              ))}
            </section>
          </>
        )}
      </div>
    </Drawer>
  );
}

/** Current user's feedback in this project (for gallery card badges / negative filter) */
export function useProjectFeedback() {
  const { projectId } = useProject();
  return useQuery({
    queryKey: ['feedback', 'project', projectId],
    enabled: !!projectId,
    queryFn: () =>
      api<{ feedback: { taskId: string; rating: 'up' | 'down' }[] }>(`/api/projects/${projectId}/feedback`).then(
        (r) => new Map(r.feedback.map((f) => [f.taskId, f.rating])),
      ),
  });
}
