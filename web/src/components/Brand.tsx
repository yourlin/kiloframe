import { useTranslation } from 'react-i18next';

/** The selected aperture mark is a supplied raster asset, never a CSS approximation. */
export function Brand({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  return (
    <span className={`muse-brand${compact ? ' is-compact' : ''}`}>
      <img src="/brand/muse-symbol.png" width={44} height={44} alt="" />
      {!compact && (
        <span className="muse-brand-copy">
          <strong>{t('ui.app.name')}</strong>
          <span>{t('ui.app.sub')}</span>
        </span>
      )}
    </span>
  );
}
