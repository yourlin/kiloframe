export type Appearance = 'paper' | 'cinematic';
export const APPEARANCE_KEY = 'kiloframe.appearance';
export const DEFAULT_APPEARANCE: Appearance = 'paper';

export function readAppearance(storage?: Pick<Storage, 'getItem'>): Appearance {
  try {
    const value = storage?.getItem(APPEARANCE_KEY);
    return value === 'cinematic' ? value : DEFAULT_APPEARANCE;
  } catch {
    return DEFAULT_APPEARANCE;
  }
}
export function writeAppearance(appearance: Appearance, storage?: Pick<Storage, 'setItem'>): void {
  try {
    storage?.setItem(APPEARANCE_KEY, appearance);
  } catch {
    /* Appearance still works when storage is unavailable. */
  }
}
