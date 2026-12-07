import { createContext } from 'react';
import type { MediaRef } from '@kiloframe/shared';

/** Actions the canvas provides to node cards / floating panels (stable function refs that read the latest canvas state) */
export interface CanvasApi {
  /** Set one param */
  setParam(nodeId: string, key: string, value: unknown): void;
  setLabel(nodeId: string, label: string): void;
  /** Open a node result in the large viewer (mark regions on images, grab frames from videos) */
  openViewer(nodeId: string, index?: number): void;
  /** Expand the floating panel into a large dialog */
  openEditor(nodeId: string): void;
  /** Open the right-hand inspector (advanced params) */
  openInspector(nodeId: string): void;
  /** Generic node: switch mode (swap to the matching existing node type) */
  switchMode(nodeId: string, modeId: string): void;
  /** Empty node "Try:" suggestions */
  applyTry(nodeId: string, tryId: string): void;
  /** Derive a new node from a frame grab / marked region of a node output */
  grabFrame(nodeId: string, media: MediaRef, at: 'first' | 'last' | 'time', time?: number): void;
  markImage(nodeId: string, media: MediaRef, marks: { x: number; y: number }[]): void;
}
export const CanvasContext = createContext<CanvasApi | null>(null);

/** Current canvas (node stars are keyed `${workflowId}:${nodeId}`) */
export const CanvasMetaContext = createContext<{ workflowId: string; projectId: string | null }>({ workflowId: '', projectId: null });
