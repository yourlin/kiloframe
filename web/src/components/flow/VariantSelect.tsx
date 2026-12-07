import { Select, Tooltip } from 'antd';
import { useTranslation } from 'react-i18next';
import { ENDPOINT_PROFILES, MODEL_VARIANTS, NODE_CAPS, entryCaps, type EndpointEntry } from '@kiloframe/shared';
import { useSystem } from '../../lib/hooks';
import { pick, registerStrings } from '../../lib/i18n';

registerStrings({
  zh: {
    variantSel: {
      label: '模型版本',
      auto: '自动（优先已在运行的）',
      hint: '这个能力部署了多个模型时，可以指定用哪一个；选「自动」时优先用已在运行的 Endpoint，其次单价最低的。',
      missing: '未部署',
    },
  },
  en: {
    variantSel: {
      label: 'Model version',
      auto: 'Auto (prefer running)',
      hint: 'When several models provide this capability you can pin one; Auto prefers a running endpoint, then the cheapest.',
      missing: 'not deployed',
    },
  },
});

/** Deployed model variants that can serve this node (matched by capability) */
export function useVariantChoices(type: string) {
  const { data: sys } = useSystem();
  const opts = NODE_CAPS[type] ?? [];
  const seen = new Map<string, { variantId: string; profiles: string[] }>();
  for (const o of opts) {
    const eps = (sys?.modules?.[o.module]?.endpoints ?? []) as EndpointEntry[];
    for (const e of eps) {
      if (!e.variantId || !entryCaps(e).includes(o.cap)) continue;
      const cur = seen.get(e.variantId) ?? { variantId: e.variantId, profiles: [] };
      cur.profiles.push(e.profile);
      seen.set(e.variantId, cur);
    }
  }
  return [...seen.values()];
}

/**
 * "Model variant" picker: shown only when 2+ variants are deployed for the capability (with one, "Auto" is that one);
 * a selected variant whose endpoint no longer exists is still shown, marked "not deployed". Writes the node param variant.
 */
export function VariantSelect({ type, value, onChange }: { type: string; value: unknown; onChange: (v: string | undefined) => void }) {
  const { t } = useTranslation();
  const choices = useVariantChoices(type);
  const current = typeof value === 'string' && value ? value : undefined;
  if (choices.length < 2 && !current) return null;
  const label = (variantId: string, profiles: string[]) => {
    const v = MODEL_VARIANTS.find((x) => x.id === variantId);
    const prof = profiles.map((p) => ENDPOINT_PROFILES.find((x) => x.id === p)).find(Boolean);
    return `${v ? pick(v.title) : variantId}${prof ? ` · ${pick(prof.title)}` : ''}`;
  };
  const options = [
    { value: '', label: t('ui.variantsel.auto') },
    ...choices.map((c) => ({ value: c.variantId, label: label(c.variantId, c.profiles) })),
    ...(current && !choices.some((c) => c.variantId === current)
      ? [{ value: current, label: `${label(current, [])}（${t('ui.variantsel.missing')}）` }]
      : []),
  ];
  return (
    <Tooltip title={t('ui.variantsel.hint')}>
      <Select
        size="small"
        style={{ width: '100%' }}
        value={current ?? ''}
        options={options}
        onChange={(v) => onChange(v || undefined)}
        aria-label={t('ui.variantsel.label')}
        popupMatchSelectWidth={false}
      />
    </Tooltip>
  );
}
