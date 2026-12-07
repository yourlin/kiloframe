import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  App as AntApp,
  Button,
  Col,
  Flex,
  Form,
  Input,
  InputNumber,
  Progress,
  Result,
  Row,
  Segmented,
  Space,
  Steps,
  Tag,
  Typography,
} from 'antd';
import {
  ApartmentOutlined,
  ArrowLeftOutlined,
  ArrowRightOutlined,
  RocketOutlined,
  UnorderedListOutlined,
  RobotOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { NODE_TYPE_MAP, topoSort, type WorkflowGraph } from '@kiloframe/shared';
import { api, type Template, type Workflow } from '../lib/api';
import { useTask, useTemplates } from '../lib/hooks';
import { useProject } from '../lib/project';
import { pick } from '../lib/i18n';
import { PageHead } from '../components/PageHead';
import { SectionHeading } from '../components/PageElements';
import { defaultWorkflowCover } from '@kiloframe/shared';
import { ModuleIcon, TemplateIcon } from '../components/ModuleIcon';
import { TaskProgressCard } from '../components/TaskProgressCard';
import { MODULE_COLOR } from '../theme';
import '../i18n/chat';

type Values = Record<string, unknown>;
const fieldKey = (f: Template['wizard'][number]) => `${f.nodeId}__${f.paramId}`;

function applyValues(graph: WorkflowGraph, tpl: Template, values: Values): WorkflowGraph {
  const g = structuredClone(graph);
  for (const f of tpl.wizard) {
    const n = g.nodes.find((x) => x.id === f.nodeId);
    if (n) n.data.params = { ...n.data.params, [f.paramId]: values[fieldKey(f)] };
  }
  return g;
}

/** Guided creation: pick a goal → fill key info → run in the cloud in one click (backed by a preset workflow) */
export default function Wizard() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { message } = AntApp.useApp();
  const { projectId } = useProject();
  const { data: templates = [] } = useTemplates();
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState('all');
  const [tpl, setTpl] = useState<Template | null>(null);
  const [form] = Form.useForm();
  const [starting, setStarting] = useState(false);
  const [run, setRun] = useState<{ workflowId: string; taskId: string } | null>(null);
  const [aiText, setAiText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  function choose(x: Template) {
    setTpl(x);
    const init: Values = { __name: pick(x.name) };
    for (const f of x.wizard) init[fieldKey(f)] = x.graph.nodes.find((n) => n.id === f.nodeId)?.data.params?.[f.paramId] ?? '';
    form.setFieldsValue(init);
    setRun(null);
    setStep(1);
  }

  async function start() {
    if (!tpl || !projectId) return;
    const values = form.getFieldsValue(true) as Values;
    setStarting(true);
    try {
      const name = String(values.__name || pick(tpl.name));
      const { workflow } = await api<{ workflow: Workflow }>(`/api/projects/${projectId}/workflows`, {
        body: { templateId: tpl.id, name },
      });
      await api(`/api/workflows/${workflow.id}`, {
        method: 'PUT',
        body: { name, description: pick(tpl.description), graph: applyValues(tpl.graph, tpl, values) },
      });
      const { taskId } = await api<{ taskId: string }>(`/api/workflows/${workflow.id}/run`, { method: 'POST' });
      setRun({ workflowId: workflow.id, taskId });
      qc.invalidateQueries({ queryKey: ['workflows'] });
      message.success(t('ui.wizard.started'));
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setStarting(false);
    }
  }

  async function askAi() {
    const text = aiText.trim();
    if (!text || !projectId) return;
    setAiBusy(true);
    try {
      const { chat } = await api<{ chat: { id: string } }>(`/api/projects/${projectId}/chats`, { body: { title: text.slice(0, 40) } });
      await api(`/api/chats/${chat.id}/messages`, {
        body: { text: `${t('ui.wizardx.aiPrefix')}${text}`, lang: localStorage.getItem('kiloframe.lang') ?? 'zh' },
      });
      nav(`/chat/${chat.id}`);
    } catch (e) {
      message.error((e as Error).message);
      setAiBusy(false);
    }
  }

  return (
    <div className="wizard-page">
      <PageHead section={t('ui.refine.process')} title={t('ui.wizard.title')} sub={t('ui.refine.wizardSub')} />
      <Steps
        className="wizard-stepper rise rise-1"
        current={step}
        style={{ marginBottom: 28, maxWidth: 760 }}
        items={[{ title: t('ui.wizardx.step1') }, { title: t('ui.wizardx.step2') }, { title: t('ui.wizardx.step3') }]}
      />

      {step === 0 && (
        <>
          <SectionHeading
            title={t('ui.refine.chooseGoal')}
            subtitle={t('ui.refine.chooseGoalSub')}
            extra={
              <Segmented
                value={goal}
                onChange={(v) => setGoal(String(v))}
                options={[
                  { value: 'all', label: t('ui.refine.allGoals') },
                  ...(['image', 'video', 'music'] as const).map((module) => ({ value: module, label: t(`nav.${module}`) })),
                ]}
              />
            }
          />
          <div className="template-gallery wizard-goals">
            {templates
              .filter((template) => goal === 'all' || template.modules.includes(goal as 'image' | 'video' | 'music'))
              .map((x, i) => (
                <div
                  key={x.id}
                  className={`paper-card hoverable rise rise-${Math.min(4, i + 1)}`}
                  role="button"
                  tabIndex={0}
                  style={{ padding: 22, cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 10 }}
                  onClick={() => choose(x)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      choose(x);
                    }
                  }}
                >
                  <img className="wizard-template-cover" src={x.coverUrl ?? defaultWorkflowCover(x)} alt="" loading="lazy" />
                  <Flex justify="space-between" align="flex-start">
                    <span style={{ fontSize: 40, lineHeight: 1 }} aria-hidden>
                      <TemplateIcon modules={x.modules} />
                    </span>
                    <Space size={4}>
                      {x.modules.map((m) => (
                        <span key={m} className={`seal ${m}`} style={{ width: 24, height: 24, fontSize: 13 }} title={t(`nav.${m}`)}>
                          <ModuleIcon module={m} />
                        </span>
                      ))}
                    </Space>
                  </Flex>
                  <div className="display" style={{ fontSize: 26 }}>
                    {pick(x.name)}
                  </div>
                  <Typography.Paragraph type="secondary" style={{ margin: 0, flex: 1 }}>
                    {pick(x.description)}
                  </Typography.Paragraph>
                  <span className="mono" style={{ color: 'var(--ink-3)' }}>
                    {t('ui.wizardx.nodes', { n: x.graph.nodes.length })}
                  </span>
                </div>
              ))}
          </div>

          <div className="paper-card rise rise-4" style={{ padding: 24, marginTop: 28, borderLeft: '3px solid var(--vermilion)' }}>
            <Flex align="center" gap={10} style={{ marginBottom: 12 }}>
              <RobotOutlined style={{ fontSize: 20, color: 'var(--vermilion)' }} />
              <span className="display" style={{ fontSize: 26 }}>
                {t('ui.wizard.describe')}
              </span>
            </Flex>
            <Input.TextArea
              value={aiText}
              onChange={(e) => setAiText(e.target.value)}
              placeholder={t('ui.wizard.describePh')}
              autoSize={{ minRows: 3, maxRows: 8 }}
            />
            <Flex justify="flex-end" style={{ marginTop: 12 }}>
              <Button type="primary" icon={<ApartmentOutlined />} loading={aiBusy} disabled={!aiText.trim()} onClick={askAi}>
                {t('ui.wizard.buildWithAi')}
              </Button>
            </Flex>
          </div>
        </>
      )}

      {step > 0 && tpl && (
        <Row gutter={24}>
          <Col xs={24} lg={14}>
            <div className="paper-card rise" style={{ padding: 24 }}>
              <Flex align="center" gap={12} style={{ marginBottom: 6 }}>
                <span style={{ fontSize: 34 }} aria-hidden>
                  <TemplateIcon modules={tpl.modules} />
                </span>
                <span className="display" style={{ fontSize: 30 }}>
                  {pick(tpl.name)}
                </span>
              </Flex>
              <Typography.Paragraph type="secondary">{pick(tpl.description)}</Typography.Paragraph>

              <Form form={form} layout="vertical" disabled={step === 2 && !!run} requiredMark={false}>
                {step === 1 && (
                  <Typography.Paragraph style={{ fontSize: 13 }} type="secondary">
                    {t('ui.wizardx.fieldsHint')}
                  </Typography.Paragraph>
                )}
                {tpl.wizard.map((f) => (
                  <Form.Item key={fieldKey(f)} name={fieldKey(f)} label={pick(f.label)} rules={[{ required: true }]}>
                    {f.kind === 'number' ? (
                      <InputNumber min={1} style={{ width: 160 }} />
                    ) : f.kind === 'text' ? (
                      <Input />
                    ) : (
                      <Input.TextArea autoSize={{ minRows: 3, maxRows: 10 }} />
                    )}
                  </Form.Item>
                ))}
                <Form.Item name="__name" label={t('ui.wf.name')}>
                  <Input />
                </Form.Item>
              </Form>

              {step === 2 && !run && (
                <Typography.Paragraph>{t('ui.wizardx.review', { name: form.getFieldValue('__name') })}</Typography.Paragraph>
              )}

              <Flex justify="space-between" style={{ marginTop: 8 }}>
                <Button
                  icon={<ArrowLeftOutlined />}
                  onClick={() => {
                    if (run) {
                      setRun(null);
                      setStep(0);
                    } else setStep(step - 1);
                  }}
                >
                  {run ? t('ui.wizardx.restart') : t('ui.common.back')}
                </Button>
                {step === 1 && (
                  <Button
                    type="primary"
                    icon={<ArrowRightOutlined />}
                    onClick={() =>
                      form
                        .validateFields()
                        .then(() => setStep(2))
                        .catch(() => {})
                    }
                  >
                    {t('ui.common.next')}
                  </Button>
                )}
                {step === 2 && !run && (
                  <Button type="primary" size="large" icon={<RocketOutlined />} loading={starting} onClick={start}>
                    {t('ui.wizard.start')}
                  </Button>
                )}
                {run && (
                  <Space>
                    <Button icon={<ApartmentOutlined />} onClick={() => nav(`/workflows/${run.workflowId}`)}>
                      {t('ui.wizard.openCanvas')}
                    </Button>
                    <Button icon={<UnorderedListOutlined />} onClick={() => nav(`/works/${run.taskId}`)}>
                      {t('ui.wizardx.goTasks')}
                    </Button>
                  </Space>
                )}
              </Flex>
            </div>
          </Col>
          <Col xs={24} lg={10}>
            {run ? (
              <Flex vertical gap={14} className="rise">
                <TaskProgressCard taskId={run.taskId} />
                <NodeSteps taskId={run.taskId} />
              </Flex>
            ) : (
              <div className="paper-card rise rise-1" style={{ padding: 20 }}>
                <div className="eyebrow" style={{ marginBottom: 10 }}>
                  {t('ui.wizardx.modules')}
                </div>
                <Space wrap>
                  {tpl.modules.map((m) => (
                    <Tag key={m} color={MODULE_COLOR[m]} variant="filled">
                      {t(`nav.${m}`)}
                    </Tag>
                  ))}
                </Space>
                <PlannedSteps graph={tpl.graph} />
              </div>
            )}
          </Col>
        </Row>
      )}
    </div>
  );
}

function orderedNodes(graph: WorkflowGraph) {
  const order = topoSort(graph) ?? graph.nodes.map((n) => n.id);
  return order.map((id) => graph.nodes.find((n) => n.id === id)!).filter((n) => n && !n.type.startsWith('input.'));
}

function PlannedSteps({ graph }: { graph: WorkflowGraph }) {
  const nodes = useMemo(() => orderedNodes(graph), [graph]);
  return (
    <Steps
      orientation="vertical"
      size="small"
      current={-1}
      style={{ marginTop: 16 }}
      items={nodes.map((n) => ({
        title: NODE_TYPE_MAP[n.type] ? pick(NODE_TYPE_MAP[n.type].title) : n.type,
        content: NODE_TYPE_MAP[n.type] ? <span style={{ fontSize: 12 }}>{pick(NODE_TYPE_MAP[n.type].description)}</span> : undefined,
      }))}
    />
  );
}

const STEP_STATUS: Record<string, 'wait' | 'process' | 'finish' | 'error'> = {
  pending: 'wait',
  running: 'process',
  succeeded: 'finish',
  failed: 'error',
  skipped: 'wait',
  cancelled: 'wait',
};

function NodeSteps({ taskId }: { taskId: string }) {
  const { t } = useTranslation();
  const { data: task } = useTask(taskId);
  if (!task) return null;
  const nodes = orderedNodes(task.graph);
  return (
    <div className="paper-card" style={{ padding: 20 }}>
      <div className="eyebrow" style={{ marginBottom: 12 }}>
        {t('ui.tasks.nodes')}
      </div>
      <Steps
        orientation="vertical"
        size="small"
        items={nodes.map((n) => {
          const st = task.nodeStates[n.id];
          const spec = NODE_TYPE_MAP[n.type];
          return {
            title: spec ? pick(spec.title) : n.type,
            status: STEP_STATUS[st?.status ?? 'pending'],
            content:
              st?.status === 'running' ? (
                <div style={{ minWidth: 200 }}>
                  <Progress percent={Math.round((st.progress ?? 0) * 100)} size="small" />
                  {st.message && (
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {st.message}
                    </Typography.Text>
                  )}
                </div>
              ) : st?.status === 'failed' ? (
                <Typography.Text type="danger" style={{ fontSize: 12 }}>
                  {st.error}
                </Typography.Text>
              ) : (
                <span style={{ fontSize: 12 }}>{t(`status.${st?.status ?? 'pending'}`)}</span>
              ),
          };
        })}
      />
      {task.status === 'succeeded' && <Result status="success" title={t('ui.status.succeeded')} style={{ padding: '12px 0 0' }} />}
    </div>
  );
}
