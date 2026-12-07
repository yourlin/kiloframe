import { useState } from 'react';
import { useNavigate } from 'react-router';
import {
  App as AntApp,
  Button,
  Col,
  ColorPicker,
  Empty,
  Flex,
  Form,
  Input,
  Modal,
  Popconfirm,
  Row,
  Segmented,
  Space,
  Tag,
  Typography,
  Upload,
} from 'antd';
import { DeleteOutlined, EditOutlined, PlusOutlined, CheckOutlined, UploadOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api, apiPages, fileUrl, type Asset, type Project } from '../lib/api';
import { useProject } from '../lib/project';
import { PageHead } from '../components/PageHead';
import { ProjectCover } from '../components/ProjectCover';
import { PALETTE as SEMANTIC_PALETTE, paletteFor } from '../theme';
import { useAppearance } from '../lib/AppearanceProvider';
import '../i18n/manage';

const PRESET_EXTRA = ['#687B78', '#A98EAE'];

export default function Projects() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [search, setSearch] = useState('');
  const { appearance } = useAppearance();
  const PALETTE = { ...SEMANTIC_PALETTE, ...paletteFor(appearance) };
  const PRESETS = [PALETTE.vermilion, PALETTE.video, PALETTE.image, PALETTE.gold, ...PRESET_EXTRA];
  const qc = useQueryClient();
  const { message } = AntApp.useApp();
  const { projects, projectId, setProjectId } = useProject();
  const [editing, setEditing] = useState<Project | 'new' | null>(null);
  const [form] = Form.useForm();
  const [coverMode, setCoverMode] = useState<'color' | 'image'>('color');
  const [coverAssetId, setCoverAssetId] = useState<string | null>(null);
  const editId = editing && editing !== 'new' ? editing.id : null;
  const { data: images = [], refetch: refetchImages } = useQuery({
    queryKey: ['projectImages', editId],
    enabled: !!editId,
    queryFn: () => apiPages<Asset>(`/api/projects/${editId}/assets?kind=image`, 'assets').then((r) => r.assets),
  });
  const watchColor = Form.useWatch('coverColor', form);
  const watchName = Form.useWatch('name', form);
  const previewColor = typeof watchColor === 'string' ? watchColor : (watchColor?.toHexString?.() ?? PALETTE.vermilion);
  const refresh = () => qc.invalidateQueries({ queryKey: ['projects'] });

  function open(p: Project | 'new') {
    setEditing(p);
    const cid = p === 'new' ? null : p.coverAssetId;
    setCoverAssetId(cid);
    setCoverMode(cid ? 'image' : 'color');
    form.setFieldsValue(
      p === 'new'
        ? { name: '', description: '', coverColor: PALETTE.vermilion }
        : { name: p.name, description: p.description, coverColor: p.coverColor ?? PALETTE.vermilion },
    );
  }
  async function save() {
    const v = await form.validateFields();
    const coverColor = typeof v.coverColor === 'string' ? v.coverColor : (v.coverColor?.toHexString?.() ?? PALETTE.vermilion);
    const body = {
      name: v.name,
      description: v.description ?? '',
      coverColor,
      ...(editing !== 'new' ? { coverAssetId: coverMode === 'image' ? coverAssetId : null } : {}),
    };
    if (editing === 'new') {
      const r = await api<{ project: Project }>('/api/projects', { body });
      setProjectId(r.project.id);
    } else if (editing) await api(`/api/projects/${editing.id}`, { method: 'PATCH', body });
    message.success(t('ui.common.saved'));
    setEditing(null);
    refresh();
  }

  return (
    <div className="projects-page">
      <PageHead
        section={t('ui.refine.projects')}
        sub={t('ui.refine.projectSub')}
        title={t('ui.projects.title')}
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => open('new')}>
            {t('ui.projects.newProject')}
          </Button>
        }
      />
      <section className="current-project-band">
        <div>
          <span className="eyebrow">{t('ui.refine.currentProject')}</span>
          <h2>{projects.find((p) => p.id === projectId)?.name ?? '—'}</h2>
        </div>
        <Button onClick={() => nav('/image')}>{t('ui.design.continue')}</Button>
      </section>
      <div className="page-toolbar">
        <span className="result-count">{t('ui.refine.projectCount', { n: projects.length })}</span>
        <Input.Search
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('ui.refine.searchProjects')}
          allowClear
          className="collection-search"
        />
      </div>
      <Row gutter={[22, 22]}>
        {projects
          .filter((p) => !search || `${p.name} ${p.description}`.toLowerCase().includes(search.toLowerCase()))
          .map((p, i) => {
            const active = p.id === projectId;
            const c = p.coverColor ?? PALETTE.vermilion;
            return (
              <Col key={p.id} xs={24} sm={12} lg={8}>
                <div
                  className={`paper-card project-card hoverable rise rise-${Math.min(i + 1, 4)}${active ? ' is-current' : ''}`}
                  style={{ overflow: 'hidden', outline: active ? `1px solid ${PALETTE.vermilion}` : undefined }}
                >
                  <ProjectCover color={c} assetId={p.coverAssetId} height={110}>
                    {active && (
                      <Tag
                        style={{ position: 'absolute', right: 12, top: 12, margin: 0, zIndex: 1 }}
                        color="default"
                        icon={<CheckOutlined />}
                      >
                        {t('ui.mg.active')}
                      </Tag>
                    )}
                  </ProjectCover>
                  <div style={{ padding: 18 }}>
                    <div className="display project-card-name" style={{ fontSize: 24 }}>
                      {p.name}
                    </div>
                    <Typography.Paragraph type="secondary" ellipsis={{ rows: 2 }} style={{ minHeight: 44, margin: '6px 0 12px' }}>
                      {p.description || '—'}
                    </Typography.Paragraph>
                    <Flex gap={18} className="project-card-stats" style={{ color: PALETTE.ink2 }}>
                      <span>
                        <strong>{p.stats.assets}</strong> {t('ui.refine.assets')}
                      </span>
                      <span>
                        <strong>{p.stats.tasks}</strong> {t('ui.refine.runs')}
                      </span>
                      <span>
                        <strong>{p.stats.workflows}</strong> {t('ui.refine.flows')}
                      </span>
                    </Flex>
                    <Flex justify="space-between" align="center" style={{ marginTop: 14 }}>
                      <span className="mono" style={{ color: PALETTE.ink3 }}>
                        {dayjs(p.updatedAt).format('YYYY-MM-DD')}
                      </span>
                      <Space size={0}>
                        {!active && (
                          <Button
                            size="small"
                            onClick={() => {
                              setProjectId(p.id);
                              qc.invalidateQueries();
                            }}
                          >
                            {t('ui.mg.switchTo')}
                          </Button>
                        )}
                        <Button type="text" size="small" icon={<EditOutlined />} onClick={() => open(p)} aria-label="edit" />
                        <Popconfirm
                          title={t('ui.projects.deleteConfirm')}
                          disabled={projects.length <= 1}
                          onConfirm={() =>
                            api(`/api/projects/${p.id}`, { method: 'DELETE' }).then(() => {
                              message.success(t('ui.common.deleted'));
                              refresh();
                            })
                          }
                        >
                          <Button
                            type="text"
                            size="small"
                            danger
                            disabled={projects.length <= 1}
                            icon={<DeleteOutlined />}
                            aria-label="delete"
                          />
                        </Popconfirm>
                      </Space>
                    </Flex>
                  </div>
                </div>
              </Col>
            );
          })}
      </Row>
      {search && !projects.some((p) => `${p.name} ${p.description}`.toLowerCase().includes(search.toLowerCase())) && (
        <Empty description={t('ui.refine.noMatches')} />
      )}
      <Modal
        open={!!editing}
        onCancel={() => setEditing(null)}
        onOk={save}
        okText={t('ui.common.save')}
        title={
          <span className="display" style={{ fontSize: 26 }}>
            {editing === 'new' ? t('ui.projects.newProject') : t('ui.mg.editProject')}
          </span>
        }
      >
        <Form form={form} layout="vertical" requiredMark={false}>
          <Form.Item name="name" label={t('ui.projects.name')} rules={[{ required: true }]}>
            <Input maxLength={120} />
          </Form.Item>
          <Form.Item name="description" label={t('ui.projects.description')}>
            <Input.TextArea rows={3} maxLength={2000} />
          </Form.Item>
          <Form.Item label={t('ui.mg.cover')} style={{ marginBottom: 8 }}>
            <Segmented
              value={coverMode}
              onChange={(v) => setCoverMode(v as 'color' | 'image')}
              options={[
                { value: 'color', label: t('ui.mg.coverColor') },
                { value: 'image', label: t('ui.mg.coverImage'), disabled: editing === 'new' },
              ]}
            />
            {editing === 'new' && (
              <Typography.Text type="secondary" style={{ marginLeft: 10, fontSize: 12 }}>
                {t('ui.mg.coverNewHint')}
              </Typography.Text>
            )}
          </Form.Item>
          <div className="cover-editor">
            <ProjectCover
              color={previewColor}
              assetId={coverMode === 'image' ? coverAssetId : null}
              height={110}
              style={{ borderRadius: 10 }}
            >
              <span className="cover-editor-name display">{watchName || '—'}</span>
            </ProjectCover>
            <Form.Item name="coverColor" hidden>
              <Input />
            </Form.Item>
            <div style={{ marginTop: 10 }}>
              <Space wrap>
                {PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`swatch${previewColor.toLowerCase() === c.toLowerCase() ? ' is-on' : ''}`}
                    style={{ background: c }}
                    onClick={() => form.setFieldValue('coverColor', c)}
                    aria-label={c}
                  />
                ))}
                <ColorPicker
                  value={previewColor}
                  onChange={(v) => form.setFieldValue('coverColor', v.toHexString())}
                  disabledAlpha
                  size="small"
                />
              </Space>
            </div>
            {coverMode === 'image' && editId && (
              <div style={{ marginTop: 12 }}>
                <Flex justify="space-between" align="center" style={{ marginBottom: 8 }}>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {t('ui.mg.coverPick')}
                  </Typography.Text>
                  <Upload
                    accept="image/png,image/jpeg,image/webp"
                    showUploadList={false}
                    customRequest={async ({ file, onSuccess, onError }) => {
                      try {
                        const fd = new FormData();
                        fd.append('file', file as Blob);
                        const res = await fetch(`/api/projects/${editId}/assets/upload`, {
                          method: 'POST',
                          body: fd,
                          credentials: 'same-origin',
                        });
                        const j = await res.json();
                        if (!res.ok) throw new Error(j.error ?? res.statusText);
                        setCoverAssetId(j.assetId);
                        await refetchImages();
                        onSuccess?.(j);
                      } catch (e) {
                        message.error((e as Error).message);
                        onError?.(e as Error);
                      }
                    }}
                  >
                    <Button size="small" icon={<UploadOutlined />}>
                      {t('ui.mg.coverUpload')}
                    </Button>
                  </Upload>
                </Flex>
                {images.length === 0 ? (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('ui.mg.coverNone')} />
                ) : (
                  <div className="cover-picker">
                    {images.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        className={`cover-thumb${a.id === coverAssetId ? ' is-on' : ''}`}
                        onClick={() => setCoverAssetId(a.id)}
                        title={a.name}
                      >
                        <img src={fileUrl(a)} alt={a.name} loading="lazy" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </Form>
      </Modal>
    </div>
  );
}
