import { useState } from 'react';

/** Canvas preferences (hide edges, snap to grid, floating panel…), stored in localStorage */
export function usePref<T>(key: string, initial: T): [T, (v: T) => void] {
  const k = `kiloframe.canvas.${key}`;
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(k);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  return [
    v,
    (x: T) => {
      setV(x);
      try {
        localStorage.setItem(k, JSON.stringify(x));
      } catch {}
    },
  ];
}

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
export const MOD = isMac ? '⌘' : 'Ctrl';

/** Shortcut list (for the help panel; handling lives in the editor) */
export const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ['Tab'], label: 'tab' },
  { keys: ['dblclick'], label: 'dbl' },
  { keys: ['G'], label: 'group' },
  { keys: ['⇧', 'G'], label: 'ungroup' },
  { keys: ['D'], label: 'dup' },
  { keys: ['F'], label: 'find' },
  { keys: ['0'], label: 'fit' },
  { keys: ['Enter'], label: 'run' },
  { keys: [MOD, 'Z'], label: 'undo' },
  { keys: ['⇧', MOD, 'Z'], label: 'redo' },
  { keys: ['⌥', '⇧', 'F'], label: 'layout' },
  { keys: ['V'], label: 'select' },
  { keys: ['H'], label: 'hand' },
  { keys: ['Delete'], label: 'del' },
  { keys: [MOD, 'S'], label: 'save' },
  { keys: ['?'], label: 'help' },
  { keys: ['Esc'], label: 'esc' },
];

/** Skip canvas shortcuts when the key event comes from an input / dialog */
export function isTypingTarget(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  if (!el || !el.closest) return false;
  if (el.isContentEditable) return true;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return true;
  return !!el.closest('.ant-modal, .ant-drawer, .ant-select-dropdown, .ant-popover, .cv-addmenu');
}
