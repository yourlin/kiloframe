import { useMemo, useState } from 'react';
import { Input, Modal } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { NODE_TYPE_MAP, genericOf } from '@kiloframe/shared';
import { pick } from '../../lib/i18n';
import { CATEGORY_COLOR, type StudioFlowNode } from '../flow/graph';
import './strings';

/** Canvas node search (F): filter by label / type / ID; Enter or click to locate */
export function FindNode({
  open,
  nodes,
  onClose,
  onPick,
}: {
  open: boolean;
  nodes: StudioFlowNode[];
  onClose(): void;
  onPick(id: string): void;
}) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    return nodes
      .map((n) => {
        const spec = NODE_TYPE_MAP[n.data.type];
        const title = spec ? pick(spec.title) : n.data.type;
        const g = genericOf(n.data.type);
        return { n, title, name: n.data.label || (g ? pick(g.label) : title), color: CATEGORY_COLOR[spec?.category ?? 'input'] };
      })
      .filter((x) => !k || `${x.name} ${x.title} ${x.n.id} ${x.n.data.type}`.toLowerCase().includes(k));
  }, [nodes, q]);
  const pickOne = (id: string) => {
    onPick(id);
    setQ('');
    onClose();
  };
  return (
    <Modal open={open} onCancel={onClose} footer={null} title={t('canvas.find.title')} width={480} destroyOnHidden>
      <Input
        autoFocus
        allowClear
        prefix={<SearchOutlined />}
        placeholder={t('canvas.find.placeholder')}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onPressEnter={() => list[0] && pickOne(list[0].n.id)}
      />
      <div className="cv-find-list">
        {list.map((x) => (
          <button type="button" key={x.n.id} className="cv-find-item" onClick={() => pickOne(x.n.id)}>
            <i style={{ background: x.color }} />
            <span className="cv-find-name">{x.name}</span>
            <span className="cv-find-meta mono">
              {x.title} · {x.n.id}
            </span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
