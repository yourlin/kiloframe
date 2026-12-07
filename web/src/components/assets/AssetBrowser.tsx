import { useState } from 'react';
import { Button, Empty, Input, Segmented, Select, Skeleton, Tooltip } from 'antd';
import { CustomerServiceFilled, SearchOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useInfiniteQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api, thumbUrl, type Asset } from '../../lib/api';
import { useProject } from '../../lib/project';
import { registerStrings } from '../../lib/i18n';
import { HoverVideo } from '../HoverVideo';
import { StarBadge } from '../works/Stars';
import '../../styles/outside.css';

registerStrings({
  zh: {
    assetBrowser: {
      thisProject: '本项目',
      allProjects: '全部项目',
      all: '全部',
      image: '图片',
      video: '视频',
      audio: '音频',
      search: '按名称搜索',
      more: '加载更多',
      empty: '还没有生成记录',
      total: '共 {{n}} 个',
      dragHint: '拖进画布即可使用',
      anyStars: '不限星级',
      atLeast: '≥ {{n}} 星',
    },
  },
  en: {
    assetBrowser: {
      thisProject: 'This project',
      allProjects: 'All projects',
      all: 'All',
      image: 'Images',
      video: 'Videos',
      audio: 'Audio',
      search: 'Search by name',
      more: 'Load more',
      empty: 'Nothing generated yet',
      total: '{{n}} items',
      dragHint: 'Drag onto the canvas to use',
      anyStars: 'Any rating',
      atLeast: '≥ {{n}} stars',
    },
  },
});

/** MIME type of the drag data; the canvas reads JSON.parse(e.dataTransfer.getData(ASSET_DRAG_MIME)) → { assetId, kind } */
const ASSET_DRAG_MIME = 'application/x-muse-asset';

export type HistoryAsset = Asset & { projectName: string; stars: number };
type Kind = 'all' | 'image' | 'video' | 'audio';
interface Page {
  assets: HistoryAsset[];
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
}

/**
 * Generation history / asset browser (U11): this project / all projects, filter by image / video / audio, paged newest first.
 * Each asset is draggable (dataTransfer 'application/x-muse-asset' = {assetId, kind}) or clickable via onPick.
 */
export function AssetBrowser({
  projectId,
  defaultScope = 'project',
  defaultKind = 'all',
  kinds,
  pageSize = 40,
  minWidth = 104,
  selectedId,
  onPick,
  className,
}: {
  /** Defaults to the current project */
  projectId?: string | null;
  defaultScope?: 'project' | 'all';
  defaultKind?: Kind;
  /** Allow only these kinds (e.g. picking an image for an image port on the canvas) */
  kinds?: Exclude<Kind, 'all'>[];
  pageSize?: number;
  /** Minimum grid column width (px) */
  minWidth?: number;
  selectedId?: string | null;
  onPick?: (a: HistoryAsset) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const { projectId: current } = useProject();
  const pid = projectId ?? current;
  const [scope, setScope] = useState<'project' | 'all'>(defaultScope);
  const allowed: Exclude<Kind, 'all'>[] = kinds?.length ? kinds : ['image', 'video', 'audio'];
  // With a single allowed kind the kind selector is hidden, so that kind is fixed; otherwise the user's pick (starting at defaultKind)
  const [pickedKind, setKind] = useState<Kind>(defaultKind);
  const kind: Kind = kinds?.length === 1 ? kinds[0] : pickedKind;
  const [minStars, setMinStars] = useState(0);
  const [q, setQ] = useState('');
  const query = useInfiniteQuery({
    queryKey: ['asset-history', scope, scope === 'project' ? pid : null, kind, allowed.join(','), minStars, q.trim(), pageSize],
    enabled: scope === 'all' || !!pid,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => {
      const qs = new URLSearchParams({ scope, limit: String(pageSize), offset: String(pageParam) });
      if (scope === 'project' && pid) qs.set('projectId', pid);
      // When limited to some kinds and "All" is selected, filter client-side (the API accepts one kind at a time)
      if (kind !== 'all') qs.set('kind', kind);
      else if (allowed.length === 1) qs.set('kind', allowed[0]);
      if (minStars) qs.set('minStars', String(minStars));
      if (q.trim()) qs.set('q', q.trim());
      return api<Page>(`/api/asset-history?${qs}`);
    },
    getNextPageParam: (last) => (last.hasMore ? last.offset + last.assets.length : undefined),
  });
  const items = (query.data?.pages.flatMap((p) => p.assets) ?? []).filter((a) => allowed.includes(a.kind as Exclude<Kind, 'all'>));
  const total = query.data?.pages[0]?.total ?? 0;

  return (
    <div className={`ab ${className ?? ''}`} style={{ ['--ab-min' as string]: `${minWidth}px` }}>
      <div className="ab-filters">
        <Segmented
          size="small"
          value={scope}
          onChange={(v) => setScope(v as 'project' | 'all')}
          options={[
            { value: 'project', label: t('ui.assetbrowser.thisProject') },
            { value: 'all', label: t('ui.assetbrowser.allProjects') },
          ]}
        />
        {allowed.length > 1 && (
          <Segmented
            size="small"
            value={kind}
            onChange={(v) => setKind(v as Kind)}
            options={[
              { value: 'all', label: t('ui.assetbrowser.all') },
              ...allowed.map((k) => ({ value: k, label: t(`assetBrowser.${k}`) })),
            ]}
          />
        )}
        <Select
          size="small"
          value={minStars}
          onChange={setMinStars}
          style={{ width: 104 }}
          options={[
            { value: 0, label: t('ui.assetbrowser.anyStars') },
            ...[5, 4, 3, 2, 1].map((n) => ({ value: n, label: t('ui.assetbrowser.atLeast', { n }) })),
          ]}
        />
        <Input
          size="small"
          allowClear
          prefix={<SearchOutlined />}
          placeholder={t('ui.assetbrowser.search')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ flex: '1 1 120px', minWidth: 100 }}
        />
      </div>
      {query.isLoading ? (
        <Skeleton active />
      ) : items.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('ui.assetbrowser.empty')} />
      ) : (
        <>
          <span className="ab-sub" style={{ padding: 0 }}>
            {t('ui.assetbrowser.total', { n: total })} · {t('ui.assetbrowser.dragHint')}
          </span>
          <div className="ab-grid">
            {items.map((a) => (
              <Tooltip key={a.id} title={`${a.name} · ${dayjs(a.createdAt).format('YYYY-MM-DD HH:mm')}`} mouseEnterDelay={0.6}>
                <button
                  type="button"
                  className={`ab-item${selectedId === a.id ? ' is-selected' : ''}`}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(ASSET_DRAG_MIME, JSON.stringify({ assetId: a.id, kind: a.kind }));
                    e.dataTransfer.setData('text/plain', a.name);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  onClick={() => onPick?.(a)}
                >
                  <div className="ab-thumb">
                    {a.kind === 'image' ? (
                      <img src={thumbUrl(a)} alt={a.name} loading="lazy" draggable={false} />
                    ) : a.kind === 'video' ? (
                      <HoverVideo asset={a} />
                    ) : (
                      <CustomerServiceFilled className="ab-audio" />
                    )}
                    <span className="ab-kind">{t(`assetBrowser.${a.kind}`)}</span>
                    <StarBadge stars={a.stars} />
                  </div>
                  <div className="ab-name">{a.name}</div>
                  <div className="ab-sub">
                    {scope === 'all' ? `${a.projectName} · ` : ''}
                    {dayjs(a.createdAt).format('MM-DD HH:mm')}
                  </div>
                </button>
              </Tooltip>
            ))}
          </div>
          {query.hasNextPage && (
            <div className="ab-more">
              <Button size="small" loading={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
                {t('ui.assetbrowser.more')}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
