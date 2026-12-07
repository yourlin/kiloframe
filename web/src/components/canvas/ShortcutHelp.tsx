import { Modal } from 'antd';
import { useTranslation } from 'react-i18next';
import { SHORTCUTS } from './prefs';
import './strings';

/** Keyboard shortcut help panel (U4) */
export function ShortcutHelp({ open, onClose }: { open: boolean; onClose(): void }) {
  const { t } = useTranslation();
  return (
    <Modal open={open} onCancel={onClose} footer={null} title={t('canvas.keys.title')} width={560}>
      <div className="cv-keys">
        {SHORTCUTS.map((s) => (
          <div key={s.label} className="cv-keys-row">
            <span>{t(`canvas.keys.${s.label}`)}</span>
            <span>
              {s.keys.map((k) => (
                <kbd key={k}>{k === 'dblclick' ? t('canvas.keys.dblKey') : k}</kbd>
              ))}
            </span>
          </div>
        ))}
      </div>
    </Modal>
  );
}
