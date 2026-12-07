import { Select, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import type { ParamSpec } from '@kiloframe/shared';
import { kindOf, useGenSources, type GenSource } from './genSources';
import { pick } from '../../lib/i18n';

const UNITS: Record<string, [string, string]> = {
  image: ['张', 'image'],
  clip: ['首', 'track'],
  second: ['秒', 's'],
  minute: ['分钟', 'min'],
};

export function GenSourceSelect({ spec, value, onChange }: { spec: ParamSpec; value: unknown; onChange(v: unknown): void }) {
  const { i18n } = useTranslation();
  const zh = i18n.language !== 'en';
  const { data = [] } = useGenSources(kindOf(spec));
  const own = (spec.options ?? []).map((o) => ({ value: o.value, label: pick(o.label) }));
  const v = (value as string) ?? '';
  const cur = data.find((s) => s.id === v);
  const price = (s: GenSource) => `$${s.price.usd}/${UNITS[s.price.unit]?.[zh ? 0 : 1] ?? s.price.unit}`;
  return (
    <>
      <Select
        value={v}
        onChange={onChange}
        style={{ width: '100%' }}
        showSearch={{ optionFilterProp: 'label' }}
        options={[
          ...own,
          ...(data.length
            ? [
                {
                  label: zh ? '外部服务' : 'External services',
                  options: data.map((s) => ({ value: s.id, label: `${s.label} · ${s.vendor} · ${price(s)}` })),
                },
              ]
            : []),
        ]}
      />
      {cur?.notes && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {cur.notes}
        </Typography.Text>
      )}
    </>
  );
}
