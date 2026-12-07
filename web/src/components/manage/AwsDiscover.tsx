import { useEffect, useRef, useState } from 'react';
import { Alert, App as AntApp, Button, Descriptions, Space, Tag, Typography } from 'antd';
import { CheckCircleFilled, RadarChartOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { FormInstance } from 'antd';
import { api } from '../../lib/api';
import { registerStrings } from '../../lib/i18n';

registerStrings({
  zh: {
    disc: {
      button: '自动检测本机 AWS 配置',
      running: '正在检测…',
      applied: '已根据本机环境填入，请检查后点击右上角「保存」',
      title: '检测结果',
      identity: '调用身份',
      source: '凭证来源',
      region: '区域',
      bucket: 'S3 桶',
      endpoints: 'Endpoint',
      queue: '通知队列',
      none: '未发现',
      fromEndpoint: '来自 Endpoint 输出路径',
      sagemakerDefault: 'SageMaker 默认桶',
      noEndpoints: '尚未发现已部署的异步 Endpoint（按 sagemaker/README.md 部署后再次检测即可自动填入）',
      readOnly: '仅调用只读接口（STS / List / Describe），不会复制或保存任何访问密钥；凭证始终由本机默认凭证链提供。',
      sources: {
        env: '环境变量',
        'default-chain': '默认凭证链（~/.aws/credentials 或 IAM Role）',
        'container-role': '容器 IAM Role',
        'web-identity': 'Web Identity',
      },
      failed: '检测失败',
      apply: '重新填入',
    },
  },
  en: {
    disc: {
      button: 'Auto-detect local AWS setup',
      running: 'Detecting…',
      applied: 'Filled from your local environment — review and click Save',
      title: 'Detected',
      identity: 'Identity',
      source: 'Credential source',
      region: 'Region',
      bucket: 'S3 bucket',
      endpoints: 'Endpoints',
      queue: 'Notification queue',
      none: 'Not found',
      fromEndpoint: 'from endpoint output path',
      sagemakerDefault: 'SageMaker default bucket',
      noEndpoints: 'No async endpoints found yet (deploy per sagemaker/README.md, then detect again)',
      readOnly:
        'Read-only calls only (STS / List / Describe). No access keys are copied or stored; credentials always come from the local default chain.',
      sources: {
        env: 'Environment variables',
        'default-chain': 'Default chain (~/.aws/credentials or IAM role)',
        'container-role': 'Container IAM role',
        'web-identity': 'Web identity',
      },
      failed: 'Detection failed',
      apply: 'Fill again',
    },
  },
});

export interface Discovery {
  ok: boolean;
  error?: string;
  hint?: string;
  profiles: string[];
  profile: string;
  credentialSource: string;
  region: string;
  identity?: { account: string; arn: string };
  bucket?: string;
  bucketSource?: 'endpoint' | 'sagemaker-default';
  endpoints: { module: string; name: string; status: string; bucket: string; prefix: string; instanceType?: string }[];
  modules: Record<string, { name: string; status: string; bucket: string; prefix: string; instanceType?: string } | undefined>;
  notifications?: { queueUrl?: string; successTopicArn?: string; errorTopicArn?: string };
}

/** Write discovery results into the settings form (without overwriting manually entered access keys) */
function applyToForm(form: FormInstance, d: Discovery) {
  form.setFieldValue(['aws', 'region'], d.region);
  form.setFieldValue(['aws', 'profile'], d.profile || '');
  if (d.bucket && !form.getFieldValue('bucketManaged')) form.setFieldValue(['aws', 'bucket'], d.bucket);
  const n = d.notifications;
  if (n?.queueUrl) {
    form.setFieldValue(['notifications', 'queueUrl'], n.queueUrl);
    form.setFieldValue(['notifications', 'enabled'], true);
  }
  if (n?.successTopicArn) form.setFieldValue(['notifications', 'successTopicArn'], n.successTopicArn);
  if (n?.errorTopicArn) form.setFieldValue(['notifications', 'errorTopicArn'], n.errorTopicArn);
}

/**
 * "Auto-detect": using local AK/SK, a profile (including SSO) or an IAM role, discover region, identity, S3 bucket,
 * the three modules' async endpoints and notification queues, and fill the form. With autoRun=true it runs once when nothing is configured.
 */
export function AwsDiscover({ form, autoRun, onProfiles }: { form: FormInstance; autoRun: boolean; onProfiles(p: string[]): void }) {
  const { t } = useTranslation();
  const { message } = AntApp.useApp();
  const [loading, setLoading] = useState(false);
  const [d, setD] = useState<Discovery | null>(null);
  const ran = useRef(false);

  async function run(silent = false) {
    setLoading(true);
    try {
      const profile = form.getFieldValue(['aws', 'profile']) || undefined;
      const r = await api<Discovery>('/api/settings/aws-discover', { body: { profile } });
      setD(r);
      onProfiles(r.profiles);
      if (r.ok) {
        applyToForm(form, r);
        if (!silent) message.success(t('ui.disc.applied'));
      }
    } catch (e) {
      setD({
        ok: false,
        error: (e as Error).message,
        profiles: [],
        profile: '',
        credentialSource: '',
        region: '',
        endpoints: [],
        modules: {},
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (autoRun && !ran.current) {
      ran.current = true;
      void run(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun]);

  const srcLabel = (s: string) => (s.startsWith('profile:') ? `Profile ${s.slice(8)}` : t(`disc.sources.${s}`, { defaultValue: s }));
  return (
    <div style={{ marginBottom: 16 }}>
      <Space wrap>
        <Button type="primary" ghost icon={<RadarChartOutlined />} loading={loading} onClick={() => run()}>
          {loading ? t('ui.disc.running') : t('ui.disc.button')}
        </Button>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {t('ui.disc.readOnly')}
        </Typography.Text>
      </Space>
      {d && !d.ok && (
        <Alert
          style={{ marginTop: 12 }}
          type="error"
          showIcon
          title={t('ui.disc.failed')}
          description={
            <>
              {d.error}
              {d.hint && <div>{d.hint}</div>}
            </>
          }
        />
      )}
      {d?.ok && (
        <Alert
          style={{ marginTop: 12 }}
          type="success"
          icon={<CheckCircleFilled />}
          showIcon
          title={t('ui.disc.title')}
          description={
            <>
              <Descriptions
                size="small"
                column={{ xs: 1, md: 2 }}
                style={{ marginTop: 6 }}
                items={[
                  { key: 'id', label: t('ui.disc.identity'), children: <span className="mono">{d.identity?.arn}</span> },
                  { key: 'src', label: t('ui.disc.source'), children: srcLabel(d.credentialSource) },
                  { key: 'region', label: t('ui.disc.region'), children: d.region },
                  {
                    key: 'bucket',
                    label: t('ui.disc.bucket'),
                    children: d.bucket ? (
                      <>
                        {d.bucket}{' '}
                        <Tag variant="filled">
                          {d.bucketSource === 'endpoint' ? t('ui.disc.fromEndpoint') : t('ui.disc.sagemakerDefault')}
                        </Tag>
                      </>
                    ) : (
                      t('ui.disc.none')
                    ),
                  },
                  { key: 'q', label: t('ui.disc.queue'), span: 2, children: d.notifications?.queueUrl ?? t('ui.disc.none') },
                ]}
              />
              {d.hint && (
                <Typography.Paragraph type="warning" style={{ margin: '6px 0 0' }}>
                  {d.hint}
                </Typography.Paragraph>
              )}
            </>
          }
        />
      )}
    </div>
  );
}
