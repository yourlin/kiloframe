import { Select } from 'antd';
import type { ParamSpec } from '@kiloframe/shared';
import { pick } from '../../lib/i18n';
import { useMotionStyles } from './hooks';

/** Style select: the built-in options plus custom styles made in Studio */
export function MotionStyleSelect({ spec, value, onChange }: { spec: ParamSpec; value: unknown; onChange(v: unknown): void }) {
  const { data } = useMotionStyles();
  const builtIn = (spec.options ?? []).map((o) => ({ value: o.value, label: pick(o.label) }));
  const custom = (data ?? []).filter((s) => !builtIn.some((o) => o.value === s.id)).map((s) => ({ value: s.id, label: s.name }));
  return (
    <Select
      value={(value as string) ?? spec.default}
      onChange={onChange}
      options={custom.length ? [...builtIn, ...custom] : builtIn}
      style={{ width: '100%' }}
    />
  );
}
