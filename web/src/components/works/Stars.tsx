import { App as AntApp, Rate, Tooltip } from 'antd';
import { StarFilled } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { registerStrings } from '../../lib/i18n';
import { useRatings, useSetRating, type RatingTarget } from './ratings';
import '../../styles/outside.css';

registerStrings({
  zh: {
    stars: {
      label: '评分',
      hint: '1–5 星，用于筛选和抽卡挑选；再点一次当前星级可取消',
      levels: ['很差', '一般', '还行', '不错', '很棒'],
      any: '全部评价',
      atLeast: '≥ {{n}} 星',
      unrated: '未评分',
      saved: '已评 {{n}} 星',
      cleared: '已取消评分',
    },
  },
  en: {
    stars: {
      label: 'Rating',
      hint: '1–5 stars, for filtering and picking; click the current star again to clear',
      levels: ['Poor', 'Fair', 'OK', 'Good', 'Great'],
      any: 'Any rating',
      atLeast: '≥ {{n}} stars',
      unrated: 'Unrated',
      saved: 'Rated {{n}} stars',
      cleared: 'Rating cleared',
    },
  },
});

/** Editable 1–5 star rating (work details / node results / asset cards) */
export function StarRating({
  type,
  id,
  projectId,
  size = 'default',
  showLabel = true,
}: {
  type: RatingTarget;
  id: string;
  projectId?: string | null;
  size?: 'small' | 'default';
  showLabel?: boolean;
}) {
  const { t } = useTranslation();
  const { message } = AntApp.useApp();
  const { data } = useRatings(projectId);
  const set = useSetRating();
  const value = data?.get(`${type}:${id}`) ?? 0;
  const levels = t('ui.stars.levels', { returnObjects: true }) as string[];
  return (
    <span className={`stars-rate is-${size}`} onClick={(e) => e.stopPropagation()}>
      {showLabel && (
        <Tooltip title={t('ui.stars.hint')}>
          <span className="stars-label">{t('ui.stars.label')}</span>
        </Tooltip>
      )}
      <Rate
        value={value}
        tooltips={levels}
        disabled={set.isPending}
        onChange={(n) =>
          set.mutate(
            { type, id, stars: n },
            {
              onSuccess: () => message.success(n ? t('ui.stars.saved', { n }) : t('ui.stars.cleared')),
              onError: (e) => message.error((e as Error).message),
            },
          )
        }
      />
    </span>
  );
}

/** Read-only star badge (card corner) */
export function StarBadge({ stars }: { stars: number }) {
  if (!stars) return null;
  return (
    <span className="stars-badge mono" aria-label={`${stars}★`}>
      <StarFilled /> {stars}
    </span>
  );
}
