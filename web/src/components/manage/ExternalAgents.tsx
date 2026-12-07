import { useState } from 'react';
import {
  App as AntApp,
  Button,
  Empty,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tabs,
  Typography,
  Checkbox,
  Tag,
  Tooltip,
} from 'antd';
import { ApiOutlined, CopyOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api } from '../../lib/api';
import { registerStrings } from '../../lib/i18n';

registerStrings({
  zh: {
    ext: {
      title: '外部 Agent 接入',
      sub: '让这台电脑上的 Claude Code、Codex 等 Agent 通过 MCP 使用 Kiloframe 的工具（生成图像 / 视频 / 歌曲、搭建和运行工作流）。令牌代表你的账号和所选项目，只能从本机访问（服务只监听 127.0.0.1）。',
      create: '创建接入令牌',
      name: '名称',
      namePh: '如：我的 Claude Code',
      project: '项目',
      prefix: '令牌',
      created: '创建时间',
      lastUsed: '最近使用',
      never: '从未',
      revoke: '吊销',
      revokeConfirm: '吊销后使用这个令牌的 Agent 将立即无法调用工具',
      shownOnce: '令牌只显示这一次，请现在复制并配置到 Agent；之后只能吊销重建。',
      copied: '已复制',
      done: '我已保存',
      empty: '还没有接入令牌',
      claude: 'Claude Code',
      codex: 'Codex（~/.codex/config.toml）',
      json: '通用 MCP JSON',
      allowCostly: '允许直接发起付费生成',
      allowCostlyHint:
        '外部 Agent 没有 Kiloframe 的确认弹窗：不勾选时，它调用生成图像 / 视频 / 歌曲、运行工作流会被拒绝（要在 Kiloframe 里操作）；勾选后这些操作会直接执行并计费。',
      costly: '付费生成',
      costlyOn: '允许',
      costlyOff: '不允许',
    },
  },
  en: {
    ext: {
      title: 'External agents',
      sub: 'Let Claude Code, Codex and other agents on this computer use Kiloframe tools over MCP (generate images / videos / songs, build and run workflows). A token acts as you within one project and only works locally (the server listens on 127.0.0.1).',
      create: 'Create token',
      name: 'Name',
      namePh: 'e.g. my Claude Code',
      project: 'Project',
      prefix: 'Token',
      created: 'Created',
      lastUsed: 'Last used',
      never: 'Never',
      revoke: 'Revoke',
      revokeConfirm: 'Agents using this token lose access immediately',
      shownOnce: 'The token is shown only once — copy it into your agent now; later you can only revoke and recreate it.',
      copied: 'Copied',
      done: 'I saved it',
      empty: 'No tokens yet',
      claude: 'Claude Code',
      codex: 'Codex (~/.codex/config.toml)',
      json: 'Generic MCP JSON',
      allowCostly: 'Allow paid generations without asking',
      allowCostlyHint:
        'External agents get no Kiloframe approval dialog: unless this is ticked, generating images / videos / songs or running workflows is refused (do it in Kiloframe instead); when ticked those calls run and are billed directly.',
      costly: 'Paid generations',
      costlyOn: 'Allowed',
      costlyOff: 'Not allowed',
    },
  },
});

interface TokenRow {
  id: string;
  projectId: string;
  name: string;
  prefix: string;
  createdAt: number;
  lastUsedAt: number | null;
  allowCostly?: boolean;
}
interface Created {
  token: string;
  bridge: string;
  api: string;
  node: string;
}

const q = (s: string) => (/[\s"']/.test(s) ? JSON.stringify(s) : s);
function snippets(c: Created) {
  return {
    claude: `claude mcp add kiloframe --env KILOFRAME_API=${c.api} --env KILOFRAME_AGENT_TOKEN=${c.token} -- ${q(c.node)} ${q(c.bridge)}`,
    codex: `[mcp_servers.kiloframe]\ncommand = ${JSON.stringify(c.node)}\nargs = [${JSON.stringify(c.bridge)}]\nenv = { KILOFRAME_API = ${JSON.stringify(c.api)}, KILOFRAME_AGENT_TOKEN = ${JSON.stringify(c.token)} }`,
    json: JSON.stringify(
      { mcpServers: { kiloframe: { command: c.node, args: [c.bridge], env: { KILOFRAME_API: c.api, KILOFRAME_AGENT_TOKEN: c.token } } } },
      null,
      2,
    ),
  };
}

export function ExternalAgentsTab() {
  const { t } = useTranslation();
  const { message } = AntApp.useApp();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['agent-tokens'], queryFn: () => api<{ tokens: TokenRow[] }>('/api/agent-tokens') });
  const { data: projects = [] } = useQuery({
    queryKey: ['projects'],
    queryFn: () => api<{ projects: { id: string; name: string }[] }>('/api/projects').then((r) => r.projects),
  });
  const [name, setName] = useState('');
  const [allowCostly, setAllowCostly] = useState(false);
  const [projectId, setProjectId] = useState<string>();
  const [created, setCreated] = useState<Created | null>(null);
  const pid = projectId ?? projects[0]?.id;
  const copy = (s: string) => navigator.clipboard.writeText(s).then(() => message.success(t('ui.ext.copied')));
  const sn = created ? snippets(created) : null;
  return (
    <section>
      <h2>
        <ApiOutlined /> {t('ui.ext.title')}
      </h2>
      <Typography.Paragraph type="secondary">{t('ui.ext.sub')}</Typography.Paragraph>
      <Space wrap style={{ marginBottom: 16 }}>
        <Input style={{ width: 220 }} placeholder={t('ui.ext.namePh')} value={name} onChange={(e) => setName(e.target.value)} />
        <Select
          style={{ width: 200 }}
          value={pid}
          onChange={setProjectId}
          options={projects.map((p) => ({ value: p.id, label: p.name }))}
        />
        <Tooltip title={t('ui.ext.allowCostlyHint')}>
          <Checkbox checked={allowCostly} onChange={(e) => setAllowCostly(e.target.checked)}>
            {t('ui.ext.allowCostly')}
          </Checkbox>
        </Tooltip>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          disabled={!pid}
          onClick={async () => {
            try {
              setCreated(await api<Created>('/api/agent-tokens', { body: { name, projectId: pid, allowCostly } }));
              setName('');
              setAllowCostly(false);
              qc.invalidateQueries({ queryKey: ['agent-tokens'] });
            } catch (e) {
              message.error((e as Error).message);
            }
          }}
        >
          {t('ui.ext.create')}
        </Button>
      </Space>
      <Table<TokenRow>
        size="small"
        rowKey="id"
        pagination={false}
        dataSource={data?.tokens ?? []}
        locale={{ emptyText: <Empty description={t('ui.ext.empty')} /> }}
        columns={[
          { title: t('ui.ext.name'), dataIndex: 'name' },
          { title: t('ui.ext.project'), dataIndex: 'projectId', render: (v) => projects.find((p) => p.id === v)?.name ?? v },
          { title: t('ui.ext.prefix'), dataIndex: 'prefix', render: (v) => <span className="mono">{v}…</span> },
          {
            title: t('ui.ext.costly'),
            dataIndex: 'allowCostly',
            render: (v) => (v ? <Tag color="warning">{t('ui.ext.costlyOn')}</Tag> : <Tag>{t('ui.ext.costlyOff')}</Tag>),
          },
          { title: t('ui.ext.created'), dataIndex: 'createdAt', render: (v) => dayjs(v).format('YYYY-MM-DD HH:mm') },
          { title: t('ui.ext.lastUsed'), dataIndex: 'lastUsedAt', render: (v) => (v ? dayjs(v).format('MM-DD HH:mm') : t('ui.ext.never')) },
          {
            title: '',
            key: 'x',
            render: (_, r) => (
              <Popconfirm
                title={t('ui.ext.revokeConfirm')}
                onConfirm={async () => {
                  await api(`/api/agent-tokens/${r.id}`, { method: 'DELETE' });
                  qc.invalidateQueries({ queryKey: ['agent-tokens'] });
                }}
              >
                <Button size="small" type="text" danger icon={<DeleteOutlined />}>
                  {t('ui.ext.revoke')}
                </Button>
              </Popconfirm>
            ),
          },
        ]}
      />
      <Modal
        open={!!created}
        width={720}
        title={t('ui.ext.create')}
        closable={false}
        mask={{ closable: false }}
        footer={
          <Button type="primary" onClick={() => setCreated(null)}>
            {t('ui.ext.done')}
          </Button>
        }
      >
        <Typography.Paragraph type="warning">{t('ui.ext.shownOnce')}</Typography.Paragraph>
        {sn && (
          <Tabs
            items={(['claude', 'codex', 'json'] as const).map((k) => ({
              key: k,
              label: t(`ext.${k}`),
              children: (
                <div style={{ position: 'relative' }}>
                  <pre className="muse-tool-json" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                    {sn[k]}
                  </pre>
                  <Button
                    size="small"
                    icon={<CopyOutlined />}
                    style={{ position: 'absolute', top: 6, right: 6 }}
                    onClick={() => copy(sn[k])}
                  />
                </div>
              ),
            }))}
          />
        )}
      </Modal>
    </section>
  );
}
