import { useEffect, useState } from 'react';
import {
  Alert,
  App as AntApp,
  Button,
  Card,
  Col,
  Descriptions,
  Divider,
  Flex,
  Form,
  Input,
  Result,
  Row,
  Space,
  Steps,
  Switch,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import {
  CloudOutlined,
  RocketOutlined,
  SaveOutlined,
  BellOutlined,
  RobotOutlined,
  DatabaseOutlined,
  UserOutlined,
  ApiOutlined,
  TeamOutlined,
  SkinOutlined,
  SunOutlined,
  MoonOutlined,
  CheckOutlined,
  SoundOutlined,
} from '@ant-design/icons';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import ModelDeployments from './ModelDeployments';
import { ExternalAgentsTab } from '../components/manage/ExternalAgents';
import { ExternalServicesTab } from '../components/manage/ExternalServices';
import { useSaasStatus } from '../components/manage/saasStatus';
import { settingsPatch } from '../lib/settingsPatch';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api } from '../lib/api';
import { useCognitoAccounts, useMe, useSystem } from '../lib/hooks';
import { PageHead } from '../components/PageHead';
import { useAppearance } from '../lib/AppearanceProvider';
import { ChangePasswordModal } from '../components/ChangePasswordModal';
import { SettingsUsers } from '../components/manage/SettingsUsers';
import { fromNow } from '../components/manage/util';
import { CloudTab } from '../components/manage/CloudTab';
import { AgentsTab } from '../components/manage/AgentsTab';
import { ModelCacheTab } from '../components/manage/ModelCacheTab';
import { AudioPluginsTab, useAudioPlugins } from '../components/manage/AudioPlugins';

const toEnvList = (env: Record<string, string> = {}) => Object.entries(env).map(([key, value]) => ({ key, value }));

function PasteJson({ placeholder, onParsed }: { placeholder: string; onParsed(o: any): boolean }) {
  const { t } = useTranslation();
  const { message } = AntApp.useApp();
  const [v, setV] = useState('');
  return (
    <Flex gap={8} align="flex-start">
      <Input.TextArea
        value={v}
        onChange={(e) => setV(e.target.value)}
        placeholder={placeholder}
        autoSize={{ minRows: 2, maxRows: 6 }}
        className="mono"
      />
      <Button
        onClick={() => {
          try {
            if (onParsed(JSON.parse(v))) {
              message.success(t('ui.mg.parseOk'));
              setV('');
              return;
            }
          } catch {
            /* fallthrough */
          }
          message.error(t('ui.mg.parseFail'));
        }}
      >
        {t('ui.mg.parse')}
      </Button>
    </Flex>
  );
}

function NotifyTab({ form }: { form: any }) {
  const { t } = useTranslation();
  const { data: sys } = useSystem();
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied');
  const ns = sys?.notifications;
  const steps = t('ui.mg.deploySteps', { returnObjects: true }) as string[];
  return (
    <Row gutter={24}>
      <Col xs={24} lg={14}>
        <Alert type="info" showIcon title={t('ui.settings.notifHint')} style={{ marginBottom: 16 }} />
        <Steps
          orientation="vertical"
          size="small"
          current={-1}
          items={steps.map((s) => ({
            title: (
              <span className="mono" style={{ fontSize: 12 }}>
                {s}
              </span>
            ),
          }))}
        />
        <Form.Item name={['notifications', 'enabled']} label={t('ui.settings.notifEnabled')} valuePropName="checked">
          <Switch />
        </Form.Item>
        <PasteJson
          placeholder='{"success_topic_arn":"arn:aws:sns:...","error_topic_arn":"arn:aws:sns:...","queue_url":"https://sqs..."}'
          onParsed={(o) => {
            if (!o.queue_url) return false;
            form.setFieldValue(['notifications', 'queueUrl'], o.queue_url);
            if (o.success_topic_arn) form.setFieldValue(['notifications', 'successTopicArn'], o.success_topic_arn);
            if (o.error_topic_arn) form.setFieldValue(['notifications', 'errorTopicArn'], o.error_topic_arn);
            form.setFieldValue(['notifications', 'enabled'], true);
            return true;
          }}
        />
        <Divider />
        <Form.Item name={['notifications', 'queueUrl']} label={t('ui.settings.queueUrl')}>
          <Input className="mono" />
        </Form.Item>
        <Form.Item name={['notifications', 'successTopicArn']} label={t('ui.settings.successTopic')}>
          <Input className="mono" />
        </Form.Item>
        <Form.Item name={['notifications', 'errorTopicArn']} label={t('ui.settings.errorTopic')}>
          <Input className="mono" />
        </Form.Item>
      </Col>
      <Col xs={24} lg={10}>
        <Card size="small" title={t('ui.mg.live')}>
          <Descriptions
            size="small"
            column={1}
            items={[
              {
                key: 's',
                label: t('ui.mg.status'),
                children: ns?.running && ns.enabled ? <Tag color="success">{t('ui.mg.running')}</Tag> : <Tag>{t('ui.mg.stopped')}</Tag>,
              },
              { key: 'p', label: t('ui.mg.lastPoll'), children: ns?.lastPollAt ? fromNow(ns.lastPollAt) : '—' },
              { key: 'r', label: t('ui.mg.received'), children: ns?.received ?? 0 },
              ...(ns?.lastError
                ? [{ key: 'e', label: 'error', children: <Typography.Text type="danger">{ns.lastError}</Typography.Text> }]
                : []),
            ]}
          />
        </Card>
        <Card size="small" title={t('ui.settings.browserNotif')} style={{ marginTop: 16 }}>
          <Form.Item name={['notifications', 'browser']} valuePropName="checked" style={{ marginBottom: 8 }}>
            <Switch />
          </Form.Item>
          <Space>
            <span>{t('ui.mg.permission')}:</span>
            <Tag>{perm}</Tag>
            {perm === 'default' && (
              <Button size="small" onClick={() => Notification.requestPermission().then(setPerm)}>
                {t('ui.mg.request')}
              </Button>
            )}
          </Space>
        </Card>
      </Col>
    </Row>
  );
}

function AccountTab() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { message } = AntApp.useApp();
  const { data: me } = useMe();
  const [name, setName] = useState(me?.displayName ?? '');
  const [pw, setPw] = useState(false);
  const cognitoAccounts = useCognitoAccounts();
  const [syncedName, setSyncedName] = useState(me?.displayName);
  if (syncedName !== me?.displayName) {
    setSyncedName(me?.displayName);
    setName(me?.displayName ?? '');
  }
  return (
    <div style={{ maxWidth: 480 }}>
      <Descriptions
        column={1}
        size="small"
        items={[
          { key: 'u', label: t('ui.auth.username'), children: me?.username },
          { key: 'r', label: t('ui.settings.role'), children: t(`settings.${me?.role ?? 'user'}`) },
          { key: 'c', label: t('ui.mg.createdAt'), children: me ? dayjs(me.createdAt).format('YYYY-MM-DD') : '' },
        ]}
      />
      <div style={{ marginTop: 16, marginBottom: 16 }}>
        <div style={{ marginBottom: 6 }}>{t('ui.auth.displayName')}</div>
        <Space.Compact style={{ width: '100%' }}>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          <Button
            type="primary"
            onClick={() =>
              api('/api/auth/profile', { method: 'PATCH', body: { displayName: name } }).then(() => {
                message.success(t('ui.mg.profileSaved'));
                qc.invalidateQueries({ queryKey: ['me'] });
              })
            }
          >
            {t('ui.common.save')}
          </Button>
        </Space.Compact>
      </div>
      {cognitoAccounts ? (
        <Typography.Text type="secondary">{t('ui.auth.passwordInCognito')}</Typography.Text>
      ) : (
        <>
          <Button onClick={() => setPw(true)}>{t('ui.auth.changePassword')}</Button>
          <ChangePasswordModal open={pw} onClose={() => setPw(false)} />
        </>
      )}
    </div>
  );
}

export default function Settings() {
  const { t, i18n } = useTranslation();
  const { data: saas } = useSaasStatus();
  const { appearance, setAppearance } = useAppearance();
  const qc = useQueryClient();
  const { message } = AntApp.useApp();
  const { data: me } = useMe();
  const [form] = Form.useForm();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const tab =
    location.pathname === '/settings/deployments'
      ? 'deployments'
      : ['cloud', 'notify', 'models', 'agents', 'appearance', 'external', 'saas', 'plugins', 'account', 'users'].includes(
            params.get('tab') ?? '',
          )
        ? params.get('tab')!
        : 'cloud';
  const setTab = (value: string) => {
    if (value === 'deployments') navigate('/settings/deployments');
    else if (location.pathname !== '/settings') navigate(`/settings?tab=${value}`);
    else setParams({ tab: value }, { replace: true });
  };
  const [saving, setSaving] = useState(false);
  const isAdmin = me?.role === 'admin';
  const { data: audioPlugins } = useAudioPlugins(isAdmin);
  const { data } = useQuery({
    queryKey: ['settings'],
    enabled: isAdmin,
    queryFn: () => api<{ settings: any }>('/api/settings').then((r) => r.settings),
  });
  useEffect(() => {
    if (data) form.setFieldsValue({ ...data, agents: (data.agents ?? []).map((a: any) => ({ ...a, envList: toEnvList(a.env) })) });
  }, [data, form]);

  if (me && !isAdmin) return <Result status="403" title="403" subTitle={t('ui.mg.forbidden')} />;

  async function save() {
    const values = await form
      .validateFields()
      .then(() => form.getFieldsValue(true))
      .catch(() => null);
    if (!values) return;
    const body = settingsPatch(tab as 'cloud' | 'notify' | 'agents', values);
    setSaving(true);
    try {
      const r = await api<{ settings: any }>('/api/settings', { method: 'PUT', body });
      qc.setQueryData(['settings'], r.settings);
      qc.invalidateQueries({ queryKey: ['system'] });
      message.success(t('ui.settings.saveOk'));
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const formTabs = ['cloud', 'notify', 'agents'];
  return (
    <div className="settings-page">
      <PageHead
        section={t('ui.refine.settings')}
        sub={
          tab === 'deployments'
            ? t('ui.cloudmanage.deploymentsSub')
            : tab === 'cloud'
              ? t('ui.cloudmanage.resourcesSub')
              : tab === 'saas'
                ? i18n.language === 'en'
                  ? 'Third-party generation services: keys from environment variables, catalog prices.'
                  : '第三方生成服务：Key 来自环境变量，按目录价计费。'
                : tab === 'plugins'
                  ? t('ui.aplug.sub')
                  : tab === 'external'
                    ? t('ui.ext.title')
                    : t(
                        `refine.${({ notify: 'notifySub', agents: 'agentsSub', models: 'modelsSub', account: 'accountSub', users: 'usersSub', appearance: 'appearanceSub' } as Record<string, string>)[tab]}`,
                      )
        }
        title={t('ui.settings.title')}
        extra={
          formTabs.includes(tab) && (
            <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={save}>
              {t('ui.common.save')}
            </Button>
          )
        }
      />
      <div className="settings-form">
        <Form component={false} form={form} layout="vertical" requiredMark={false}>
          <Tabs
            className="settings-navigation"
            tabPlacement="top"
            activeKey={tab}
            onChange={setTab}
            items={[
              {
                key: 'cloud',
                label: (
                  <span>
                    <CloudOutlined /> {t('ui.cloudmanage.resourcesNav')}
                  </span>
                ),
                children: <CloudTab form={form} autoDiscover={!!data && !data.aws?.bucket} hfDetected={!!data?.hfTokenFileDetected} />,
                forceRender: true,
              },
              {
                key: 'deployments',
                icon: <RocketOutlined />,
                label: t('ui.nav.deployments'),
                children: tab === 'deployments' ? <ModelDeployments embedded /> : null,
              },
              {
                key: 'notify',
                icon: <BellOutlined />,
                label: t('ui.settings.notifications'),
                children: <NotifyTab form={form} />,
                forceRender: true,
              },
              { key: 'models', icon: <DatabaseOutlined />, label: t('ui.mg.modelCache'), children: <ModelCacheTab /> },
              {
                key: 'agents',
                icon: <RobotOutlined />,
                label: t('ui.settings.agents'),
                children: <AgentsTab form={form} />,
                forceRender: true,
              },
              {
                key: 'appearance',
                icon: <SkinOutlined />,
                label: t('ui.refine.appearance'),
                children: (
                  <section className="appearance-settings">
                    <h2>{t('ui.refine.appearance')}</h2>
                    <p>{t('ui.refine.appearanceSub')}</p>
                    <div className="appearance-options">
                      {(['paper', 'cinematic'] as const).map((mode) => (
                        <button
                          type="button"
                          key={mode}
                          className={`appearance-option is-${mode}${appearance === mode ? ' is-selected' : ''}`}
                          aria-pressed={appearance === mode}
                          onClick={() => setAppearance(mode)}
                        >
                          <span className="appearance-option-icon">{mode === 'paper' ? <SunOutlined /> : <MoonOutlined />}</span>
                          <strong>{t(mode === 'paper' ? 'design.paperTheme' : 'design.cinematicTheme')}</strong>
                          <p>{t(mode === 'paper' ? 'refine.paperDesc' : 'refine.darkDesc')}</p>
                          <span>
                            {appearance === mode && (
                              <>
                                <CheckOutlined /> {t('ui.refine.selected')}
                              </>
                            )}
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>
                ),
              },
              { key: 'external', icon: <ApiOutlined />, label: t('ui.ext.title'), children: <ExternalAgentsTab /> },
              ...(saas
                ? [
                    {
                      key: 'saas',
                      icon: <CloudOutlined />,
                      label: i18n.language === 'en' ? 'External services' : '外部服务',
                      children: <ExternalServicesTab />,
                    },
                  ]
                : []),
              ...(audioPlugins
                ? [{ key: 'plugins', icon: <SoundOutlined />, label: t('ui.aplug.title'), children: <AudioPluginsTab /> }]
                : []),
              { key: 'account', icon: <UserOutlined />, label: t('ui.settings.account'), children: <AccountTab /> },
              { key: 'users', icon: <TeamOutlined />, label: t('ui.settings.users'), children: <SettingsUsers /> },
            ]}
          />
        </Form>
      </div>
    </div>
  );
}
