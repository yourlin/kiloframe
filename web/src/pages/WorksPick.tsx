import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { App as AntApp, Breadcrumb, Button, Empty, Image, Modal, Popconfirm, Skeleton, Space } from 'antd';
import { CheckOutlined, ExpandOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api, fileUrl, thumbUrl, type Asset, type Task } from '../lib/api';
import { useAssets, useTasks } from '../lib/hooks';
import { useProject } from '../lib/project';
import { registerStrings } from '../lib/i18n';
import { taskInput } from '../lib/taskInput';
import { PageHead } from '../components/PageHead';
import { HoverVideo } from '../components/HoverVideo';
import { AudioWave } from '../components/MediaPreview';
import { MODULE_COLOR } from '../theme';
import '../components/works/strings';

registerStrings({
  zh: {
    pick: {
      eyebrow: 'Pick · 抽卡挑选',
      sub: '{{n}} 个候选。点选要保留的作品，其余会被删除（本地文件、封面和 S3 上的原始输出），以节约空间。',
      selected: '已选 {{k}} / {{n}}',
      all: '全选',
      none: '全不选',
      invert: '反选',
      keep: '保留 {{k}} 个，删除其余 {{m}} 个',
      keepHint: '约释放 {{size}}',
      confirm: '确定删除未选中的 {{m}} 个候选？删除后无法恢复。',
      needOne: '至少选择 1 个要保留的作品',
      done: '已保留 {{k}} 个，删除 {{m}} 个，释放 {{size}}',
      running: '还有 {{n}} 个候选在生成中，完成后会出现在这里',
      empty: '这一批没有可挑选的作品',
      preview: '放大查看',
      seed: '种子',
    },
  },
  en: {
    pick: {
      eyebrow: 'Pick',
      sub: '{{n}} candidates. Select the ones to keep; the rest are deleted (local files, covers and the raw S3 outputs) to save space.',
      selected: '{{k}} / {{n}} selected',
      all: 'All',
      none: 'None',
      invert: 'Invert',
      keep: 'Keep {{k}}, delete the other {{m}}',
      keepHint: 'Frees about {{size}}',
      confirm: 'Delete the {{m}} unselected candidates? This cannot be undone.',
      needOne: 'Select at least one to keep',
      done: 'Kept {{k}}, deleted {{m}}, freed {{size}}',
      running: '{{n}} candidates are still generating and will appear here',
      empty: 'Nothing to pick in this batch',
      preview: 'Preview',
      seed: 'Seed',
    },
  },
});

const fmtSize = (b: number) =>
  b > 1e9 ? `${(b / 1e9).toFixed(2)} GB` : b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1e3)} KB`;

/** Candidate pick page: candidates from one batch or one task (auto re-rolls / multiple images); keep the chosen ones, delete the rest */
export default function WorksPick() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { message } = AntApp.useApp();
  const { projectId } = useProject();
  const [params] = useSearchParams();
  const batchId = params.get('batch');
  const taskId = params.get('task');
  const { data: tasks, isLoading } = useTasks({ limit: 300 });
  const { data: assets } = useAssets();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [preview, setPreview] = useState<Asset | null>(null);
  const [busy, setBusy] = useState(false);

  const group = useMemo(
    () => (tasks ?? []).filter((x) => (batchId ? x.batchId === batchId : x.id === taskId)).sort((a, b) => a.createdAt - b.createdAt),
    [tasks, batchId, taskId],
  );
  const taskById = new Map(group.map((x) => [x.id, x]));
  const candidates = (assets ?? [])
    .filter((a) => a.taskId && taskById.has(a.taskId) && ['audio', 'image', 'video'].includes(a.kind))
    .sort((a, b) => a.createdAt - b.createdAt);
  const running = group.filter((x) => x.status === 'running' || x.status === 'queued').length;
  const discard = candidates.filter((a) => !selected.has(a.id));
  const freed = discard.reduce((n, a) => n + a.size, 0);
  const title = (group[0]?.title ?? '').replace(/ · (第 \d+\/\d+ 抽|take \d+\/\d+)$/, '');
  const mod = (group[0]?.module ?? 'image') as 'image' | 'video' | 'music';

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  async function apply() {
    if (!selected.size) return message.warning(t('ui.pick.needOne'));
    setBusy(true);
    try {
      const r = await api<{ deleted: number; kept: number; freedBytes: number }>(`/api/projects/${projectId}/curate`, {
        body: { keep: [...selected], discard: discard.map((a) => a.id) },
      });
      message.success(t('ui.pick.done', { k: r.kept, m: r.deleted, size: fmtSize(r.freedBytes) }));
      await qc.invalidateQueries({ queryKey: ['assets'] });
      await qc.invalidateQueries({ queryKey: ['tasks'] });
      nav(`/works?module=${mod}`);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pick curation-page" style={{ ['--mc' as string]: MODULE_COLOR[mod] }}>
      <Breadcrumb
        style={{ marginTop: 20 }}
        items={[{ title: <Link to={`/works?module=${mod}`}>{t('ui.works.title')}</Link> }, { title: title || '—' }]}
      />
      <PageHead
        section={t('ui.refine.selection')}
        title={title || '—'}
        sub={t('ui.refine.keepGuide')}
        extra={
          <Space wrap>
            <span className="mono pick-count">{t('ui.pick.selected', { k: selected.size, n: candidates.length })}</span>
            <Button size="small" onClick={() => setSelected(new Set(candidates.map((a) => a.id)))}>
              {t('ui.pick.all')}
            </Button>
            <Button size="small" onClick={() => setSelected(new Set())}>
              {t('ui.pick.none')}
            </Button>
            <Button size="small" onClick={() => setSelected(new Set(candidates.filter((a) => !selected.has(a.id)).map((a) => a.id)))}>
              {t('ui.pick.invert')}
            </Button>
          </Space>
        }
      />
      <div className="curation-instructions">
        <span>{t('ui.refine.results', { n: candidates.length })}</span>
        <span>{t('ui.refine.selectedCount', { n: selected.size })}</span>
      </div>
      {running > 0 && <div className="pick-running">{t('ui.pick.running', { n: running })}</div>}
      {isLoading ? (
        <Skeleton active />
      ) : candidates.length === 0 ? (
        <Empty description={t('ui.pick.empty')} />
      ) : (
        <div className="pick-grid">
          {candidates.map((a, i) => {
            const on = selected.has(a.id);
            const seed = a.taskId ? taskInput(taskById.get(a.taskId) as Task)?.values.seed : undefined;
            return (
              <div
                key={a.id}
                className={`pick-card${on ? ' is-on' : ''}`}
                role="checkbox"
                aria-checked={on}
                tabIndex={0}
                onClick={() => toggle(a.id)}
                onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && (e.preventDefault(), toggle(a.id))}
              >
                <div className="pick-art">
                  {a.kind === 'image' && <img src={thumbUrl(a)} alt={a.name} loading="lazy" />}
                  {a.kind === 'video' && <HoverVideo asset={a} />}
                  {a.kind === 'audio' && (
                    <div className="lib-audio" style={{ ['--kc' as string]: MODULE_COLOR.music }} onClick={(e) => e.stopPropagation()}>
                      <img className="audio-cover-art" src="/brand/music-cover.png" alt="" />
                      <AudioWave src={fileUrl(a)} height={44} color="#fbf8f1" />
                    </div>
                  )}
                  <span className="pick-check">{on ? <CheckOutlined /> : null}</span>
                  <span className="pick-no mono">#{i + 1}</span>
                  {a.kind !== 'audio' && (
                    <button
                      type="button"
                      className="pick-zoom"
                      aria-label={t('ui.pick.preview')}
                      onClick={(e) => {
                        e.stopPropagation();
                        setPreview(a);
                      }}
                    >
                      <ExpandOutlined />
                    </button>
                  )}
                </div>
                <div className="pick-meta mono">
                  {seed !== undefined && `${t('ui.pick.seed')} ${seed} · `}
                  {fmtSize(a.size)}
                  {a.meta?.width ? ` · ${a.meta.width}×${a.meta.height}` : ''}
                  {a.meta?.seconds ? ` · ${Math.round(a.meta.seconds)}s` : ''}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {candidates.length > 0 && (
        <div className="pick-bar">
          <span className="pick-bar-hint">{selected.size ? t('ui.pick.keepHint', { size: fmtSize(freed) }) : t('ui.pick.needOne')}</span>
          <Popconfirm
            title={t('ui.pick.confirm', { m: discard.length })}
            okButtonProps={{ danger: true }}
            onConfirm={apply}
            disabled={!selected.size}
          >
            <Button type="primary" size="large" danger={discard.length > 0} loading={busy} disabled={!selected.size}>
              {t('ui.pick.keep', { k: selected.size, m: discard.length })}
            </Button>
          </Popconfirm>
        </div>
      )}

      <Modal open={!!preview} onCancel={() => setPreview(null)} footer={null} width={960} destroyOnHidden>
        {preview?.kind === 'image' && <Image src={fileUrl(preview)} alt={preview.name} preview={false} width="100%" />}
        {preview?.kind === 'video' && <video src={fileUrl(preview)} controls autoPlay playsInline style={{ width: '100%' }} />}
      </Modal>
    </div>
  );
}
