import { useEffect, useRef, useState } from 'react';
import { Alert, App as AntApp, Badge, Button, Form, Result, Skeleton } from 'antd';
import { CheckCircleOutlined, CloudOutlined, SyncOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useMe } from '../lib/hooks';
import { settingsPatch } from '../lib/settingsPatch';
import { PageHead } from '../components/PageHead';
import { ModelDeploymentPanel } from '../components/manage/ModelDeploymentPanel';
import '../i18n/cloudManagement';
import { registerStrings } from '../lib/i18n';

registerStrings({
  zh: { dpx: { auto: '修改后自动保存', saving: '保存中…', saved: '已自动保存' } },
  en: { dpx: { auto: 'Changes save automatically', saving: 'Saving…', saved: 'All changes saved' } },
});

/** Studio-wide model lifecycle, separate from AWS account and base resources. */
export default function ModelDeployments({ embedded = false }: { embedded?: boolean }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { message } = AntApp.useApp();
  const { data: me } = useMe();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  // Autosave on change (same as the canvas): save this page's inference config after 0.8 s idle
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['settings'],
    enabled: me?.role === 'admin',
    queryFn: () => api<{ settings: any }>('/api/settings').then((result) => result.settings),
  });
  useEffect(() => {
    if (data) form.setFieldsValue(data);
  }, [data, form]);
  if (me && me.role !== 'admin') return <Result status="403" title="403" />;
  if (error)
    return (
      <Result
        status="error"
        title={t('ui.cloudmanage.loadFailed')}
        extra={<Button onClick={() => refetch()}>{t('ui.common.retry')}</Button>}
      />
    );
  // Cloud: the stack provides the base resources, and models are deployed from a local studio then adopted here
  const infraManaged = !!data?.infraManaged;
  const prepared = infraManaged || (!!data?.aws?.bucket && !!data?.aws?.roleArn && !!data?.notifications?.queueUrl);
  async function save() {
    const values = await form
      .validateFields()
      .then(() => form.getFieldsValue(true))
      .catch(() => null);
    if (!values) return;
    setSaving(true);
    try {
      const result = await api<{ settings: any }>('/api/settings', { method: 'PUT', body: settingsPatch('models', values) });
      qc.setQueryData(['settings'], result.settings);
      qc.invalidateQueries({ queryKey: ['system'] });
      qc.invalidateQueries({ queryKey: ['deployStatus'] });
      setSavedAt(Date.now());
    } catch (error) {
      message.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const scheduleSave = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), 800);
  };
  const saveState = (
    <span className="dp-autosave" role="status">
      {saving ? <SyncOutlined spin /> : <CheckCircleOutlined />} {t(saving ? 'dpx.saving' : savedAt ? 'dpx.saved' : 'dpx.auto')}
    </span>
  );
  return (
    <div className="model-deployments-page">
      {embedded ? (
        <div className="deployment-settings-toolbar">
          {data ? (
            <div className="shared-cloud-context">
              <CloudOutlined />
              <span>{t('ui.cloudmanage.sharedResources')}</span>
              <code>{data.aws?.region}</code>
              <Badge status={prepared ? 'success' : 'warning'} text={t(prepared ? 'cloudManage.resourcesReady' : 'cs.missing')} />
              <Button type="text" onClick={() => nav('/settings?tab=cloud')}>
                {t('ui.cloudmanage.resourcesLink')}
              </Button>
            </div>
          ) : (
            <Skeleton.Input active size="small" />
          )}
          {saveState}
        </div>
      ) : (
        <PageHead title={t('ui.cloudmanage.deployments')} sub={t('ui.cloudmanage.deploymentsSub')} extra={saveState} />
      )}
      {isLoading || !data ? (
        <Skeleton active />
      ) : (
        <>
          {infraManaged && <Alert className="deployment-prerequisite" type="info" showIcon title={t('ui.cs.cloudDeployLocal')} />}
          {!prepared && (
            <Alert
              className="deployment-prerequisite"
              type="info"
              showIcon
              title={t('ui.cloudmanage.resourcesMissing')}
              description={t('ui.cloudmanage.resourcesMissingSub')}
              action={<Button onClick={() => nav('/settings?tab=cloud')}>{t('ui.cloudmanage.configureResources')}</Button>}
            />
          )}
          <Form form={form} layout="vertical" requiredMark={false} onValuesChange={scheduleSave}>
            <ModelDeploymentPanel form={form} prepared={prepared} deployable={!infraManaged} />
          </Form>
        </>
      )}
    </div>
  );
}
