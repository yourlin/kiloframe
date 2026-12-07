import { createContext } from 'react';
import type { MediaRef, PortType, QuickAction } from '@kiloframe/shared';

/** Provided by the editor: create and connect a downstream node after nodeId via a quick action */
export const QuickActionContext = createContext<((nodeId: string, action: QuickAction & { fromPort: string }) => void) | null>(null);

/** Nodes the current node can @ reference (excluding itself and downstream, to avoid cycles) */
export interface RefCandidate {
  id: string;
  label: string;
  port: PortType;
  /** The node's current result (for reference chip thumbnails) */
  media?: MediaRef;
}
export const RefContext = createContext<RefCandidate[] | null>(null);

/** The node's connected inputs (shown as chips above the prompt, one per upstream edge) */
export interface InputChip {
  port: string;
  portLabel: string;
  source: string;
  sourceLabel: string;
  type: PortType;
  media?: MediaRef;
}
export const InputChipsContext = createContext<InputChip[] | null>(null);
