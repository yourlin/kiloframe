import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Edge } from '@xyflow/react';
import type { WorkflowGraph } from '@kiloframe/shared';
import { fromFlow, type StudioFlowNode } from '../flow/graph';

const LIMIT = 100;
const SETTLE_MS = 350;

/**
 * Undo / redo (U6): records a step 350ms after canvas content (nodes, params, edges, positions; not selection or run state) changes,
 * so drags and continuous typing merge into one step. restore is provided by the editor (loads a snapshot back into the canvas).
 */
export function useHistory(nodes: StudioFlowNode[], edges: Edge[], restore: (g: WorkflowGraph) => void) {
  const key = useMemo(() => JSON.stringify(fromFlow(nodes, edges)), [nodes, edges]);
  const past = useRef<string[]>([]);
  const future = useRef<string[]>([]);
  const last = useRef<string | null>(null);
  const skip = useRef(false);
  const [depth, setDepth] = useState({ past: 0, future: 0 });
  const sync = () => setDepth({ past: past.current.length, future: future.current.length });

  useEffect(() => {
    if (last.current === null || skip.current) {
      skip.current = false;
      last.current = key;
      return;
    }
    if (key === last.current) return;
    const prev = last.current;
    const timer = setTimeout(() => {
      past.current.push(prev);
      if (past.current.length > LIMIT) past.current.shift();
      future.current = [];
      last.current = key;
      sync();
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [key]);

  const apply = useCallback(
    (snap: string) => {
      skip.current = true;
      last.current = snap;
      restore(JSON.parse(snap));
      sync();
    },
    [restore],
  );
  const undo = useCallback(() => {
    // Unsettled changes count as a step too: go straight back to the last settled state
    if (last.current !== null && key !== last.current) {
      future.current.push(key);
      apply(last.current);
      return true;
    }
    const prev = past.current.pop();
    if (prev === undefined) return false;
    future.current.push(key);
    apply(prev);
    return true;
  }, [key, apply]);
  const redo = useCallback(() => {
    const next = future.current.pop();
    if (next === undefined) return false;
    past.current.push(key);
    apply(next);
    return true;
  }, [key, apply]);
  /** Clear history when a new workflow is loaded */
  const reset = useCallback(() => {
    past.current = [];
    future.current = [];
    last.current = null;
    sync();
  }, []);
  return { undo, redo, reset, canUndo: depth.past > 0, canRedo: depth.future > 0 };
}
