import { createContext } from 'react';

/** Actions needed by group frames */
export const GroupContext = createContext<{ rename(gid: string, label: string): void } | null>(null);
