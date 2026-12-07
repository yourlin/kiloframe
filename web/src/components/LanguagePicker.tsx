import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { setLanguage } from '../lib/i18n';
import type { User } from '../lib/api';
import '../styles/outside.css';

/**
 * First visit: choose the UI language. The server then creates the default project and imports sample workflows in that language;
 * sample text / prompts in built-in workflow templates follow it too (switching language at the top right later switches template content as well).
 */
export function LanguagePicker({ user }: { user: User }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<'zh' | 'en' | null>(null);
  const choose = async (l: 'zh' | 'en') => {
    setBusy(l);
    setLanguage(l, { persist: false });
    try {
      await fetch('/api/auth/prefs', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ language: l }),
      });
    } finally {
      qc.setQueryData(['me'], { ...user, prefs: { ...(user.prefs ?? {}), language: l } });
      await qc.invalidateQueries();
    }
  };
  return (
    <div className="lang-picker" role="dialog" aria-labelledby="lang-picker-title">
      <div className="lang-picker-card paper-card">
        <img src="/brand/muse-symbol.png" alt="" className="lang-picker-logo" />
        <h1 id="lang-picker-title" className="display">
          选择语言 · Choose your language
        </h1>
        <p className="lang-picker-sub">
          界面、示例项目和工作流模板都会使用这个语言，之后可以在右上角切换。
          <br />
          The interface, the sample project and the workflow templates use this language. You can switch it later.
        </p>
        <div className="lang-picker-options">
          <button type="button" disabled={!!busy} onClick={() => choose('zh')} aria-busy={busy === 'zh'}>
            <b>简体中文</b>
            <span>中文界面与中文示例</span>
          </button>
          <button type="button" disabled={!!busy} onClick={() => choose('en')} aria-busy={busy === 'en'}>
            {/* nosemgrep: jsx-not-internationalized -- language endonym: shown before any language is chosen, each option in its own language */}
            <b>English</b>
            {/* nosemgrep: jsx-not-internationalized -- language endonym, as above */}
            <span>English interface and samples</span>
          </button>
        </div>
      </div>
    </div>
  );
}
