import { Tooltip } from 'antd';
import { useTranslation } from 'react-i18next';
import { FRAME_PRESETS, IMAGE_ASPECTS } from '@kiloframe/shared';
import { pick, registerStrings } from '../../lib/i18n';

registerStrings({
  zh: { frame: { auto: '自动', autoHint: '由模型根据首帧 / 参考素材决定', locked: '当前部署的版本不支持' } },
  en: {
    frame: {
      auto: 'Auto',
      autoHint: 'Decided by the model from the first frame / references',
      locked: 'Not supported by the deployed version',
    },
  },
});

/** Small diagram for one ratio: drawn at the true ratio so portrait/landscape is obvious */
function Glyph({ ratio }: { ratio: string }) {
  const [a, b] = IMAGE_ASPECTS[ratio] ?? [1, 1];
  const box = 30;
  const w = a >= b ? box : (box * a) / b;
  const h = a >= b ? (box * b) / a : box;
  return (
    <span className="frame-glyph" aria-hidden>
      <span style={{ width: w, height: h }} />
    </span>
  );
}

/**
 * Visual aspect-ratio picker: one small card per ratio (true-ratio frame + name + typical platforms).
 * `ratios` limits the options (image and video support different ratios); `allowAuto` enables "Auto" for video.
 */
export function AspectPicker({
  value,
  onChange,
  ratios,
  allowAuto,
}: {
  value?: string;
  onChange?: (v: string) => void;
  ratios: string[];
  allowAuto?: boolean;
}) {
  const { t } = useTranslation();
  const presets = FRAME_PRESETS.filter((p) => ratios.includes(p.ratio));
  return (
    <div className="frame-grid" role="radiogroup" aria-label={t('ui.module.aspect')}>
      {allowAuto && (
        <Tooltip title={t('ui.frame.autoHint')}>
          <button
            type="button"
            role="radio"
            aria-checked={value === 'auto'}
            className={`frame-tile${value === 'auto' ? ' is-on' : ''}`}
            onClick={() => onChange?.('auto')}
          >
            <span className="frame-glyph is-auto" aria-hidden>
              <span />
            </span>
            <span className="frame-ratio">{t('ui.frame.auto')}</span>
          </button>
        </Tooltip>
      )}
      {presets.map((p) => (
        <Tooltip key={p.ratio} title={pick(p.platforms)}>
          <button
            type="button"
            role="radio"
            aria-checked={value === p.ratio}
            className={`frame-tile${value === p.ratio ? ' is-on' : ''}`}
            onClick={() => onChange?.(p.ratio)}
          >
            <Glyph ratio={p.ratio} />
            <span className="frame-ratio mono">{p.ratio}</span>
            <span className="frame-name">{pick(p.name)}</span>
          </button>
        </Tooltip>
      ))}
    </div>
  );
}

export interface ResolutionOption {
  value: number;
  label: string;
  size: [number, number];
  note?: string;
  disabled?: boolean;
}

/** Resolution picker: each tier shows actual output size and pixel count; unavailable tiers are greyed out with a reason */
export function ResolutionPicker({
  value,
  onChange,
  options,
}: {
  value?: number;
  onChange?: (v: number) => void;
  options: ResolutionOption[];
}) {
  const { t } = useTranslation();
  return (
    <div className="res-grid" role="radiogroup" aria-label={t('ui.module.resolution')}>
      {options.map((o) => {
        const on = Number(value) === o.value;
        const tile = (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={o.disabled}
            className={`res-tile${on ? ' is-on' : ''}`}
            onClick={() => onChange?.(o.value)}
          >
            <span className="res-label">{o.label}</span>
            <span className="res-size mono">
              {o.size[0]}×{o.size[1]}
            </span>
            <span className="res-mp mono">{((o.size[0] * o.size[1]) / 1e6).toFixed(1)} MP</span>
          </button>
        );
        return o.note || o.disabled ? (
          <Tooltip key={o.value} title={o.disabled ? `${t('ui.frame.locked')}：${o.note ?? ''}` : o.note}>
            <span>{tile}</span>
          </Tooltip>
        ) : (
          tile
        );
      })}
    </div>
  );
}
