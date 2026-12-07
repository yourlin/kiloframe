import { useMemo, useState } from 'react';
import { Input } from 'antd';
import {
  AudioOutlined,
  FileTextOutlined,
  HistoryOutlined,
  PictureOutlined,
  ProfileOutlined,
  SearchOutlined,
  UploadOutlined,
  VideoCameraOutlined,
  AppstoreOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { GENERIC_NODES, NODE_TYPES, genericOf, type GenericKind, type PortType } from '@kiloframe/shared';
import { pick } from '../../lib/i18n';
import { CATEGORY_COLOR } from '../flow/graph';
import { compatibleInput } from './ops';
import './strings';

export interface AddMenuState {
  /** Menu top-left corner (relative to the canvas container) */
  x: number;
  y: number;
  /** Where the new node goes on the canvas */
  flow: { x: number; y: number };
  /** Opened from an edge dropped on empty space: the new node must accept it */
  from?: { nodeId: string; handle: string; type: PortType };
}
export interface AddPick {
  type: string;
  params?: Record<string, unknown>;
}

const GENERIC_ICON: Record<GenericKind, React.ReactNode> = {
  text: <FileTextOutlined />,
  image: <PictureOutlined />,
  video: <VideoCameraOutlined />,
  audio: <AudioOutlined />,
  script: <ProfileOutlined />,
};

/** Icons for generic nodes */
export function GenericIcon({ kind }: { kind: GenericKind }) {
  return <>{GENERIC_ICON[kind]}</>;
}

interface Item {
  key: string;
  label: string;
  sub?: string;
  color: string;
  pick: AddPick;
}

/**
 * "Add node" menu (U9): opened with Tab or by double-clicking empty canvas; grouped by text / image / video / audio / script / resource, with search on top.
 * Each group lists the generic node's modes; click one to create a node in that mode.
 */
export function AddNodeMenu({
  state,
  onClose,
  onPick,
  onHistory,
  onAllTools,
}: {
  state: AddMenuState;
  onClose(): void;
  onPick(p: AddPick): void;
  onHistory(): void;
  onAllTools(): void;
}) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const from = state.from;
  const groups = useMemo(() => {
    const fits = (type: string) => !from || !!compatibleInput(type, from.type);
    const k = q.trim().toLowerCase();
    const match = (...s: string[]) => !k || s.join(' ').toLowerCase().includes(k);
    const gs = GENERIC_NODES.map((g) => ({
      key: g.kind,
      icon: GENERIC_ICON[g.kind],
      label: pick(g.label),
      items: g.modes
        .filter((m) => fits(m.type) && match(pick(g.label), m.label.zh, m.label.en, m.type))
        .map<Item>((m) => ({
          key: `${g.kind}.${m.id}`,
          label: pick(m.label),
          color: CATEGORY_COLOR[g.category],
          pick: { type: m.type, params: m.params },
        })),
    }));
    const others = NODE_TYPES.filter(
      (n) => !genericOf(n.type) && fits(n.type) && match(n.title.zh, n.title.en, n.type, n.description.zh),
    ).map<Item>((n) => ({
      key: n.type,
      label: pick(n.title),
      sub: pick(n.description),
      color: CATEGORY_COLOR[n.category],
      pick: { type: n.type },
    }));
    return [...gs, { key: 'more', icon: <AppstoreOutlined />, label: t('canvas.add.more'), items: others }].filter((g) => g.items.length);
  }, [q, from, t]);
  const first = groups[0]?.items[0];
  const resources = !state.from && !q.trim();
  return (
    <>
      <div className="cv-addmenu-mask" onMouseDown={onClose} />
      <div className="cv-addmenu nowheel" style={{ left: state.x, top: state.y }} role="dialog" aria-label={t('canvas.add.title')}>
        <Input
          autoFocus
          allowClear
          size="small"
          prefix={<SearchOutlined />}
          placeholder={t('canvas.add.search')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
            if (e.key === 'Enter' && first) onPick(first.pick);
          }}
        />
        <div className="cv-addmenu-hint">{state.from ? t('canvas.add.connectHint') : t('canvas.add.hint')}</div>
        <div className="cv-addmenu-body">
          {groups.map((g) => (
            <div key={g.key} className="cv-addmenu-group">
              <div className="cv-addmenu-title">
                {g.icon} {g.label}
              </div>
              <div className={g.key === 'more' ? 'cv-addmenu-list' : 'cv-addmenu-grid'}>
                {g.items.map((it) => (
                  <button type="button" key={it.key} className="cv-addmenu-item" title={it.sub} onClick={() => onPick(it.pick)}>
                    <i style={{ background: it.color }} />
                    {it.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {resources && (
            <div className="cv-addmenu-group">
              <div className="cv-addmenu-title">
                <UploadOutlined /> {t('canvas.add.resources')}
              </div>
              <div className="cv-addmenu-grid">
                {(['image', 'video', 'audio'] as const).map((k) => (
                  <button type="button" key={k} className="cv-addmenu-item" onClick={() => onPick({ type: `input.${k}` })}>
                    <i style={{ background: CATEGORY_COLOR[k === 'audio' ? 'music' : k] }} />
                    {t('canvas.add.upload')} · {t(`canvas.kind.${k}`)}
                  </button>
                ))}
                <button type="button" className="cv-addmenu-item" onClick={onHistory}>
                  <HistoryOutlined /> {t('canvas.add.history')}
                </button>
                <button type="button" className="cv-addmenu-item" onClick={onAllTools}>
                  <AppstoreOutlined /> {t('canvas.generic.all')}
                </button>
              </div>
            </div>
          )}
          {!groups.length && <div className="cv-addmenu-empty">{t('canvas.add.none')}</div>}
        </div>
      </div>
    </>
  );
}
