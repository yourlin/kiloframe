import { useRef } from 'react';
import { Button, Input, Space } from 'antd';
import type { TextAreaRef } from 'antd/es/input/TextArea';
import { useTranslation } from 'react-i18next';
import { LYRIC_SECTIONS } from '@kiloframe/shared';

/** Lyrics editor: TextArea + quick section tags (inserts [Section] at the cursor) */
export function LyricsEditor({ value, onChange }: { value?: string; onChange?: (v: string) => void }) {
  const { t } = useTranslation();
  const ref = useRef<TextAreaRef>(null);
  function insert(section: string) {
    const el = ref.current?.resizableTextArea?.textArea;
    const text = value ?? '';
    const pos = el?.selectionStart ?? text.length;
    const before = text.slice(0, pos);
    const tag = `${before && !before.endsWith('\n\n') ? (before.endsWith('\n') ? '\n' : '\n\n') : ''}[${section}]\n`;
    const next = before + tag + text.slice(pos);
    onChange?.(next);
    requestAnimationFrame(() => {
      el?.focus();
      const p = before.length + tag.length;
      el?.setSelectionRange(p, p);
    });
  }
  return (
    <div>
      <Space size={4} wrap style={{ marginBottom: 6 }}>
        <span className="eyebrow">{t('ui.module.insertSection')}</span>
        {LYRIC_SECTIONS.map((s) => (
          <Button key={s} size="small" type="dashed" className="mono" onClick={() => insert(s)}>
            [{s}]
          </Button>
        ))}
      </Space>
      <Input.TextArea
        ref={ref}
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        className="manuscript-text"
        autoSize={{ minRows: 12, maxRows: 18 }}
        placeholder={t('ui.module.lyricsPh')}
        style={{ lineHeight: 1.7 }}
      />
    </div>
  );
}
