import { useTranslation } from 'react-i18next';
import { ApiError } from '../../lib/api';

/** Map server error codes to localized messages (mg.errors.*) */
export function useErrorText() {
  const { t } = useTranslation();
  return (e: unknown) => (e instanceof ApiError ? t(`mg.errors.${e.code}`, { defaultValue: e.code }) : (e as Error).message);
}
