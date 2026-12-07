import { useContext } from 'react';
import { NodeToolbar, Position } from '@xyflow/react';
import { Button, Tooltip } from 'antd';
import {
  ColumnHeightOutlined,
  ExpandAltOutlined,
  EditOutlined,
  FastForwardOutlined,
  PictureOutlined,
  ScissorOutlined,
  SoundOutlined,
  StepBackwardOutlined,
  StepForwardOutlined,
  VideoCameraAddOutlined,
  AppstoreOutlined,
} from '@ant-design/icons';
import { quickActionsFor, type QuickAction } from '@kiloframe/shared';
import { pick, uiLang } from '../../lib/i18n';
import { QuickActionContext } from './contexts';

const ICONS: Record<QuickAction['icon'], React.ReactNode> = {
  upscale: <ExpandAltOutlined />,
  lipsync: <SoundOutlined />,
  'frame-first': <StepBackwardOutlined />,
  'frame-last': <StepForwardOutlined />,
  extend: <FastForwardOutlined />,
  trim: <ScissorOutlined />,
  video: <VideoCameraAddOutlined />,
  image: <PictureOutlined />,
  grid: <AppstoreOutlined />,
  edit: <EditOutlined />,
};

/** Toolbar floating above the selected node (LibTV-style: derive a downstream node in one click) */
export function NodeQuickBar({ nodeId, nodeType, selected }: { nodeId: string; nodeType: string; selected: boolean }) {
  const run = useContext(QuickActionContext);
  const actions = quickActionsFor(nodeType);
  if (!run || actions.length === 0) return null;
  return (
    <NodeToolbar isVisible={selected} position={Position.Top} offset={10} className="node-quickbar">
      {actions.map((a) => (
        <Tooltip key={a.id} title={pick(a.label)} mouseEnterDelay={0.3}>
          <Button
            size="small"
            type="text"
            icon={ICONS[a.icon] ?? <ColumnHeightOutlined />}
            onClick={(e) => {
              e.stopPropagation();
              run(nodeId, uiLang() === 'zh' && a.paramsZh ? { ...a, params: { ...a.params, ...a.paramsZh } } : a);
            }}
          >
            <span className="node-quickbar-label">{pick(a.label)}</span>
          </Button>
        </Tooltip>
      ))}
    </NodeToolbar>
  );
}
