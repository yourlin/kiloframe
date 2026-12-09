import { useState } from 'react';
import {
  App as AntApp,
  AutoComplete,
  Button,
  Card,
  Col,
  Collapse,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Space,
  Tag,
  Typography,
  type FormInstance,
} from 'antd';
import { CheckCircleFilled, MinusCircleOutlined, CloudServerOutlined, ToolOutlined, ArrowRightOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { api } from '../../lib/api';
import { useCloudJobs } from '../../lib/cloudManagement';
import { AwsDiscover } from './AwsDiscover';
import { JobProgress } from './JobProgress';
import '../../i18n/cloud';
import '../../i18n/cloudManagement';

/** Shared AWS identity and resources, independent of model deployment. */
export function CloudTab({ form, autoDiscover, hfDetected }: { form: FormInstance; autoDiscover: boolean; hfDetected?: boolean }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { message } = AntApp.useApp();
  const [profiles, setProfiles] = useState<string[]>([]);
  const { data: jobs = [] } = useCloudJobs();
  const bucket = Form.useWatch(['aws', 'bucket'], { form, preserve: true });
  // Cloud: the deployment's main bucket, read-only (the server ignores a sent one)
  const bucketManaged = !!Form.useWatch('bucketManaged', { form, preserve: true });
  const roleArn = Form.useWatch(['aws', 'roleArn'], { form, preserve: true });
  const queueUrl = Form.useWatch(['notifications', 'queueUrl'], { form, preserve: true });
  // Cloud: role and notifications come from the deployment stack; there is nothing to prepare here
  const infraManaged = !!Form.useWatch('infraManaged', { form, preserve: true });
  const prepared = infraManaged || (!!bucket && !!roleArn && !!queueUrl);
  const prepareJob = jobs.find((job) => job.kind === 'prepare');
  async function run(fn: () => Promise<unknown>) {
    try {
      await fn();
    } catch (error) {
      message.error((error as Error).message);
    }
  }
  const check = (ok: boolean) =>
    ok ? (
      <Tag color="success" icon={<CheckCircleFilled />}>
        {t('ui.cs.ready')}
      </Tag>
    ) : (
      <Tag icon={<MinusCircleOutlined />}>{t('ui.cs.missing')}</Tag>
    );
  const stackTag = (
    <Tag color="success" icon={<CheckCircleFilled />}>
      {t('ui.cs.stackManaged')}
    </Tag>
  );
  return (
    <div className="aws-resource-settings">
      {/* Step 1 */}
      <Card size="small" title={t('ui.cloudmanage.account')}>
        <Typography.Paragraph type="secondary" style={{ marginTop: -4 }}>
          {t('ui.cs.step1Desc')}
        </Typography.Paragraph>
        <AwsDiscover form={form} autoRun={autoDiscover} onProfiles={setProfiles} />
        <Row gutter={16}>
          <Col xs={24} md={12}>
            <Form.Item name={['aws', 'region']} label={t('ui.settings.region')}>
              <Input />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name={['aws', 'profile']} label={t('ui.settings.profile')}>
              <AutoComplete allowClear options={profiles.map((p) => ({ value: p }))} placeholder="default" />
            </Form.Item>
          </Col>
        </Row>
      </Card>

      {/* Step 2 */}
      <Card
        size="small"
        style={{ marginTop: 16 }}
        title={t('ui.cloudmanage.infrastructure')}
        extra={
          infraManaged ? undefined : (
            <Button
              type={prepared ? 'default' : 'primary'}
              icon={<ToolOutlined />}
              loading={prepareJob?.status === 'running'}
              onClick={() =>
                Modal.confirm({
                  title: t('ui.cs.prepare'),
                  content: t('ui.cs.prepareConfirm'),
                  okText: t('ui.common.confirm'),
                  onOk: () =>
                    run(() =>
                      api('/api/deploy/prepare', { method: 'POST' }).then(() => qc.invalidateQueries({ queryKey: ['deployJobs'] })),
                    ),
                })
              }
            >
              {prepared ? t('ui.cs.prepareAgain') : t('ui.cs.prepare')}
            </Button>
          )
        }
      >
        <Typography.Paragraph type="secondary" style={{ marginTop: -4 }}>
          {t(infraManaged ? 'ui.cs.step2DescCloud' : 'ui.cs.step2Desc')}
        </Typography.Paragraph>
        <Space size="large" wrap>
          <span>
            {t('ui.cs.bucket')} {check(!!bucket)} <span className="mono">{bucket}</span>
          </span>
          <span>
            {t('ui.cs.role')} {infraManaged ? stackTag : check(!!roleArn)}
          </span>
          <span>
            {t('ui.cs.notify')} {infraManaged ? stackTag : check(!!queueUrl)}
          </span>
        </Space>
        {prepareJob && !infraManaged && <JobProgress job={prepareJob} compact={prepareJob.status === 'succeeded'} />}
      </Card>

      {/* Execution and model resources: concurrency limit, Hugging Face token (shared by all modules) */}
      <Card size="small" title={t('ui.cloudmanage.execution')} style={{ marginTop: 16 }}>
        <Row gutter={20}>
          <Col xs={24} md={8}>
            <Form.Item name={['aws', 'maxConcurrentInvocations']} label={t('ui.settings.concurrency')}>
              <InputNumber min={1} max={64} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item name="maxConcurrentTasks" label={t('ui.settings.maxTasks')}>
              <InputNumber min={1} max={32} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item name="hfToken" label={t('ui.settings.hfToken')} extra={hfDetected ? t('ui.settings.hfDetected') : undefined}>
              <Input.Password autoComplete="off" visibilityToggle={false} />
            </Form.Item>
          </Col>
        </Row>
      </Card>

      {/* Advanced */}
      <Collapse
        style={{ marginTop: 16 }}
        items={[
          {
            key: 'adv',
            label: (
              <Space>
                <CloudServerOutlined />
                {t('ui.cloudmanage.infrastructureConfig')}
              </Space>
            ),
            forceRender: true,
            children: (
              <Row gutter={16}>
                <Col xs={24} md={12}>
                  <Form.Item
                    name={['aws', 'bucket']}
                    label={t('ui.settings.bucket')}
                    extra={bucketManaged ? t('ui.settings.bucketManaged') : undefined}
                  >
                    <Input disabled={bucketManaged} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name={['aws', 'roleArn']} label={t('ui.cs.role')}>
                    <Input />
                  </Form.Item>
                </Col>
                <Col xs={24}>
                  <Typography.Text type="secondary">{t('ui.mg.manualKeys')}</Typography.Text>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name={['aws', 'accessKeyId']} label={t('ui.settings.accessKey')}>
                    <Input.Password autoComplete="off" visibilityToggle={false} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name={['aws', 'secretAccessKey']} label={t('ui.settings.secretKey')}>
                    <Input.Password autoComplete="off" visibilityToggle={false} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name={['aws', 'sessionToken']} label={t('ui.settings.sessionToken')}>
                    <Input.Password autoComplete="off" visibilityToggle={false} />
                  </Form.Item>
                </Col>
              </Row>
            ),
          },
        ]}
      />

      <div className="cloud-page-handoff">
        <p>{t('ui.cloudmanage.handoff')}</p>
        <Button icon={<ArrowRightOutlined />} onClick={() => navigate('/settings/deployments')}>
          {t('ui.cloudmanage.openDeployments')}
        </Button>
      </div>
    </div>
  );
}
