import { useState } from 'react';
import { useNavigate } from 'react-router';
import { App as AntApp, Button, Segmented, Space, Tag } from 'antd';
import { ApartmentOutlined, CopyOutlined, DeleteOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { api, type Template, type TemplateCategory, type Workflow } from '../../lib/api';
import { defaultWorkflowCover } from '@kiloframe/shared';
import { WorkflowCoverPicker, CoverButton, type CoverTarget } from '../WorkflowCoverPicker';
import { useTemplates } from '../../lib/hooks';
import { useProject } from '../../lib/project';
import { pick, registerStrings } from '../../lib/i18n';
import '../../styles/outside.css';

registerStrings({
  zh: {
    featured: {
      title: '创作精选',
      sub: '现成的模板画布，一键复制到当前项目，改几句文案就能开拍',
      cat: {
        all: '全部',
        mine: '我的模板',
        mv: 'MV',
        drama: '短剧',
        ad: '电商广告',
        talk: '口播 / 配音',
        video: '视频',
        image: '图片',
        audio: '音频',
      },
      copy: '复制到当前项目',
      copyStory: '复制并看故事板',
      copied: '已复制「{{name}}」到当前项目',
      nodes: '{{n}} 个节点',
      shots: '{{n}} 个镜头',
      noProject: '请先选择或新建一个项目',
      del: '删除模板',
      more: '展开全部（还有 {{n}} 个）',
      less: '收起',
      delConfirm: '删除模板「{{name}}」？已用它创建的画布不受影响。',
      deleted: '已删除模板',
      mineHint: 'Agent 在对话里搭出的流程会自动存到这里；也可以在画布顶栏点 ☆「存为模板」',
    },
  },
  en: {
    featured: {
      title: 'Featured',
      sub: 'Ready-made template canvases — copy one into this project and tweak a few lines to start',
      cat: {
        all: 'All',
        mine: 'My templates',
        mv: 'MV',
        drama: 'Short drama',
        ad: 'Ads',
        talk: 'Talk / dub',
        video: 'Video',
        image: 'Image',
        audio: 'Audio',
      },
      copy: 'Copy to project',
      copyStory: 'Copy & open storyboard',
      copied: 'Copied “{{name}}” into this project',
      nodes: '{{n}} nodes',
      shots: '{{n}} shots',
      noProject: 'Pick or create a project first',
      del: 'Delete template',
      more: 'Show all ({{n}} more)',
      less: 'Show less',
      delConfirm: 'Delete template “{{name}}”? Canvases created from it are kept.',
      deleted: 'Template deleted',
      mineHint: 'Flows the agent builds in chat land here automatically; you can also click ☆ Save as template on a canvas',
    },
  },
});

type Cat = TemplateCategory;
const CATS: Cat[] = ['mine', 'mv', 'drama', 'ad', 'talk', 'video', 'image', 'audio'];

const shotCount = (tp: Template) => tp.graph.nodes.filter((n) => n.type === 'video.generate').length;
const hasCompose = (tp: Template) => tp.graph.nodes.some((n) => n.type === 'edit.compose');

/** U23 home "Featured": template canvas cards (MV, short drama, ad, talking head…), copied to the current project in one click */
export function FeaturedTemplates() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { message, modal } = AntApp.useApp();
  const { projectId } = useProject();
  const { data: templates = [] } = useTemplates();
  const [coverTarget, setCoverTarget] = useState<CoverTarget | null>(null);
  const [cat, setCat] = useState<'all' | Cat>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const list = templates.flatMap((tp) => {
    const c: Cat = tp.custom ? 'mine' : (tp.category ?? 'video');
    return cat === 'all' || c === cat ? [{ tp, cat: c }] : [];
  });
  const cats = CATS.filter((c) => templates.some((tp) => (tp.custom ? 'mine' : tp.category) === c));
  if (!templates.length) return null;

  async function remove(tp: Template) {
    modal.confirm({
      title: t('ui.featured.del'),
      content: t('ui.featured.delConfirm', { name: pick(tp.name) }),
      okButtonProps: { danger: true },
      onOk: async () => {
        await api(`/api/workflow-templates/${encodeURIComponent(tp.id)}`, { method: 'DELETE' });
        qc.invalidateQueries({ queryKey: ['templates'] });
        message.success(t('ui.featured.deleted'));
      },
    });
  }

  async function copy(tp: Template, storyboard: boolean) {
    if (!projectId) return message.warning(t('ui.featured.noProject'));
    setBusy(tp.id);
    try {
      const r = await api<{ workflow: Workflow }>(`/api/projects/${projectId}/workflows`, {
        body: { templateId: tp.id, name: pick(tp.name), description: pick(tp.description) },
      });
      qc.invalidateQueries({ queryKey: ['workflows'] });
      message.success(t('ui.featured.copied', { name: pick(tp.name) }));
      nav(storyboard ? `/workflows/${r.workflow.id}/storyboard` : `/workflows/${r.workflow.id}`);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="workspace-section featured rise rise-2">
      <div className="section-heading">
        <h2>{t('ui.featured.title')}</h2>
        <Segmented
          size="small"
          value={cat}
          onChange={(v) => setCat(v as 'all' | Cat)}
          options={(['all', ...cats] as const).map((c) => ({ value: c, label: t(`featured.cat.${c}`) }))}
        />
      </div>
      <p className="featured-sub">{cat === 'mine' ? t('ui.featured.mineHint') : t('ui.featured.sub')}</p>
      <div className="featured-grid">
        {(more || cat !== 'all' ? list : list.slice(0, 8)).map(({ tp, cat: c }) => (
          <article key={tp.id} className={`featured-card is-${c}`}>
            <div className="featured-cover">
              <img className="featured-cover-image" src={tp.coverUrl ?? defaultWorkflowCover(tp)} alt="" loading="lazy" />
              <Tag className="featured-cat" variant="filled">
                {t(`featured.cat.${c}`)}
              </Tag>
              <span className="featured-count mono">
                {shotCount(tp) > 1 ? t('ui.featured.shots', { n: shotCount(tp) }) : t('ui.featured.nodes', { n: tp.graph.nodes.length })}
              </span>
            </div>
            <div className="featured-body">
              <b>{pick(tp.name)}</b>
              <p>{pick(tp.description)}</p>
              <Space size={4} wrap>
                <CoverButton
                  onClick={() =>
                    setCoverTarget({
                      kind: 'template',
                      id: tp.id,
                      name: pick(tp.name),
                      coverUrl: tp.coverUrl,
                      defaultCoverUrl: defaultWorkflowCover(tp),
                    })
                  }
                />
                <Button size="small" type="primary" icon={<CopyOutlined />} loading={busy === tp.id} onClick={() => copy(tp, false)}>
                  {t('ui.featured.copy')}
                </Button>
                {tp.custom && (
                  <Button
                    size="small"
                    type="text"
                    danger
                    icon={<DeleteOutlined />}
                    aria-label={t('ui.featured.del')}
                    onClick={() => remove(tp)}
                  />
                )}
                {hasCompose(tp) && (
                  <Button size="small" type="text" icon={<ApartmentOutlined />} disabled={!!busy} onClick={() => copy(tp, true)}>
                    {t('ui.featured.copyStory')}
                  </Button>
                )}
              </Space>
            </div>
          </article>
        ))}
      </div>
      {cat === 'all' && list.length > 8 && (
        <Button type="link" className="featured-more" onClick={() => setMore(!more)}>
          {more ? t('ui.featured.less') : t('ui.featured.more', { n: list.length - 8 })}
        </Button>
      )}
      <WorkflowCoverPicker target={coverTarget} onClose={() => setCoverTarget(null)} />
    </section>
  );
}
