import { Button } from 'antd';
import { ApartmentOutlined, ArrowRightOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useWorkflows } from '../lib/hooks';
import { registerStrings } from '../lib/i18n';

registerStrings({
  zh: { recentCanvas: { title: '继续创作', all: '我的画布', nodes: '{{n}} 个节点', empty: '空画布' } },
  en: { recentCanvas: { title: 'Continue', all: 'My canvases', nodes: '{{n}} nodes', empty: 'Empty canvas' } },
});

/** Home "Continue": the 6 most recently edited canvases (with the single entry point, all creation lives on canvases) */
export function RecentCanvases() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { data } = useWorkflows();
  const list = [...(data ?? [])].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6);
  if (!list.length) return null;
  return (
    <section className="workspace-section rise rise-2 recent-canvases">
      <div className="section-heading">
        <h2>{t('ui.recentcanvas.title')}</h2>
        <Button type="text" onClick={() => nav('/workflows')}>
          {t('ui.recentcanvas.all')} <ArrowRightOutlined />
        </Button>
      </div>
      <div className="recent-canvas-row">
        {list.map((w) => {
          const n = w.graph?.nodes?.length ?? 0;
          return (
            <button key={w.id} type="button" className="recent-canvas" onClick={() => nav(`/workflows/${w.id}`)}>
              {w.coverUrl ? <img className="recent-canvas-cover" src={w.coverUrl} alt="" /> : <ApartmentOutlined />}
              <span>
                <strong>{w.name}</strong>
                <small>
                  {n ? t('ui.recentcanvas.nodes', { n }) : t('ui.recentcanvas.empty')} · {new Date(w.updatedAt).toLocaleDateString()}
                </small>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
