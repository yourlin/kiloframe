import { Button, Dropdown, Tooltip } from 'antd';
import {
  BorderInnerOutlined,
  ClusterOutlined,
  CompressOutlined,
  EyeInvisibleOutlined,
  EyeOutlined,
  FormOutlined,
  RedoOutlined,
  UndoOutlined,
  ZoomInOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { Panel, useReactFlow, useViewport } from '@xyflow/react';
import './strings';

const ZOOMS = [0.25, 0.5, 0.75, 1, 1.25, 1.5];

/** Canvas tools (U5 / U6): undo/redo, tidy up, hide edges, snap to grid, floating panel toggle, zoom options */
export function CanvasTools({
  hideEdges,
  snap,
  panel,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onLayout,
  onHideEdges,
  onSnap,
  onPanel,
}: {
  hideEdges: boolean;
  snap: boolean;
  panel: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo(): void;
  onRedo(): void;
  onLayout(): void;
  onHideEdges(v: boolean): void;
  onSnap(v: boolean): void;
  onPanel(v: boolean): void;
}) {
  const { t } = useTranslation();
  const rf = useReactFlow();
  const { zoom } = useViewport();
  const tip = (title: string, node: React.ReactNode) => (
    <Tooltip title={title} placement="bottom">
      {node}
    </Tooltip>
  );
  return (
    <Panel position="top-right" className="cv-tools">
      {tip(
        t('canvas.history.undo'),
        <Button size="small" type="text" icon={<UndoOutlined />} disabled={!canUndo} onClick={onUndo} aria-label="undo" />,
      )}
      {tip(
        t('canvas.history.redo'),
        <Button size="small" type="text" icon={<RedoOutlined />} disabled={!canRedo} onClick={onRedo} aria-label="redo" />,
      )}
      <span className="cv-tools-sep" />
      {tip(t('canvas.cv.layout'), <Button size="small" type="text" icon={<ClusterOutlined />} onClick={onLayout} aria-label="layout" />)}
      {tip(
        hideEdges ? t('canvas.cv.showEdges') : t('canvas.cv.hideEdges'),
        <Button
          size="small"
          type={hideEdges ? 'primary' : 'text'}
          icon={hideEdges ? <EyeInvisibleOutlined /> : <EyeOutlined />}
          onClick={() => onHideEdges(!hideEdges)}
          aria-pressed={hideEdges}
          aria-label="edges"
        />,
      )}
      {tip(
        `${t('canvas.cv.snap')} · ${snap ? t('canvas.cv.on') : t('canvas.cv.off')}`,
        <Button
          size="small"
          type={snap ? 'primary' : 'text'}
          icon={<BorderInnerOutlined />}
          onClick={() => onSnap(!snap)}
          aria-pressed={snap}
          aria-label="snap"
        />,
      )}
      {tip(
        `${t('canvas.cv.panel')} · ${panel ? t('canvas.cv.on') : t('canvas.cv.off')}`,
        <Button
          size="small"
          type={panel ? 'primary' : 'text'}
          icon={<FormOutlined />}
          onClick={() => onPanel(!panel)}
          aria-pressed={panel}
          aria-label="panel"
        />,
      )}
      <span className="cv-tools-sep" />
      <Dropdown
        trigger={['click']}
        menu={{
          items: [
            { key: 'fit', icon: <CompressOutlined />, label: t('canvas.cv.fit') },
            { type: 'divider' },
            ...ZOOMS.map((z) => ({ key: String(z), label: `${Math.round(z * 100)}%` })),
          ],
          onClick: ({ key }) => (key === 'fit' ? rf.fitView({ padding: 0.2, duration: 300 }) : rf.zoomTo(Number(key), { duration: 200 })),
        }}
      >
        <Button size="small" type="text" icon={<ZoomInOutlined />} aria-label={t('canvas.cv.zoom')}>
          <span className="mono">{Math.round(zoom * 100)}%</span>
        </Button>
      </Dropdown>
    </Panel>
  );
}
