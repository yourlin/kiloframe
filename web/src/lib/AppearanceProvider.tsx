import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { savePrefs } from './i18n';
import { DEFAULT_APPEARANCE, readAppearance, writeAppearance, APPEARANCE_KEY, type Appearance } from './appearance';

const AppearanceContext = createContext<{
  appearance: Appearance;
  setAppearance(value: Appearance): void;
  applyFromAccount(value: Appearance): void;
}>({
  appearance: DEFAULT_APPEARANCE,
  setAppearance: () => {},
  applyFromAccount: () => {},
});

function initialAppearance() {
  try {
    return readAppearance(window.localStorage);
  } catch {
    return DEFAULT_APPEARANCE;
  }
}
function applyAppearance(appearance: Appearance) {
  document.documentElement.dataset.theme = appearance;
  document.documentElement.style.colorScheme = appearance === 'paper' ? 'light' : 'dark';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', appearance === 'paper' ? '#F7F3EC' : '#151719');
}
export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [appearance, setValue] = useState<Appearance>(initialAppearance);
  useLayoutEffect(() => {
    applyAppearance(appearance);
    try {
      writeAppearance(appearance, window.localStorage);
    } catch {
      /* Storage access itself may be restricted. */
    }
  }, [appearance]);
  useEffect(() => {
    const synchronize = (event: StorageEvent) => {
      if (event.key === APPEARANCE_KEY || event.key === null) setValue(initialAppearance());
    };
    window.addEventListener('storage', synchronize);
    return () => window.removeEventListener('storage', synchronize);
  }, []);
  // User switches theme: remember locally and save to account prefs; after login PrefsSync applies the account theme via applyFromAccount (no write-back)
  const setAppearance = (value: Appearance) => {
    setValue(value);
    savePrefs({ appearance: value });
  };
  return (
    <AppearanceContext.Provider value={{ appearance, setAppearance, applyFromAccount: setValue }}>{children}</AppearanceContext.Provider>
  );
}
export const useAppearance = () => useContext(AppearanceContext);
