import { Alert, Table, Tag, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import { useSaasStatus } from './saasStatus';

const KIND: Record<string, [string, string]> = { image: ['图片', 'Image'], video: ['视频', 'Video'], music: ['歌曲', 'Song'] };
const UNIT: Record<string, [string, string]> = {
  image: ['张', 'image'],
  clip: ['首', 'track'],
  second: ['秒', 's'],
  minute: ['分钟', 'min'],
};

/** Settings → External services: which vendors have a key (from the environment) and what each model costs */
export function ExternalServicesTab() {
  const { i18n } = useTranslation();
  const zh = i18n.language !== 'en';
  const { data } = useSaasStatus();
  if (!data) return null;
  const has = new Set(data.vendors.filter((v) => v.configured).map((v) => v.id));
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Typography.Title level={4} style={{ margin: 0 }}>
        {zh ? '外部服务' : 'External services'}
      </Typography.Title>
      <Alert
        type="info"
        showIcon
        title={
          zh
            ? 'Key 只从环境变量读取（启动 Studio 前设置），不保存、不显示、不进 Agent。选了外部服务的节点会把提示词和参考图发给对应服务商，按目录价计入项目成本，超过项目预算时不再提交。'
            : 'Keys are read from environment variables only (set them before starting Studio); they are never stored, shown, or given to the agent. A node set to an external service sends its prompt and reference images to that vendor; cost is charged at the catalog price, and nothing is submitted past the project budget.'
        }
      />
      <Table
        size="small"
        rowKey="id"
        pagination={false}
        dataSource={data.vendors}
        columns={[
          { title: zh ? '服务商' : 'Vendor', dataIndex: 'label' },
          {
            title: zh ? '环境变量' : 'Environment variable',
            dataIndex: 'env',
            render: (v: string) => <Typography.Text code>{v}</Typography.Text>,
          },
          {
            title: 'Key',
            render: (_: unknown, v) => (v.configured ? <Tag color="green">{v.hint}</Tag> : <Tag>{zh ? '未配置' : 'Not set'}</Tag>),
          },
          { title: zh ? '接口地址' : 'Base URL', dataIndex: 'baseUrl', render: (v: string | null) => v ?? (zh ? '默认' : 'Default') },
          { title: zh ? '模型数' : 'Models', dataIndex: 'models' },
        ]}
      />
      <Table
        size="small"
        rowKey="id"
        pagination={{ pageSize: 30, hideOnSinglePage: true }}
        dataSource={data.models}
        columns={[
          { title: zh ? '类型' : 'Kind', dataIndex: 'kind', render: (k: string) => KIND[k]?.[zh ? 0 : 1] ?? k },
          { title: zh ? '模型' : 'Model', dataIndex: 'label' },
          { title: zh ? '服务商' : 'Vendor', dataIndex: 'vendor' },
          {
            title: zh ? '目录价' : 'Catalog price',
            dataIndex: 'price',
            render: (p: { unit: string; usd: number }) => `$${p.usd}/${UNIT[p.unit]?.[zh ? 0 : 1] ?? p.unit}`,
          },
          {
            title: zh ? '可用' : 'Usable',
            render: (_: unknown, m) => (has.has(m.provider) ? <Tag color="green">✓</Tag> : <Tag>{zh ? '缺 Key' : 'No key'}</Tag>),
          },
          { title: zh ? '说明' : 'Notes', dataIndex: 'notes', ellipsis: true },
        ]}
      />
    </section>
  );
}
