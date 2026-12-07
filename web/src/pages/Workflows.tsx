import { useState, type Key } from 'react';
import { App as AntApp, Button, Input, Popconfirm, Space, Table, Tag, Typography } from 'antd';
import { ApartmentOutlined, DeleteOutlined, EditOutlined, PlayCircleOutlined, PlusOutlined, VideoCameraOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api, type Template, type Workflow } from '../lib/api';
import { useTemplates, useWorkflows } from '../lib/hooks';
import { useProject } from '../lib/project';
import { pick, registerStrings } from '../lib/i18n';
import { PageHead } from '../components/PageHead';
import { SectionHeading, CollectionEmpty } from '../components/PageElements';
import { defaultWorkflowCover } from '@kiloframe/shared';
import { WorkflowCoverPicker, CoverButton, type CoverTarget } from '../components/WorkflowCoverPicker';
import { ModuleIcon } from '../components/ModuleIcon';
import '../i18n/workflow';

registerStrings({
  zh: {
    wfStory: { open: '故事板' },
    wfBulk: {
      selected: '已选 {{n}} 个',
      del: '删除所选',
      confirm: '删除选中的 {{n}} 个工作流？已生成的作品和素材会保留。',
      done: '已删除 {{n}} 个工作流',
      partial: '已删除 {{ok}} 个，{{fail}} 个删除失败',
      clear: '取消选择',
      tplHint: '点模板会新建一份工作流（副本），之后的修改只在副本里，模板本身不会被改变',
      missing: '需要先部署：{{what}}',
    },
  },
  en: {
    wfStory: { open: 'Storyboard' },
    wfBulk: {
      selected: '{{n}} selected',
      del: 'Delete selected',
      confirm: 'Delete the {{n}} selected workflows? Generated works and assets are kept.',
      done: 'Deleted {{n}} workflows',
      partial: 'Deleted {{ok}}, {{fail}} failed',
      clear: 'Clear selection',
      tplHint: 'Opening a template creates a new workflow (a copy); your edits stay in the copy and never change the template',
      missing: 'Deploy first: {{what}}',
    },
  },
});

export default function Workflows() {
  const { t } = useTranslation();
  const [coverTarget, setCoverTarget] = useState<CoverTarget | null>(null);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<Key[]>([]);
  const [deleting, setDeleting] = useState(false);
  const nav = useNavigate();
  const qc = useQueryClient();
  const { message } = AntApp.useApp();
  const { projectId } = useProject();
  const { data: templates = [] } = useTemplates();
  const { data: workflows = [], isLoading } = useWorkflows();

  async function create(body: Record<string, unknown>) {
    if (creating) return;
    setCreating(true);
    try {
      const r = await api<{ workflow: Workflow }>(`/api/projects/${projectId}/workflows`, { body });
      message.success(t('ui.wfx.created'));
      qc.invalidateQueries({ queryKey: ['workflows'] });
      nav(`/workflows/${r.workflow.id}`);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setCreating(false);
    }
  }
  async function run(id: string) {
    try {
      await api(`/api/workflows/${id}/run`, { method: 'POST', body: {} });
      message.success({
        content: (
          <span>
            {t('ui.wf.runOk')} · <a onClick={() => nav('/works?status=all')}>{t('ui.wfx.runLink')}</a>
          </span>
        ),
      });
    } catch (e: any) {
      message.error(e.issues?.map((i: any) => i.message).join('；') || e.message);
    }
  }

  async function bulkDelete() {
    setDeleting(true);
    const ids = selected.map(String);
    const results = await Promise.allSettled(ids.map((id) => api(`/api/workflows/${id}`, { method: 'DELETE' })));
    const fail = results.filter((r) => r.status === 'rejected').length;
    qc.invalidateQueries({ queryKey: ['workflows'] });
    setSelected(ids.filter((_, i) => results[i].status === 'rejected'));
    setDeleting(false);
    if (fail) message.warning(t('ui.wfbulk.partial', { ok: ids.length - fail, fail }));
    else message.success(t('ui.wfbulk.done', { n: ids.length }));
  }

  return (
    <div className="workflows-page">
      <PageHead
        section={t('ui.refine.process')}
        title={t('ui.wf.title')}
        sub={t('ui.refine.flowsSub')}
        extra={
          <Button
            type="primary"
            loading={creating}
            icon={<PlusOutlined />}
            onClick={() => create({ name: t('ui.wfx.blankName'), graph: { nodes: [], edges: [] } })}
          >
            {t('ui.wf.blank')}
          </Button>
        }
      />

      <SectionHeading title={t('ui.refine.templates')} />
      <Typography.Paragraph type="secondary" className="template-hint">
        {t('ui.wfbulk.tplHint')}
      </Typography.Paragraph>
      <div className="template-gallery">
        {templates.map((tp: Template) => (
          <article key={tp.id} className="paper-card workflow-template workflow-template-artwork">
            <button
              className="workflow-template-open"
              disabled={creating}
              onClick={() => create({ templateId: tp.id, name: pick(tp.name) })}
            >
              <img className="workflow-template-image" src={tp.coverUrl ?? defaultWorkflowCover(tp)} alt="" loading="lazy" />
              <div className="workflow-template-copy">
                <Space size={4}>
                  {tp.modules.map((m) => (
                    <span key={m} className={`seal ${m}`} style={{ width: 22, height: 22, fontSize: 13 }}>
                      <ModuleIcon module={m} />
                    </span>
                  ))}
                </Space>
                <h3>{pick(tp.name)}</h3>
                <Typography.Paragraph type="secondary" ellipsis={{ rows: 2 }}>
                  {pick(tp.description)}
                </Typography.Paragraph>
                {!!tp.missing?.length && (
                  <span className="workflow-template-missing">
                    {t('ui.wfbulk.missing', { what: tp.missing.map((m) => pick(m.title)).join(pick({ zh: '、', en: ', ' })) })}
                  </span>
                )}
                <span className="workflow-template-use">{t('ui.refine.useTemplate')} →</span>
              </div>
            </button>
            <div className="workflow-template-actions">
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
            </div>
          </article>
        ))}
      </div>

      <SectionHeading
        title={t('ui.refine.myFlows')}
        extra={
          <Input.Search
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            allowClear
            placeholder={t('ui.refine.searchFlows')}
            className="collection-search"
          />
        }
      />
      {selected.length > 0 && (
        <div className="bulk-bar" role="toolbar">
          <span>{t('ui.wfbulk.selected', { n: selected.length })}</span>
          <Popconfirm title={t('ui.wfbulk.confirm', { n: selected.length })} okButtonProps={{ danger: true }} onConfirm={bulkDelete}>
            <Button size="small" danger icon={<DeleteOutlined />} loading={deleting}>
              {t('ui.wfbulk.del')}
            </Button>
          </Popconfirm>
          <Button size="small" type="text" onClick={() => setSelected([])}>
            {t('ui.wfbulk.clear')}
          </Button>
        </div>
      )}
      <div className="paper-card" style={{ padding: 4 }}>
        <Table<Workflow>
          rowKey="id"
          rowSelection={{ selectedRowKeys: selected, onChange: setSelected, preserveSelectedRowKeys: false }}
          scroll={{ x: 760 }}
          loading={isLoading}
          dataSource={workflows.filter(
            (flow) => !search || `${flow.name} ${flow.description}`.toLowerCase().includes(search.toLowerCase()),
          )}
          pagination={{ pageSize: 20, hideOnSinglePage: true }}
          locale={{
            emptyText: (
              <CollectionEmpty
                icon={<ApartmentOutlined />}
                title={t(search ? 'refine.noMatches' : 'refine.flowEmpty')}
                description={t(search ? 'refine.noMatchesSub' : 'refine.flowEmptySub')}
              />
            ),
          }}
          onRow={(w) => ({ onDoubleClick: () => nav(`/workflows/${w.id}`) })}
          columns={[
            {
              title: t('ui.wf.name'),
              dataIndex: 'name',
              render: (v, w) => (
                <a onClick={() => nav(`/workflows/${w.id}`)}>
                  <img className="workflow-list-cover" src={w.coverUrl ?? defaultWorkflowCover({})} alt="" /> {v}
                </a>
              ),
            },
            {
              title: t('ui.wf.description'),
              dataIndex: 'description',
              ellipsis: true,
              render: (v) => <Typography.Text type="secondary">{v}</Typography.Text>,
            },
            {
              title: t('ui.wfx.nodesCol'),
              width: 110,
              render: (_, w) => <Tag variant="filled">{t('ui.wfx.nodesCount', { n: w.graph.nodes.length })}</Tag>,
            },
            {
              title: t('ui.wfx.updated'),
              dataIndex: 'updatedAt',
              width: 150,
              render: (v) => <span className="mono">{dayjs(v).format('YYYY-MM-DD HH:mm')}</span>,
            },
            {
              title: t('ui.tasks.actions'),
              width: 236,
              render: (_, w) => (
                <Space size={2}>
                  <CoverButton onClick={() => setCoverTarget({ kind: 'workflow', id: w.id, name: w.name, coverUrl: w.coverUrl })} />
                  <Button size="small" type="text" icon={<EditOutlined />} onClick={() => nav(`/workflows/${w.id}`)}>
                    {t('ui.wfx.openEditor')}
                  </Button>
                  <Button
                    size="small"
                    type="text"
                    icon={<VideoCameraOutlined />}
                    onClick={() => nav(`/workflows/${w.id}/storyboard`)}
                    aria-label={t('ui.wfstory.open')}
                    title={t('ui.wfstory.open')}
                  />
                  <Button size="small" type="text" icon={<PlayCircleOutlined />} onClick={() => run(w.id)} aria-label="run" />
                  <Popconfirm
                    title={t('ui.wfx.confirmDelete')}
                    onConfirm={async () => {
                      await api(`/api/workflows/${w.id}`, { method: 'DELETE' });
                      qc.invalidateQueries({ queryKey: ['workflows'] });
                      message.success(t('ui.common.deleted'));
                    }}
                  >
                    <Button size="small" type="text" danger icon={<DeleteOutlined />} aria-label="delete" />
                  </Popconfirm>
                </Space>
              ),
            },
          ]}
        />
      </div>
      <WorkflowCoverPicker target={coverTarget} onClose={() => setCoverTarget(null)} />
    </div>
  );
}
