import { useContext } from 'react';
import { Mentions, Tooltip } from 'antd';
import { CloseOutlined, LinkOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { paramRefs, refToken, type MediaRef, type PortType } from '@kiloframe/shared';
import { thumbUrl } from '../../lib/api';
import { PORT_COLOR } from './graph';
import { InputChipsContext, RefContext } from './contexts';
import '../canvas/strings';
import '../../styles/canvas.css';

/** Chip thumbnail: cover for image / video, otherwise a port-colored dot */
function ChipThumb({ media, port }: { media?: MediaRef; port?: PortType }) {
  if (media && (media.kind === 'image' || media.kind === 'video'))
    return <img className="cv-chip-thumb" src={thumbUrl({ id: media.assetId })} alt="" draggable={false} />;
  return <i className="cv-chip-dot" style={{ background: port ? PORT_COLOR[port] : '#857D70' }} />;
}

const KIND_OF: Partial<Record<PortType, 'image' | 'video' | 'audio'>> = { image: 'image', video: 'video', audio: 'audio' };

/**
 * Text box with @ references: typing @ lists referenceable nodes and inserts @{nodeId}.
 * Connected inputs show as chips above; references render below as thumbnail chips (image 1 / video 1, matching the runtime "reference image N" numbering).
 */
export function RefTextArea({
  value,
  onChange,
  minRows,
  maxRows,
  mono,
}: {
  value: string;
  onChange(v: string): void;
  minRows: number;
  maxRows: number;
  mono?: boolean;
}) {
  const { t } = useTranslation();
  const candidates = useContext(RefContext);
  const inputs = useContext(InputChipsContext);
  const style = mono ? { fontFamily: 'var(--mono)', fontSize: 12 } : undefined;
  if (!candidates) return null;
  const refs = paramRefs({ v: value });
  const byId = new Map(candidates.map((c) => [c.id, c]));
  // At runtime media are numbered in reference order, starting from 1 per media kind
  const counters: Record<string, number> = {};
  const chipName = (id: string) => {
    const c = byId.get(id);
    if (!c) return `${id} · ${t('ui.refs.missing')}`;
    const kind = c.media?.kind ?? KIND_OF[c.port];
    if (!kind) return c.label;
    counters[kind] = (counters[kind] ?? 0) + 1;
    return t(`canvas.refs.${kind}`, { n: counters[kind] });
  };
  const remove = (id: string) => onChange(value.split(refToken(id)).join('').replace(/ {2,}/g, ' '));
  const media = (inputs ?? []).filter((c) => c.type !== 'text' && c.type !== 'int');
  return (
    <div className="ref-text">
      {media.length > 0 && (
        <div className="cv-chips cv-chips-inputs">
          <span className="cv-chips-label">
            <LinkOutlined /> {t('canvas.refs.inputs')}
          </span>
          {media.map((c) => (
            <Tooltip key={c.port} title={`${c.sourceLabel} → ${c.portLabel}`}>
              <span className="cv-chip">
                <ChipThumb media={c.media} port={c.type} />
                {c.portLabel}
              </span>
            </Tooltip>
          ))}
        </div>
      )}
      <Mentions
        value={value}
        prefix="@"
        split=" "
        autoSize={{ minRows, maxRows }}
        style={style}
        placeholder={t('ui.refs.placeholder')}
        notFoundContent={t('ui.refs.none')}
        onChange={onChange}
        filterOption={(input, opt) =>
          String(opt?.key ?? '')
            .toLowerCase()
            .includes(input.replace(/^\{/, '').toLowerCase())
        }
        options={candidates.map((c) => ({
          key: `${c.id} ${c.label}`,
          value: `{${c.id}}`,
          label: (
            <span className="ref-opt">
              <ChipThumb media={c.media} port={c.port} />
              {c.label} <span className="mono">{c.id}</span>
            </span>
          ),
        }))}
      />
      {refs.length > 0 && (
        <div className="cv-chips">
          {refs.map((id) => {
            const c = byId.get(id);
            return (
              <Tooltip key={id} title={c ? `@{${id}} · ${c.label}` : undefined}>
                <span className={`cv-chip${c ? '' : ' is-missing'}`}>
                  <ChipThumb media={c?.media} port={c?.port} />@{chipName(id)}
                  <button type="button" aria-label={t('canvas.refs.remove')} onClick={() => remove(id)}>
                    <CloseOutlined />
                  </button>
                </span>
              </Tooltip>
            );
          })}
          <span className="ref-hint">{t('ui.refs.hint')}</span>
        </div>
      )}
    </div>
  );
}
