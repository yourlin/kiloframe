import { App as AntApp, Button, Dropdown, Tooltip } from 'antd';
import { CheckOutlined, DownOutlined, PlusOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { api, apiPages, type Workflow } from '../../lib/api';
import './strings';

/**
 * Multiple canvases per project (U22): each workflow in the project is a canvas; "Canvas ▾" switches / creates.
 * Uses existing APIs (list / create workflow); no server changes needed.
 */
export function CanvasSwitcher({
  projectId,
  current,
  beforeSwitch,
}: {
  projectId: string;
  current: string;
  beforeSwitch(): Promise<boolean>;
}) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { message } = AntApp.useApp();
  const { data: list = [] } = useQuery({
    queryKey: ['workflows', projectId],
    queryFn: () => apiPages<Workflow>(`/api/projects/${projectId}/workflows`, 'workflows').then((r) => r.workflows),
  });
  const go = async (id: string) => {
    if (id === current) return;
    if (await beforeSwitch()) nav(`/workflows/${id}`);
  };
  const create = async () => {
    if (!(await beforeSwitch())) return;
    try {
      const r = await api<{ workflow: Workflow }>(`/api/projects/${projectId}/workflows`, {
        method: 'POST',
        body: { name: t('canvas.canvases.newName', { n: list.length + 1 }), graph: { nodes: [], edges: [] } },
      });
      await qc.invalidateQueries({ queryKey: ['workflows'] });
      message.success(t('canvas.canvases.created'));
      nav(`/workflows/${r.workflow.id}`);
    } catch (e) {
      message.error((e as Error).message);
    }
  };
  return (
    <Dropdown
      trigger={['click']}
      menu={{
        items: [
          ...list.map((w) => ({
            key: w.id,
            label: w.name,
            icon: w.id === current ? <CheckOutlined /> : <span style={{ display: 'inline-block', width: 14 }} />,
          })),
          { type: 'divider' as const },
          { key: '__new', icon: <PlusOutlined />, label: t('canvas.canvases.new') },
        ],
        onClick: ({ key }) => (key === '__new' ? create() : go(key)),
        style: { maxHeight: 420, overflow: 'auto' },
      }}
    >
      <Tooltip title={t('canvas.canvases.hint')} placement="bottom">
        <Button size="small" type="text" className="cv-switcher">
          {t('canvas.canvases.label')} {list.length > 1 ? `${list.findIndex((w) => w.id === current) + 1}/${list.length}` : ''}{' '}
          <DownOutlined />
        </Button>
      </Tooltip>
    </Dropdown>
  );
}
