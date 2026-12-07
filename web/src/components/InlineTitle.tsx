import { useState } from 'react';
import { EditOutlined } from '@ant-design/icons';

/** A page title that edits in place: click it (the pencil shows on hover), Enter or leaving saves, Esc cancels */
export function InlineTitle({ value, label, onSave }: { value: string; label: string; onSave(v: string): Promise<unknown> | void }) {
  const [edit, setEdit] = useState<string | null>(null);
  const save = async () => {
    const v = (edit ?? '').replace(/\s+/g, ' ').trim();
    setEdit(null);
    if (v && v !== value) await onSave(v);
  };
  if (edit !== null)
    return (
      <h1 className="kf-title-edit">
        <input
          autoFocus
          value={edit}
          maxLength={80}
          aria-label={label}
          onChange={(e) => setEdit(e.target.value)}
          onBlur={() => void save()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) void save();
            if (e.key === 'Escape') setEdit(null);
          }}
          onFocus={(e) => e.currentTarget.select()}
        />
      </h1>
    );
  return (
    <h1 className="kf-title-view" title={value}>
      <button type="button" onClick={() => setEdit(value)} aria-label={label} title={label}>
        <span>{value}</span>
        <EditOutlined aria-hidden />
      </button>
    </h1>
  );
}
