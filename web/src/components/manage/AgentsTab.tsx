import { useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Col,
  Collapse,
  Drawer,
  Flex,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Switch,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import { ApiOutlined, CheckCircleFilled, DeleteOutlined, PlusOutlined, RobotOutlined, SettingOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import type { FormInstance } from 'antd';
import claudeIcon from '@lobehub/icons-static-svg/icons/claudecode-color.svg';
import codexIcon from '@lobehub/icons-static-svg/icons/codex-color.svg';
import geminiIcon from '@lobehub/icons-static-svg/icons/geminicli-color.svg';
import kiroIcon from '@lobehub/icons-static-svg/icons/kiro-color.svg';
import { api } from '../../lib/api';
import { registerStrings } from '../../lib/i18n';
import { PALETTE } from '../../theme';

registerStrings({
  zh: {
    ag: {
      intro: '选择一个本机已安装并登录的 Coding Agent 作为 AI 制作人；点击卡片即可设为默认。',
      default: '默认',
      setDefault: '设为默认',
      enabled: '启用',
      test: '测试连接',
      details: '详细配置',
      installed: '已安装',
      notInstalled: '未检测到',
      notLoggedIn: '未登录',
      loggedIn: '已登录',
      viaNpx: '首次使用时通过 npx 自动下载',
      custom: '自定义 Agent',
      add: '添加自定义 Agent',
      ok: '连接成功',
      advanced: '高级设置',
      drawerTitle: '{{name}} · 详细配置',
      loginHint: '请在终端运行：{{cmd}}',
      desc: { claude: 'Anthropic Claude Code', codex: 'OpenAI Codex CLI', gemini: 'Google Gemini CLI', kiro: 'Amazon Kiro CLI' },
    },
  },
  en: {
    ag: {
      intro: 'Pick a locally installed, signed-in coding agent as your AI producer; click a card to make it the default.',
      default: 'Default',
      setDefault: 'Set as default',
      enabled: 'Enabled',
      test: 'Test',
      details: 'Details',
      installed: 'Installed',
      notInstalled: 'Not found',
      notLoggedIn: 'Not signed in',
      loggedIn: 'Signed in',
      viaNpx: 'Downloaded via npx on first use',
      custom: 'Custom agent',
      add: 'Add custom agent',
      ok: 'Connected',
      advanced: 'Advanced',
      drawerTitle: '{{name}} · details',
      loginHint: 'Run in a terminal: {{cmd}}',
      desc: { claude: 'Anthropic Claude Code', codex: 'OpenAI Codex CLI', gemini: 'Google Gemini CLI', kiro: 'Amazon Kiro CLI' },
    },
  },
});

const ICONS: Record<string, string> = { claude: claudeIcon, codex: codexIcon, gemini: geminiIcon, kiro: kiroIcon };

interface Detect {
  installed: boolean;
  viaNpx?: boolean;
  loggedIn?: boolean | null;
  loginCmd?: string;
  version?: string;
}

/** Settings → Local Agent (ACP): pick the default Agent via icon cards; command / args / env live in the "Details" drawer */
export function AgentsTab({ form }: { form: FormInstance }) {
  const { t } = useTranslation();
  const agents: any[] = Form.useWatch('agents', form) ?? [];
  const defaultId = Form.useWatch('defaultAgentId', form);
  const [tests, setTests] = useState<Record<string, any>>({});
  const [editing, setEditing] = useState<number | null>(null);
  const { data: detect = {} } = useQuery({
    queryKey: ['agentDetect'],
    queryFn: () => api<{ agents: Record<string, Detect> }>('/api/settings/agents-detect').then((r) => r.agents),
    staleTime: 60_000,
  });

  async function test(id: string) {
    setTests((x) => ({ ...x, [id]: 'loading' }));
    const r = await api('/api/settings/test-agent', { body: { agentId: id } }).catch((e) => ({ ok: false, error: (e as Error).message }));
    setTests((x) => ({ ...x, [id]: r }));
  }

  return (
    <>
      <Typography.Paragraph type="secondary">{t('ui.ag.intro')}</Typography.Paragraph>
      <Form.Item name="defaultAgentId" hidden>
        <Input />
      </Form.Item>
      <Form.List name="agents">
        {(fields, { add, remove }) => (
          <>
            <Row gutter={[16, 16]}>
              {fields.map((f) => {
                const a = agents[f.name] ?? {};
                const id: string = a.id;
                const d: Detect | undefined = detect[id];
                const isDefault = id && id === defaultId;
                const res = id ? tests[id] : undefined;
                return (
                  <Col key={f.key} xs={24} sm={12} xl={6}>
                    <div
                      className="paper-card hoverable"
                      role="button"
                      tabIndex={0}
                      onClick={() => a.enabled !== false && form.setFieldValue('defaultAgentId', id)}
                      onKeyDown={(e) => e.key === 'Enter' && form.setFieldValue('defaultAgentId', id)}
                      style={{
                        padding: 18,
                        height: '100%',
                        cursor: 'pointer',
                        borderColor: isDefault ? PALETTE.vermilion : undefined,
                        boxShadow: isDefault ? `0 0 0 2px ${PALETTE.vermilion}22` : undefined,
                        opacity: a.enabled === false ? 0.55 : 1,
                      }}
                    >
                      <Flex justify="space-between" align="flex-start">
                        {ICONS[id] ? (
                          <img src={ICONS[id]} alt={a.name} width={52} height={52} style={{ display: 'block' }} />
                        ) : (
                          <span
                            style={{
                              width: 52,
                              height: 52,
                              borderRadius: 12,
                              background: PALETTE.paper2,
                              display: 'grid',
                              placeItems: 'center',
                              fontSize: 26,
                            }}
                          >
                            <RobotOutlined />
                          </span>
                        )}
                        <Space size={4} onClick={(e) => e.stopPropagation()}>
                          {isDefault && (
                            <Tag color="red" variant="filled" icon={<CheckCircleFilled />}>
                              {t('ui.ag.default')}
                            </Tag>
                          )}
                          <Tooltip title={t('ui.ag.enabled')}>
                            <Form.Item name={[f.name, 'enabled']} valuePropName="checked" noStyle>
                              <Switch size="small" />
                            </Form.Item>
                          </Tooltip>
                        </Space>
                      </Flex>
                      <div style={{ marginTop: 14, fontWeight: 600, fontSize: 16 }}>{(a.name || id || '').replace(/\s*\(ACP\)$/, '')}</div>
                      <div style={{ color: PALETTE.ink3, fontSize: 12 }}>{t(`ag.desc.${id}`, { defaultValue: t('ui.ag.custom') })}</div>
                      <div style={{ marginTop: 10, minHeight: 22 }}>
                        {d &&
                          (d.installed ? (
                            d.loggedIn === false ? (
                              <Tooltip title={d.loginCmd ? t('ui.ag.loginHint', { cmd: d.loginCmd }) : undefined}>
                                <Badge status="warning" text={t('ui.ag.notLoggedIn')} />
                              </Tooltip>
                            ) : (
                              <Badge status="success" text={`${t('ui.ag.installed')}${d.version ? ` · ${d.version}` : ''}`} />
                            )
                          ) : d.viaNpx ? (
                            <Badge status="default" text={t('ui.ag.viaNpx')} />
                          ) : (
                            <Badge status="error" text={t('ui.ag.notInstalled')} />
                          ))}
                      </div>
                      <Space style={{ marginTop: 12 }} onClick={(e) => e.stopPropagation()}>
                        <Button size="small" icon={<ApiOutlined />} loading={res === 'loading'} onClick={() => test(id)}>
                          {t('ui.ag.test')}
                        </Button>
                        <Button size="small" type="text" icon={<SettingOutlined />} onClick={() => setEditing(f.name)}>
                          {t('ui.ag.details')}
                        </Button>
                      </Space>
                      {res && res !== 'loading' && (
                        <div style={{ marginTop: 10, fontSize: 12 }} onClick={(e) => e.stopPropagation()}>
                          {res.ok ? (
                            <Typography.Text type="success">
                              ✓ {t('ui.ag.ok')} · {res.agentInfo?.title ?? res.agentInfo?.name} {res.agentInfo?.version}
                            </Typography.Text>
                          ) : (
                            <Typography.Paragraph
                              type="danger"
                              style={{ margin: 0, fontSize: 12 }}
                              ellipsis={{ rows: 3, expandable: true }}
                            >
                              {res.error}
                            </Typography.Paragraph>
                          )}
                        </div>
                      )}
                    </div>
                  </Col>
                );
              })}
              <Col xs={24} sm={12} xl={6}>
                <button
                  type="button"
                  className="paper-card hoverable"
                  style={{
                    width: '100%',
                    height: '100%',
                    minHeight: 200,
                    border: '1px dashed var(--rule)',
                    background: 'transparent',
                    cursor: 'pointer',
                    color: PALETTE.ink3,
                    font: 'inherit',
                  }}
                  onClick={() => {
                    add({
                      id: `agent${fields.length + 1}`,
                      name: t('ui.mg.newAgentName'),
                      command: 'npx',
                      args: [],
                      envList: [],
                      enabled: true,
                    });
                    setEditing(fields.length);
                  }}
                >
                  <PlusOutlined style={{ fontSize: 22 }} />
                  <div style={{ marginTop: 8 }}>{t('ui.ag.add')}</div>
                </button>
              </Col>
            </Row>

            {/* Details: hidden by default; forceRender keeps the form fields registered */}
            <Drawer
              open={editing !== null}
              width={560}
              onClose={() => setEditing(null)}
              forceRender
              title={editing !== null ? t('ui.ag.drawerTitle', { name: agents[editing]?.name ?? '' }) : ''}
              extra={
                editing !== null &&
                !ICONS[agents[editing]?.id] && (
                  <Button
                    danger
                    type="text"
                    icon={<DeleteOutlined />}
                    onClick={() => {
                      remove(editing);
                      setEditing(null);
                    }}
                    aria-label="remove"
                  />
                )
              }
            >
              {fields.map((f) => (
                <div key={f.key} style={{ display: f.name === editing ? 'block' : 'none' }}>
                  <Form.Item name={[f.name, 'id']} label="ID" rules={[{ required: true }]}>
                    <Input className="mono" disabled={!!ICONS[agents[f.name]?.id]} />
                  </Form.Item>
                  <Form.Item name={[f.name, 'name']} label={t('ui.wf.name')}>
                    <Input />
                  </Form.Item>
                  <Form.Item name={[f.name, 'command']} label={t('ui.settings.command')} rules={[{ required: true }]}>
                    <Input className="mono" />
                  </Form.Item>
                  <Form.Item name={[f.name, 'args']} label={t('ui.settings.args')}>
                    <Select mode="tags" tokenSeparators={[' ']} className="mono" />
                  </Form.Item>
                  <Form.List name={[f.name, 'envList']}>
                    {(envs, { add: addEnv, remove: rmEnv }) => (
                      <>
                        <div className="eyebrow" style={{ marginBottom: 6 }}>
                          {t('ui.settings.env')}
                        </div>
                        {envs.map((e) => (
                          <Space key={e.key} align="baseline">
                            <Form.Item name={[e.name, 'key']} style={{ marginBottom: 6 }}>
                              <Input placeholder={t('ui.mg.key')} className="mono" />
                            </Form.Item>
                            <Form.Item name={[e.name, 'value']} style={{ marginBottom: 6 }}>
                              <Input.Password placeholder={t('ui.mg.value')} autoComplete="off" />
                            </Form.Item>
                            <Button
                              type="text"
                              size="small"
                              icon={<DeleteOutlined />}
                              onClick={() => rmEnv(e.name)}
                              aria-label="remove env"
                            />
                          </Space>
                        ))}
                        <Button size="small" type="dashed" icon={<PlusOutlined />} onClick={() => addEnv({ key: '', value: '' })}>
                          {t('ui.settings.env')}
                        </Button>
                      </>
                    )}
                  </Form.List>
                </div>
              ))}
            </Drawer>
          </>
        )}
      </Form.List>

      <Collapse
        ghost
        style={{ marginTop: 16 }}
        items={[
          {
            key: 'adv',
            label: <span style={{ color: PALETTE.ink3 }}>{t('ui.ag.advanced')}</span>,
            forceRender: true,
            children: (
              <Row gutter={16}>
                <Col xs={12} md={8}>
                  <Form.Item name="agentTimeoutSeconds" label={t('ui.settings.agentTimeout')}>
                    <InputNumber min={30} max={7200} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col xs={12} md={8}>
                  <Form.Item name="autoApproveStudioTools" label={t('ui.settings.autoApprove')} valuePropName="checked">
                    <Switch />
                  </Form.Item>
                </Col>
              </Row>
            ),
          },
        ]}
      />
      {agents.length > 0 && !agents.some((a) => a?.id === defaultId) && <Alert type="warning" showIcon title={t('ui.ag.setDefault')} />}
    </>
  );
}
