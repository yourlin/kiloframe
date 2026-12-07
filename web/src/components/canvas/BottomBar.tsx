import { Button, Tooltip } from 'antd';
import {
  AppstoreOutlined,
  DragOutlined,
  HistoryOutlined,
  PictureOutlined,
  PlusOutlined,
  RobotOutlined,
  SelectOutlined,
  TeamOutlined,
  QuestionCircleOutlined,
} from '@ant-design/icons';
import { Panel } from '@xyflow/react';
import { useTranslation } from 'react-i18next';
import { pick } from '../../lib/i18n';
import { TOOL_MAP, type CanvasTool } from './tools';
import './strings';

/** Bottom toolbar (U13): add node, select / hand, asset library, character library, all tools, history, shortcuts, AI assistant, and pinned tools */
export function BottomBar({
  tool,
  pinned,
  onTool,
  onAdd,
  onAssets,
  onCharacters,
  onAllTools,
  onHistory,
  onKeys,
  onAgent,
  onUseTool,
}: {
  tool: 'hand' | 'select';
  pinned: string[];
  onTool(t: 'hand' | 'select'): void;
  onAdd(): void;
  onAssets(): void;
  onCharacters(): void;
  onAllTools(): void;
  onHistory(): void;
  onKeys(): void;
  onAgent(): void;
  onUseTool(t: CanvasTool): void;
}) {
  const { t } = useTranslation();
  const btn = (key: string, label: string, icon: React.ReactNode, onClick: () => void, active?: boolean) => (
    <Tooltip key={key} title={label}>
      <Button type={active ? 'primary' : 'text'} icon={icon} onClick={onClick} aria-label={label} aria-pressed={active} />
    </Tooltip>
  );
  const tools = pinned.map((id) => TOOL_MAP[id]).filter(Boolean);
  return (
    <Panel position="bottom-center" className="cv-bottombar">
      {btn('add', t('canvas.bar.add'), <PlusOutlined />, onAdd)}
      <span className="cv-tools-sep" />
      {btn('select', t('canvas.bar.select'), <SelectOutlined />, () => onTool('select'), tool === 'select')}
      {btn('hand', t('canvas.bar.hand'), <DragOutlined />, () => onTool('hand'), tool === 'hand')}
      <span className="cv-tools-sep" />
      {btn('assets', t('canvas.bar.assets'), <PictureOutlined />, onAssets)}
      {btn('chars', t('canvas.bar.characters'), <TeamOutlined />, onCharacters)}
      {btn('tools', t('canvas.bar.tools'), <AppstoreOutlined />, onAllTools)}
      {btn('history', t('canvas.bar.history'), <HistoryOutlined />, onHistory)}
      {btn('keys', t('canvas.bar.keys'), <QuestionCircleOutlined />, onKeys)}
      {btn('agent', t('canvas.bar.agent'), <RobotOutlined />, onAgent)}
      {tools.length > 0 && <span className="cv-tools-sep" />}
      {tools.map((x) => (
        <Button key={x.id} size="small" className="cv-bottombar-pin" onClick={() => onUseTool(x)}>
          {pick(x.label)}
        </Button>
      ))}
    </Panel>
  );
}
