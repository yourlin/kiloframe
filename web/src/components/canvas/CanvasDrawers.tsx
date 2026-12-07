import { useState } from 'react';
import { Button, Drawer, Empty, Input, Progress, Select, Space, Tabs, Typography } from 'antd';
import { SearchOutlined, UserOutlined } from '@ant-design/icons';
import { NODE_TYPE_MAP, genericOf } from '@kiloframe/shared';
import { pick } from '../../lib/i18n';
import { CATEGORY_COLOR, type StudioFlowNode } from '../flow/graph';
import { useRatings } from '../works/ratings';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import dayjs from 'dayjs';
import type { Task } from '../../lib/api';
import { charImageUrl, mainOf, useCharacters, type Character } from '../../lib/characters';
import { AssetBrowser, type HistoryAsset } from '../assets/AssetBrowser';
import { StatusTag } from '../TaskProgressCard';
import './strings';

export const CHARACTER_DRAG_MIME = 'application/x-muse-character';
export const ASSET_DRAG_MIME = 'application/x-muse-asset';

/** "Canvas nodes" tab: lists all nodes, searchable, filter by stars, click to locate */
function NodesPane({
  nodes,
  workflowId,
  projectId,
  onLocate,
}: {
  nodes: StudioFlowNode[];
  workflowId: string;
  projectId?: string;
  onLocate(id: string): void;
}) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [min, setMin] = useState(0);
  const { data: ratings } = useRatings(projectId);
  const k = q.trim().toLowerCase();
  const list = nodes
    .map((n) => {
      const spec = NODE_TYPE_MAP[n.data.type];
      const g = genericOf(n.data.type);
      const title = spec ? pick(spec.title) : n.data.type;
      return { n, title, name: n.data.label || (g ? pick(g.label) : title), stars: ratings?.get(`node:${workflowId}:${n.id}`) ?? 0 };
    })
    .filter((x) => x.stars >= min && (!k || `${x.name} ${x.title} ${x.n.id}`.toLowerCase().includes(k)));
  return (
    <>
      <Space.Compact style={{ width: '100%', marginBottom: 8 }}>
        <Input
          allowClear
          size="small"
          prefix={<SearchOutlined />}
          placeholder={t('canvas.find.placeholder')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Select
          size="small"
          value={min}
          onChange={setMin}
          style={{ width: 110 }}
          options={[0, 1, 2, 3, 4, 5].map((s) => ({ value: s, label: s ? `≥ ${s} ★` : t('canvas.nodes.anyStars') }))}
        />
      </Space.Compact>
      {list.length === 0 && <Empty description={t('canvas.add.none')} />}
      {list.map((x) => (
        <button type="button" key={x.n.id} className="cv-find-item" onClick={() => onLocate(x.n.id)}>
          <i style={{ background: CATEGORY_COLOR[NODE_TYPE_MAP[x.n.data.type]?.category ?? 'input'] }} />
          <span className="cv-find-name">{x.name}</span>
          {x.stars > 0 && <span className="cv-find-stars">{'★'.repeat(x.stars)}</span>}
          <span className="cv-find-meta mono">
            {x.title} · {x.n.id}
          </span>
        </button>
      ))}
    </>
  );
}

/** Left asset drawer (U11): "Canvas nodes" + "Assets" (generation history for this / all projects; drag in or click = asset node) */
export function AssetsDrawer({
  open,
  projectId,
  workflowId,
  nodes,
  onClose,
  onPick,
  onLocate,
}: {
  open: boolean;
  projectId?: string;
  workflowId: string;
  nodes: StudioFlowNode[];
  onClose(): void;
  onPick(a: HistoryAsset): void;
  onLocate(id: string): void;
}) {
  const { t } = useTranslation();
  return (
    <Drawer open={open} onClose={onClose} title={t('canvas.assets.title')} size={420} mask={false} placement="left" destroyOnHidden>
      <Tabs
        size="small"
        defaultActiveKey="assets"
        items={[
          {
            key: 'nodes',
            label: t('canvas.nodes.tab'),
            children: <NodesPane nodes={nodes} workflowId={workflowId} projectId={projectId} onLocate={onLocate} />,
          },
          {
            key: 'assets',
            label: t('canvas.nodes.assetsTab'),
            children: (
              <>
                <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
                  {t('canvas.assets.hint')}
                </Typography.Paragraph>
                <AssetBrowser projectId={projectId} kinds={['image', 'video', 'audio']} minWidth={110} onPick={onPick} />
              </>
            ),
          },
        ]}
      />
    </Drawer>
  );
}

/** Character library on the canvas (U14): drag a character in = character node (reference image + description) */
export function CharactersDrawer({ open, onClose, onPick }: { open: boolean; onClose(): void; onPick(c: Character): void }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { data: chars = [] } = useCharacters();
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={t('canvas.chars.title')}
      size={360}
      mask={false}
      placement="left"
      extra={
        <Button size="small" onClick={() => nav('/characters')}>
          {t('canvas.chars.manage')}
        </Button>
      }
    >
      <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
        {t('canvas.chars.hint')}
      </Typography.Paragraph>
      {chars.length === 0 && <Empty description={t('canvas.chars.empty')} />}
      <div className="cv-chars">
        {chars.map((c) => {
          const img = mainOf(c);
          return (
            <div
              key={c.id}
              className="cv-char paper-card hoverable"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(CHARACTER_DRAG_MIME, JSON.stringify({ id: c.id, name: c.name }));
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onClick={() => onPick(c)}
            >
              {img ? <img src={charImageUrl(c.id, img.id)} alt={c.name} draggable={false} /> : <UserOutlined />}
              <div>
                <div className="cv-char-name">{c.name}</div>
                <div className="cv-char-desc">{c.appearance || c.persona}</div>
              </div>
            </div>
          );
        })}
      </div>
    </Drawer>
  );
}

/** Run history of this canvas: click a run to show its results in the node previews */
export function RunsDrawer({
  open,
  tasks,
  current,
  onClose,
  onPick,
}: {
  open: boolean;
  tasks: Task[];
  current: string | null;
  onClose(): void;
  onPick(id: string): void;
}) {
  const { t } = useTranslation();
  return (
    <Drawer open={open} onClose={onClose} title={t('canvas.runs.title')} size={380} mask={false}>
      <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
        {t('canvas.runs.hint')}
      </Typography.Paragraph>
      {tasks.length === 0 && <Empty description={t('canvas.runs.empty')} />}
      {tasks.map((task) => (
        <button type="button" key={task.id} className={`cv-run${task.id === current ? ' is-current' : ''}`} onClick={() => onPick(task.id)}>
          <div className="cv-run-head">
            <span className="cv-run-title">{task.title}</span>
            <StatusTag status={task.status} />
          </div>
          <div className="cv-run-meta mono">
            {dayjs(task.createdAt).format('MM-DD HH:mm')} · {t('ui.wfx.nodesCount', { n: task.graph?.nodes?.length ?? 0 })}
            {task.id === current && ` · ${t('canvas.runs.current')}`}
          </div>
          {(task.status === 'running' || task.status === 'queued') && <Progress percent={Math.round(task.progress * 100)} size="small" />}
        </button>
      ))}
    </Drawer>
  );
}
