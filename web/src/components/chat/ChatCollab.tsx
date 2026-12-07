import { useRef, useState } from 'react';
import { App as AntApp, Button, InputNumber, Popover, Segmented, Select, Space, Tooltip, Typography } from 'antd';
import { DollarOutlined, UploadOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Chat } from '../../lib/api';
import { registerStrings } from '../../lib/i18n';

registerStrings({
  zh: {
    collab: {
      auto: '自动',
      manual: '手动',
      modeHint:
        '会产生费用的操作（生成图像 / 视频 / 歌曲、运行工作流）始终先弹窗请你批准，并显示费用估算。自动：搭画布、套模板等不花钱的操作直接做；手动：这些也逐个确认。',
      director: '导演角色',
      noDirector: '不使用导演角色',
      import: '导入 .md 导演角色…',
      imported: '已导入导演角色「{{name}}」',
      directorHint: '导入你的导演方法论 / 提示词模板（Markdown），Agent 写分镜和提示词时会遵循它',
      cost: '成本',
      spent: '本项目估算花费',
      budget: '预算（美元）',
      budgetHint: '累计估算超过预算时提醒一次。估算 = 实例单价 × 占用时长，以 AWS 账单为准。',
      save: '保存',
      none: '未设置',
    },
  },
  en: {
    collab: {
      auto: 'Auto',
      manual: 'Manual',
      modeHint:
        'Anything that costs money (generating images / videos / songs, running workflows) always asks for your approval first, with a cost estimate. Auto: free steps such as building the canvas run directly; Manual: those are confirmed one by one too.',
      director: 'Director',
      noDirector: 'No director role',
      import: 'Import .md director…',
      imported: 'Imported director “{{name}}”',
      directorHint: 'Import your directing method / prompt templates (Markdown); the agent follows it for shots and prompts',
      cost: 'Cost',
      spent: 'Estimated spend in this project',
      budget: 'Budget (USD)',
      budgetHint:
        'You get one alert when the estimate passes the budget. Estimate = instance price × time used; your AWS bill is authoritative.',
      save: 'Save',
      none: 'Not set',
    },
  },
});

interface Director {
  slug: string;
  name: string;
  description: string;
}

/** Chat header: collaboration mode (auto / manual), director role, project cost and budget */
export function ChatCollab({
  chat,
  projectId,
  compact,
  disabled,
}: {
  chat?: Chat;
  projectId?: string | null;
  compact?: boolean;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const { message } = AntApp.useApp();
  const qc = useQueryClient();
  const file = useRef<HTMLInputElement>(null);
  const { data: directors = [] } = useQuery({
    queryKey: ['directors', projectId],
    enabled: !!projectId,
    queryFn: () => api<{ directors: Director[] }>(`/api/projects/${projectId}/directors`).then((r) => r.directors),
  });
  const { data: cost, refetch } = useQuery({
    queryKey: ['cost', projectId],
    enabled: !!projectId,
    refetchInterval: 60_000,
    queryFn: () => api<{ spentUsd: number; budgetUsd: number | null }>(`/api/projects/${projectId}/cost`),
  });
  const [budget, setBudget] = useState<number | null>(null);
  const patch = async (body: Record<string, unknown>) => {
    if (!chat) return;
    await api(`/api/chats/${chat.id}`, { method: 'PATCH', body });
    qc.invalidateQueries({ queryKey: ['chats'] });
  };
  async function importFile(f: File) {
    try {
      const content = await f.text();
      const r = await api<{ director: Director }>(`/api/projects/${projectId}/directors`, {
        body: { name: f.name.replace(/\.(md|markdown|txt)$/i, ''), content },
      });
      await qc.invalidateQueries({ queryKey: ['directors', projectId] });
      await patch({ director: r.director.slug });
      message.success(t('ui.collab.imported', { name: r.director.name }));
    } catch (e) {
      message.error((e as Error).message);
    }
  }
  return (
    <Space size={4} className="chat-collab">
      <Tooltip title={t('ui.collab.modeHint')}>
        <Segmented
          size="small"
          disabled={!chat || disabled}
          value={chat?.mode ?? 'auto'}
          onChange={(v) => patch({ mode: v })}
          options={[
            { value: 'auto', label: t('ui.collab.auto') },
            { value: 'manual', label: t('ui.collab.manual') },
          ]}
        />
      </Tooltip>
      <Tooltip title={t('ui.collab.directorHint')}>
        <Select
          size="small"
          variant="borderless"
          style={{ width: compact ? 110 : 150 }}
          disabled={!chat || disabled}
          value={chat?.director ?? ''}
          popupMatchSelectWidth={240}
          onChange={(v) => (v === '__import' ? file.current?.click() : patch({ director: v || null }))}
          options={[
            { value: '', label: t('ui.collab.noDirector') },
            ...directors.map((d) => ({ value: d.slug, label: d.name, title: d.description })),
            {
              value: '__import',
              label: (
                <span>
                  <UploadOutlined /> {t('ui.collab.import')}
                </span>
              ),
            },
          ]}
        />
      </Tooltip>
      <input
        ref={file}
        type="file"
        accept=".md,.markdown,.txt,text/markdown,text/plain"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) importFile(f);
        }}
      />
      {!compact && cost && (
        <Popover
          trigger="click"
          title={t('ui.collab.cost')}
          content={
            <div style={{ width: 260 }}>
              <div>
                {t('ui.collab.spent')}：<b className="mono">${cost.spentUsd.toFixed(2)}</b>
              </div>
              <div style={{ margin: '10px 0 4px' }}>{t('ui.collab.budget')}</div>
              <Space.Compact>
                <InputNumber
                  min={0}
                  step={5}
                  prefix="$"
                  placeholder={t('ui.collab.none')}
                  value={budget ?? cost.budgetUsd ?? undefined}
                  onChange={(v) => setBudget(v === null ? null : Number(v))}
                />
                <Button
                  type="primary"
                  onClick={async () => {
                    await api(`/api/projects/${projectId}/budget`, { method: 'PUT', body: { budgetUsd: budget } });
                    setBudget(null);
                    refetch();
                  }}
                >
                  {t('ui.collab.save')}
                </Button>
              </Space.Compact>
              <Typography.Paragraph type="secondary" style={{ fontSize: 11, marginTop: 8, marginBottom: 0 }}>
                {t('ui.collab.budgetHint')}
              </Typography.Paragraph>
            </div>
          }
        >
          <Button
            size="small"
            type="text"
            icon={<DollarOutlined />}
            danger={!!cost.budgetUsd && cost.spentUsd >= cost.budgetUsd}
            className="mono"
          >
            {cost.spentUsd.toFixed(2)}
            {cost.budgetUsd ? ` / ${cost.budgetUsd}` : ''}
          </Button>
        </Popover>
      )}
    </Space>
  );
}
