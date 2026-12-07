import { useState } from 'react';
import { Alert, Button, Input, Space, Typography } from 'antd';
import { NodeExpandOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { registerStrings } from '../../lib/i18n';

registerStrings({
  zh: {
    sb: {
      expand: '按镜头展开到画布',
      hint: '先运行一次得到分镜，检查镜头表后再展开：每镜生成「首帧图 → 视频」，最后汇入成片节点。也可以把分镜 JSON 粘贴到下面直接展开。',
      paste: '或粘贴分镜 JSON',
      shot: '镜头 {{n}}',
      frame: '首帧',
      film: '分镜成片',
      expanded: '已展开 {{n}} 个镜头',
      bad: '分镜 JSON 格式不对',
      script: '镜头表',
    },
  },
  en: {
    sb: {
      expand: 'Expand shots onto the canvas',
      hint: 'Run once to get the storyboard, check the shot list, then expand: each shot becomes first frame → video, all joined by a Compose node. You can also paste storyboard JSON below.',
      paste: 'Or paste storyboard JSON',
      shot: 'Shot {{n}}',
      frame: 'first frame',
      film: 'Storyboard film',
      expanded: 'Expanded {{n}} shots',
      bad: 'Invalid storyboard JSON',
      script: 'Shot list',
    },
  },
});

/** Extra actions for storyboard nodes: view shot list, expand by shot */
export function StoryboardActions({ shots, script, onExpand }: { shots?: string; script?: string; onExpand(json: string): void }) {
  const { t } = useTranslation();
  const [pasted, setPasted] = useState('');
  const json = pasted.trim() || shots;
  return (
    <div style={{ marginBottom: 14 }}>
      <Alert type="info" showIcon style={{ marginBottom: 8, fontSize: 12 }} title={t('ui.sb.hint')} />
      {script && (
        <>
          <Typography.Text strong style={{ fontSize: 12 }}>
            {t('ui.sb.script')}
          </Typography.Text>
          <pre className="muse-tool-json" style={{ whiteSpace: 'pre-wrap', maxHeight: 220, overflow: 'auto' }}>
            {script}
          </pre>
        </>
      )}
      <Space.Compact style={{ width: '100%' }}>
        <Input size="small" placeholder={t('ui.sb.paste')} value={pasted} onChange={(e) => setPasted(e.target.value)} />
        <Button size="small" type="primary" icon={<NodeExpandOutlined />} disabled={!json} onClick={() => json && onExpand(json)}>
          {t('ui.sb.expand')}
        </Button>
      </Space.Compact>
    </div>
  );
}
