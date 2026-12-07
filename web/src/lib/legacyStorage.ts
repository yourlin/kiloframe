// Before the rename (Muse Studio), browser prefs used muse.* keys: copy them to kiloframe.* on first load (existing new keys are not overwritten).
// Must be the first import in main.tsx: i18n, appearance and other modules read these keys at import time.
try {
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k?.startsWith('muse.')) continue;
    const nk = `kiloframe.${k.slice('muse.'.length)}`;
    if (localStorage.getItem(nk) === null) localStorage.setItem(nk, localStorage.getItem(k) ?? '');
  }
} catch {
  /* Ignore when localStorage is unavailable (e.g. private mode) */
}
export {};
