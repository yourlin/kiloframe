import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { preferredView, setWorkflowView, viewPath, wizardView } from '../lib/viewPref';
import { returnsToWork } from '../lib/openOnCanvas';
import { ModeSwitch } from '../components/ModeSwitch';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  addEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type IsValidConnection,
  type NodeChange,
} from '@xyflow/react';
import {
  App as AntApp,
  Badge,
  Button,
  Divider,
  Flex,
  Input,
  InputNumber,
  List,
  Modal,
  Popover,
  Progress,
  Segmented,
  Space,
  Spin,
  Tabs,
  Tooltip,
  Upload,
} from 'antd';
import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  DownloadOutlined,
  PlayCircleOutlined,
  SaveOutlined,
  UploadOutlined,
  WarningOutlined,
  AppstoreOutlined,
  SettingOutlined,
  CloseOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  NODE_TYPE_MAP,
  defaultParams,
  portsCompatible,
  dependencyEdges,
  validateGraph,
  type GraphIssue,
  genericOf,
  quickActionsFor,
  type MediaRef,
  type QuickAction,
  type WorkflowGraph,
} from '@kiloframe/shared';
import { WorkflowCoverPicker, CoverButton } from '../components/WorkflowCoverPicker';
import { api, apiPages, type Workflow } from '../lib/api';
import { useTask } from '../lib/hooks';
import { useStudioEvent } from '../lib/events';
import { StatusTag } from '../components/TaskProgressCard';
import { ChatPanel } from '../components/chat/ChatPanel';
import { AgentDock } from '../components/chat/AgentDock';
import { StudioNode } from '../components/flow/StudioNode';
import { NodePalette, DND_MIME } from '../components/flow/NodePalette';
import { Inspector } from '../components/flow/Inspector';
import { StoryboardActions } from '../components/flow/StoryboardActions';
import { InputChipsContext, QuickActionContext, RefContext, type InputChip, type RefCandidate } from '../components/flow/contexts';
import { CanvasContext, CanvasMetaContext, type CanvasApi } from '../components/canvas/context';
import { MediaViewer } from '../components/canvas/MediaViewer';
import { markPos, nodeMedia, outputText, portOfMedia } from '../components/canvas/media';
import {
  addNodeTo,
  compatibleInput,
  connect,
  makeNode,
  readNodeDrag,
  deriveNode,
  duplicateWithEdges,
  groupFrames,
  groupNodes,
  renameGroup,
  switchNodeType,
  ungroupNodes,
  upstreamOf,
  type FlowGraph,
} from '../components/canvas/ops';
import type { Task } from '../lib/api';
import { useHistory } from '../components/canvas/useHistory';
import { usePref, isTypingTarget } from '../components/canvas/prefs';
import { ShortcutHelp } from '../components/canvas/ShortcutHelp';
import { FindNode } from '../components/canvas/FindNode';
import { GroupFrame } from '../components/canvas/GroupFrame';
import { GroupContext } from '../components/canvas/groupContext';
import { CanvasTools } from '../components/canvas/CanvasTools';
import { BottomBar } from '../components/canvas/BottomBar';
import { AllTools } from '../components/canvas/AllTools';
import { AssetsDrawer, CharactersDrawer, RunsDrawer, ASSET_DRAG_MIME, CHARACTER_DRAG_MIME } from '../components/canvas/CanvasDrawers';
import { CanvasSwitcher } from '../components/canvas/CanvasSwitcher';
import type { CanvasTool } from '../components/canvas/tools';
import { AddNodeMenu, type AddMenuState, type AddPick } from '../components/canvas/AddNodeMenu';
import { pick, uiLang } from '../lib/i18n';
import {
  toFlow,
  fromFlow,
  styledEdge,
  newNodeId,
  autoLayout,
  sourcePortType,
  CATEGORY_COLOR,
  type StudioFlowNode,
} from '../components/flow/graph';
import '../i18n/workflow';
import '../components/module/ModuleShell'; // Batch-candidate strings (studio.*)

const nodeTypes = { studio: StudioNode, groupFrame: GroupFrame };

function Editor() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { message, modal } = AntApp.useApp();
  const rf = useReactFlow();
  const wrapper = useRef<HTMLDivElement>(null);

  const {
    data: wf,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ['workflow', id],
    enabled: !!id,
    queryFn: () => api<{ workflow: Workflow }>(`/api/workflows/${id}`).then((r) => r.workflow),
  });
  const [nodes, setNodes, onNodesChange] = useNodesState<StudioFlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [coverOpen, setCoverOpen] = useState(false);
  const [name, setName] = useState('');
  const [dirty, setDirty] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [issues, setIssues] = useState<GraphIssue[]>([]);
  const [runTaskId, setRunTaskId] = useState<string | null>(null);
  const [draws, setDraws] = useState(1);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState('inspector');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  useEffect(() => {
    const closePanels = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPaletteOpen(false);
        setInspectorOpen(false);
      }
    };
    window.addEventListener('keydown', closePanels);
    return () => window.removeEventListener('keydown', closePanels);
  }, []);
  const loadedRef = useRef<string | null>(null);
  // Latest canvas state (read by stable callbacks to avoid stale closures)
  const gRef = useRef<FlowGraph>({ nodes, edges });
  useLayoutEffect(() => {
    gRef.current = { nodes, edges };
  }, [nodes, edges]);
  const commit = useCallback(
    (g: FlowGraph) => {
      gRef.current = g;
      setNodes(g.nodes);
      setEdges(g.edges);
      setDirty(true);
    },
    [setNodes, setEdges],
  );
  const [viewer, setViewer] = useState<{ nodeId: string; index: number } | null>(null);
  const [editorNode, setEditorNode] = useState<string | null>(null);

  // Undo / redo (U6)
  const restore = useCallback(
    (g: WorkflowGraph) => {
      const f = toFlow(g);
      setNodes(f.nodes);
      setEdges(f.edges);
      setDirty(true);
    },
    [setNodes, setEdges],
  );
  const history = useHistory(nodes, edges, restore);
  const resetHistory = history.reset;
  // Canvas preferences (U5)
  const [hideEdges, setHideEdges] = usePref('hideEdges', false);
  const [snap, setSnap] = usePref('snap', true);
  // Node params live either in the right sidebar (default) or a popover under the node; popover mode hides the sidebar for a wider canvas
  const [paramMode, setParamMode] = usePref<'sidebar' | 'popup'>('paramMode', 'sidebar');
  const panelOn = paramMode === 'popup';
  const setPanelOn = (v: boolean) => setParamMode(v ? 'popup' : 'sidebar');
  const paramModeRef = useRef(paramMode);
  paramModeRef.current = paramMode;
  const [tool, setTool] = usePref<'hand' | 'select'>('tool', 'hand');
  const [keysOpen, setKeysOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [addMenu, setAddMenu] = useState<AddMenuState | null>(null);
  const [agentPrefill, setAgentPrefill] = useState<{ text: string; n: number; send?: boolean } | null>(null);
  // Unified entry: Home "Create" opens a new canvas with ?agent=<description> → open the Agent dock and auto-send (once, then drop the param)
  // `?agent=1`: the message waits in session storage (older links carry the text itself)
  const agentParam = searchParams.get('agent');
  const agentAsk = agentParam === '1' ? sessionStorage.getItem(`kf-ask:${id}`) : agentParam;
  const [handledAsk, setHandledAsk] = useState<string | null>(null);
  if (agentAsk && wf && agentAsk !== handledAsk) {
    setHandledAsk(agentAsk);
    setAgentPrefill({ text: agentAsk, n: (agentPrefill?.n ?? 0) + 1, send: true });
    sessionStorage.removeItem(`kf-ask:${id}`);
  }
  useEffect(() => {
    if (!agentAsk || handledAsk !== agentAsk) return;
    setSearchParams(
      (p) => {
        p.delete('agent');
        return p;
      },
      { replace: true },
    );
  }, [agentAsk, handledAsk, setSearchParams]);
  const [drawer, setDrawer] = useState<'assets' | 'chars' | 'runs' | 'tools' | null>(null);
  const lastMouse = useRef<{ x: number; y: number } | null>(null);

  const load = useCallback(
    (w: Workflow) => {
      resetHistory();
      const f = toFlow(w.graph);
      setNodes(f.nodes);
      setEdges(f.edges);
      setName(w.name);
      setDirty(false);
      setIssues([]);
      loadedRef.current = w.id;
    },
    [setNodes, setEdges, resetHistory],
  );
  useEffect(() => {
    if (wf && loadedRef.current !== wf.id) {
      load(wf);
      // Storyboard "Edit on canvas" returns with ?node=<nodeId>: select and center that node
      const focus = searchParams.get('node');
      setTimeout(() => {
        const n = focus ? rf.getNode(focus) : undefined;
        if (!n) {
          rf.fitView({ padding: 0.2, duration: 300 });
          return;
        }
        setNodes((ns) => ns.map((x) => (x.selected === (x.id === n.id) ? x : { ...x, selected: x.id === n.id })));
        setSelectedId(n.id);
        rf.setCenter(n.position.x + 130, n.position.y + 120, { zoom: 1, duration: 400 });
      }, 80);
    }
  }, [wf, load, rf, searchParams, setNodes]);
  // Opened without a target (?node / ?agent): go to the view this workflow was last used in
  useEffect(() => {
    if (wf && !searchParams.toString()) {
      const v = preferredView(wf.id, wf.graph);
      if (v !== 'canvas') nav(viewPath(wf.id, v), { replace: true });
    }
  }, [wf, searchParams, nav]);

  const tidyRef = useRef<() => void>(() => {});
  // AI assistant changed the workflow → reload
  useStudioEvent(
    'workflow',
    (d) => {
      if (d.id !== id || d.source !== 'agent') return;
      refetch().then((r) => {
        if (r.data) {
          load(r.data);
          // Auto-tidy canvases built / edited by the agent: wait for nodes to render real heights, then lay out (autosaves after)
          setTimeout(() => tidyRef.current(), 350);
          message.info(t('ui.wf.updatedByAgent'));
        }
      });
    },
    [id, load],
  );

  // Run-state overlay: show the latest run of this canvas by default (in-node previews)
  const { data: wfTasks } = useQuery({
    queryKey: ['tasks', wf?.projectId, 'workflow', id],
    enabled: !!wf?.projectId && !!id,
    queryFn: () => apiPages<Task>(`/api/projects/${wf!.projectId}/tasks?workflowId=${id}&limit=30`, 'tasks').then((r) => r.tasks),
  });
  const shownTaskId = runTaskId ?? wfTasks?.[0]?.id ?? null;
  const { data: runTask } = useTask(shownTaskId);
  // When running only selected nodes, the others keep showing their previous results
  const [baseTaskId, setBaseTaskId] = useState<string | null>(null);
  const { data: baseTask } = useTask(baseTaskId);
  const runStates = useMemo(() => ({ ...(baseTask?.nodeStates ?? {}), ...(runTask?.nodeStates ?? {}) }), [baseTask, runTask]);
  const frames = useMemo(() => groupFrames(nodes), [nodes]);
  const selCount = nodes.reduce((k, n) => k + (n.selected ? 1 : 0), 0);
  const viewNodes = useMemo(() => {
    const bad = new Set(issues.map((i) => i.nodeId).filter(Boolean));
    return nodes.map((n) => {
      const panel = panelOn && n.id === selectedId && selCount <= 1;
      return {
        ...n,
        data: {
          ...n.data,
          run: runStates[n.id],
          invalid: bad.has(n.id),
          panel,
          connected: panel ? edges.filter((e) => e.target === n.id).map((e) => e.targetHandle ?? '') : undefined,
        },
      };
    });
  }, [nodes, edges, runStates, issues, selectedId, selCount, panelOn]);
  // Group frames go first (rendered beneath nodes)
  const flowNodes = useMemo(
    () =>
      [
        ...frames.map((f) => ({
          id: `grp:${f.id}`,
          type: 'groupFrame',
          position: { x: f.x, y: f.y },
          data: { label: f.label, gid: f.id, w: f.w, h: f.h },
          selectable: false,
          deletable: false,
          draggable: true,
        })),
        ...viewNodes,
      ] as unknown as StudioFlowNode[],
    [frames, viewNodes],
  );
  const flowEdges = useMemo(() => (hideEdges ? edges.map((e) => ({ ...e, hidden: true })) : edges), [edges, hideEdges]);
  const groupApi = useMemo(() => ({ rename: (gid: string, label: string) => commit(renameGroup(gRef.current, gid, label)) }), [commit]);
  const onFlowNodesChange = (c: NodeChange<StudioFlowNode>[]) => {
    const isFrame = (x: NodeChange<StudioFlowNode>) => 'id' in x && String(x.id).startsWith('grp:');
    for (const x of c) {
      if (!isFrame(x) || x.type !== 'position' || !x.position) continue;
      const gid = x.id.slice(4);
      const to = x.position;
      setNodes((ns) => {
        const f = groupFrames(ns).find((g) => g.id === gid);
        if (!f) return ns;
        const dx = to.x - f.x,
          dy = to.y - f.y;
        if (!dx && !dy) return ns;
        const members = new Set(f.members);
        return ns.map((n) => (members.has(n.id) ? { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } } : n));
      });
      markDirty();
    }
    const rest = c.filter((x) => !isFrame(x));
    onNodesChange(rest);
    if (rest.some((x) => x.type === 'position' || x.type === 'remove')) markDirty();
  };

  const graph = useCallback((): WorkflowGraph => fromFlow(nodes, edges), [nodes, edges]);
  const markDirty = () => setDirty(true);

  // Autosave: any change (nodes, edges, params, name) saves after 1.2 s idle; unsaved changes are flushed when leaving the page
  const rev = useRef(0);
  useEffect(() => {
    rev.current += 1;
  }, [nodes, edges, name]);
  const saveRef = useRef(save);
  const pendingRef = useRef<{ dirty: boolean; body: { name: string; graph: WorkflowGraph } } | null>(null);
  useLayoutEffect(() => {
    saveRef.current = save;
    pendingRef.current = { dirty, body: { name, graph: graph() } };
  });
  useEffect(() => {
    if (!dirty || saving || !wf) return;
    const h = setTimeout(() => void saveRef.current(true), 1200);
    return () => clearTimeout(h);
  }, [dirty, saving, nodes, edges, name, wf]);
  useEffect(() => {
    if (!id) return;
    const flush = () => {
      const p = pendingRef.current;
      if (!p?.dirty) return;
      pendingRef.current = { ...p, dirty: false };
      void fetch(`/api/workflows/${id}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(p.body),
        credentials: 'same-origin',
        keepalive: true,
      });
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush(); // on route change (unmount)
    };
  }, [id]);

  async function save(silent = false) {
    if (!id) return false;
    const sent = rev.current;
    setSaving(true);
    try {
      const r = await api<{ workflow: Workflow; issues: GraphIssue[] }>(`/api/workflows/${id}`, {
        method: 'PUT',
        body: { name, graph: graph() },
      });
      // Changed again while saving: stay dirty so the next autosave picks it up
      if (rev.current === sent) setDirty(false);
      setIssues(r.issues ?? []);
      qc.setQueryData(['workflow', id], r.workflow);
      qc.invalidateQueries({ queryKey: ['workflows'] });
      if (!silent) message.success(t('ui.wf.saveOk'));
      return true;
    } catch (e) {
      message.error((e as Error).message);
      return false;
    } finally {
      setSaving(false);
    }
  }
  async function run() {
    const g = graph();
    const found = validateGraph(g, uiLang());
    setIssues(found);
    if (found.length) {
      message.error(t('ui.wf.issues'));
      return;
    }
    if (!(await save(true))) return;
    try {
      const r = await api<{ taskId: string; taskIds?: string[] }>(`/api/workflows/${id}/run`, { method: 'POST', body: { count: draws } });
      setBaseTaskId(null);
      setRunTaskId(r.taskId);
      qc.invalidateQueries({ queryKey: ['tasks', wf?.projectId, 'workflow', id] });
      message.success(draws > 1 ? t('ui.module.submittedN', { n: draws }) : t('ui.wf.runOk'));
    } catch (e: any) {
      message.error(e.issues?.map((i: any) => i.message).join('；') || e.message);
    }
  }
  function check() {
    const found = validateGraph(graph(), uiLang());
    setIssues(found);
    if (!found.length) message.success(t('ui.wfx.valid'));
  }

  // Run selected (Enter): selected nodes plus all their upstream, submitted as a separate run
  async function runSelected() {
    const ids = gRef.current.nodes.filter((n) => n.selected).map((n) => n.id);
    if (!ids.length) {
      message.info(t('canvas.run.none'));
      return;
    }
    const need = upstreamOf(gRef.current, ids);
    const g = fromFlow(
      nodes.filter((n) => need.has(n.id)),
      edges.filter((e) => need.has(e.source) && need.has(e.target)),
    );
    const found = validateGraph(g, uiLang());
    setIssues(found);
    if (found.length) {
      message.error(t('ui.wf.issues'));
      return;
    }
    modal.confirm({
      title: t('canvas.run.selected'),
      content: t('canvas.run.confirm', { n: need.size }),
      onOk: async () => {
        if (!(await save(true))) return;
        try {
          const r = await api<{ taskId: string }>(`/api/workflows/${id}/run`, { method: 'POST', body: { graph: g, count: 1 } });
          setBaseTaskId(shownTaskId);
          setRunTaskId(r.taskId);
          qc.invalidateQueries({ queryKey: ['tasks', wf?.projectId, 'workflow', id] });
          message.success(t('ui.wf.runOk'));
        } catch (e: any) {
          message.error(e.issues?.map((i: any) => i.message).join('；') || e.message);
        }
      },
    });
  }
  const tidy = () => {
    commit({ nodes: autoLayout(gRef.current.nodes, gRef.current.edges), edges: gRef.current.edges });
    setTimeout(() => rf.fitView({ padding: 0.2, duration: 300 }), 50);
  };
  tidyRef.current = tidy;
  const undo = () => {
    if (!history.undo()) message.info(t('canvas.history.nothing'));
  };
  const selIds = () => gRef.current.nodes.filter((n) => n.selected).map((n) => n.id);
  const groupSel = () => {
    const ids = selIds();
    if (!ids.length) return message.info(t('canvas.group.needSel'));
    const n = groupFrames(gRef.current.nodes).length + 1;
    commit(groupNodes(gRef.current, ids, t('canvas.group.default', { n })));
    message.success(t('canvas.group.grouped', { n: ids.length }));
  };
  const ungroupSel = () => {
    const ids = selIds();
    if (!ids.length) return message.info(t('canvas.group.needSel'));
    commit(ungroupNodes(gRef.current, ids));
    message.success(t('canvas.group.ungrouped'));
  };
  const duplicateSel = (ids = selIds()) => {
    if (!ids.length) return;
    const r = duplicateWithEdges(gRef.current, ids);
    commit(r.graph);
    setSelectedId(r.newIds[0] ?? null);
  };
  const focusNode = (nid: string) => {
    const n = gRef.current.nodes.find((x) => x.id === nid);
    if (!n) return;
    setNodes((ns) => ns.map((x) => (x.selected === (x.id === nid) ? x : { ...x, selected: x.id === nid })));
    setSelectedId(nid);
    rf.setCenter(n.position.x + 130, n.position.y + 120, { zoom: Math.max(rf.getZoom(), 0.9), duration: 400 });
  };
  const openAddMenu = (client?: { x: number; y: number }, from?: AddMenuState['from']) => {
    const box = wrapper.current?.getBoundingClientRect();
    if (!box) return;
    const c = client ?? lastMouse.current ?? { x: box.left + box.width / 2, y: box.top + box.height / 3 };
    // Keep the menu inside the canvas where possible
    const x = Math.max(8, Math.min(c.x - box.left, box.width - 350));
    const y = Math.max(8, Math.min(c.y - box.top, box.height - 470));
    setAddMenu({ x, y, flow: rf.screenToFlowPosition(c), from });
  };

  // Add-node menu pick: create at the menu position; auto-connect when opened from an edge
  const pickAdd = (p: AddPick) => {
    const st = addMenu;
    if (!st) return;
    const node = makeNode(p.type, gRef.current.nodes, { x: st.flow.x - 130, y: st.flow.y - 20 }, p.params);
    let g = addNodeTo(gRef.current, node);
    if (st.from) {
      const port = compatibleInput(p.type, st.from.type);
      if (port) g = connect(g, st.from.nodeId, st.from.handle, node.id, port);
      node.data.fresh = false;
    }
    commit(g);
    setSelectedId(node.id);
    setAddMenu(null);
  };

  // Shortcuts (U4): ignored inside inputs / modals
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        save();
        return;
      }
      if (isTypingTarget(e.target)) return;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) history.redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        history.redo();
        return;
      }
      if (mod) return;
      if (e.altKey && e.shiftKey && e.code === 'KeyF') {
        e.preventDefault();
        tidy();
        return;
      }
      if (e.altKey) return;
      const k = e.key;
      if (k === 'Tab') {
        e.preventDefault();
        openAddMenu();
      } else if (k === 'g' || k === 'G') {
        if (e.shiftKey) ungroupSel();
        else groupSel();
      } else if (k === 'd' || k === 'D') duplicateSel();
      else if (k === 'f' || k === 'F') {
        e.preventDefault();
        setFindOpen(true);
      } else if (k === '0') rf.fitView({ padding: 0.2, duration: 300 });
      else if (k === 'Enter') {
        e.preventDefault();
        runSelected();
      } else if (k === 'v' || k === 'V') setTool('select');
      else if (k === 'h' || k === 'H') setTool('hand');
      else if (k === '?') setKeysOpen(true);
      else if (k === 'Escape') setAddMenu(null);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  // New node: placed slightly above canvas center (a fresh empty node shows "Try:")
  const addNode = useCallback(
    (type: string, position?: { x: number; y: number }, params?: Record<string, unknown>, label?: string) => {
      const box = wrapper.current?.getBoundingClientRect();
      const pos =
        position ??
        rf.screenToFlowPosition({ x: (box?.left ?? 0) + (box?.width ?? 800) / 2 - 130, y: (box?.top ?? 0) + (box?.height ?? 600) / 3 });
      const node = makeNode(type, gRef.current.nodes, pos, params, label);
      commit(addNodeTo(gRef.current, node));
      setSelectedId(node.id);
      setTab('inspector');
      return node.id;
    },
    [rf, commit],
  );
  // "All tools" item: derive from and connect to the selected node, otherwise create an empty node
  const [recentTools, setRecentTools] = usePref<string[]>('recentTools', []);
  const [pinnedTools, setPinnedTools] = usePref<string[]>('pinnedTools', []);
  const applyTool = (tool: CanvasTool) => {
    setRecentTools([tool.id, ...recentTools.filter((x) => x !== tool.id)].slice(0, 8));
    const sel = gRef.current.nodes.filter((n) => n.selected);
    const tspec = NODE_TYPE_MAP[tool.type];
    if (sel.length === 1 && tspec) {
      const src = sel[0];
      for (const out of NODE_TYPE_MAP[src.data.type]?.outputs ?? []) {
        const port = tool.port
          ? tspec.inputs.find((p) => p.id === tool.port && portsCompatible(out.type, p.type))?.id
          : compatibleInput(tool.type, out.type);
        if (!port) continue;
        const r = deriveNode(gRef.current, src.id, out.id, tool.type, port, tool.params);
        if (r) {
          commit(r.graph);
          setSelectedId(r.id);
          return;
        }
      }
    }
    addNode(tool.type, undefined, tool.params);
  };

  // Node toolbar: create a connected downstream node to the right of the selection (staggered down on repeated derives)
  const quickAdd = useCallback(
    (srcId: string, a: QuickAction & { fromPort: string }) => {
      const r = deriveNode(gRef.current, srcId, a.fromPort, a.to, a.toPort, a.params);
      if (!r) return;
      commit(r.graph);
      setSelectedId(r.id);
      setTab('inspector');
    },
    [commit],
  );

  // After a storyboard node runs: expand each shot into a first frame → video branch, all merging into one film node
  const expandStoryboard = useCallback(
    (srcId: string, shotsJson: string) => {
      const src = nodes.find((n) => n.id === srcId);
      if (!src) return;
      let sb: {
        aspect?: string;
        title?: string;
        shots: { seconds: number; first_frame_prompt: string; video_prompt: string; line?: string }[];
      };
      try {
        sb = JSON.parse(shotsJson);
      } catch {
        message.error(t('ui.sb.bad'));
        return;
      }
      const shots = (sb.shots ?? []).slice(0, 8);
      if (!shots.length) return;
      const all: StudioFlowNode[] = nodes.map((n) => ({ ...n, selected: false }));
      const newEdges: Edge[] = [];
      const add = (type: string, x: number, y: number, params: Record<string, unknown>, label?: string) => {
        const id = newNodeId(type, all);
        all.push({
          id,
          type: 'studio',
          position: { x, y },
          data: { type, params: { ...defaultParams(type, uiLang()), ...params }, label },
        });
        return id;
      };
      const link = (s: string, sh: string, tg: string, th: string) =>
        newEdges.push({ id: `${s}.${sh}-${tg}.${th}`, source: s, sourceHandle: sh, target: tg, targetHandle: th });
      const x0 = src.position.x + 380,
        y0 = src.position.y;
      const aspect = sb.aspect ?? '16:9';
      const vids: string[] = [];
      shots.forEach((sh, i) => {
        const y = y0 + i * 300;
        const img = add(
          'image.generate',
          x0,
          y,
          { prompt: sh.first_frame_prompt, aspect, num_images: 1 },
          `${t('ui.sb.shot', { n: i + 1 })} · ${t('ui.sb.frame')}`,
        );
        const vid = add(
          'video.generate',
          x0 + 340,
          y,
          { task: 'fl2va', prompt: sh.video_prompt, duration_seconds: sh.seconds, aspect_ratio: aspect },
          t('ui.sb.shot', { n: i + 1 }),
        );
        link(img, 'image', vid, 'first_frame');
        vids.push(vid);
      });
      const lines = shots.map((s) => s.line?.trim()).filter(Boolean);
      const mid = y0 + ((shots.length - 1) * 300) / 2;
      const film = add('edit.compose', x0 + 700, mid, { subtitles: lines.join('\n') }, sb.title || undefined);
      vids.forEach((v, i) => link(v, 'video', film, `clip_${i + 1}`));
      const save = add('output.save', x0 + 1040, mid, { name: sb.title || t('ui.sb.film') });
      link(film, 'video', save, 'media');
      setNodes(all);
      setEdges((es) => [...es, ...newEdges.map((e) => styledEdge(e, { nodes: all.map((n) => ({ id: n.id, data: n.data })) }))]);
      markDirty();
      message.success(t('ui.sb.expanded', { n: shots.length }));
      setTimeout(() => rf.fitView({ padding: 0.15, duration: 400 }), 50);
    },
    [nodes, setNodes, setEdges, rf, message, t],
  );

  // Drop onto canvas: palette nodes / library assets (asset node) / characters (character node, U14)
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const pos = rf.screenToFlowPosition({ x: e.clientX - 130, y: e.clientY - 20 });
    const node = readNodeDrag(e.dataTransfer.getData(DND_MIME));
    if (node && NODE_TYPE_MAP[node.type]) {
      addNode(node.type, pos, node.params);
      return;
    }
    try {
      const a = e.dataTransfer.getData(ASSET_DRAG_MIME);
      if (a) {
        const { assetId, kind } = JSON.parse(a);
        if (NODE_TYPE_MAP[`input.${kind}`]) addNode(`input.${kind}`, pos, { assetId });
        return;
      }
      const c = e.dataTransfer.getData(CHARACTER_DRAG_MIME);
      if (c) {
        const { id: cid, name: cname } = JSON.parse(c);
        addNode('input.character', pos, { characterId: cid }, cname);
      }
    } catch {}
  };

  const isValidConnection: IsValidConnection<Edge> = useCallback(
    (c) => {
      if (c.source === c.target) return false;
      const s = nodes.find((n) => n.id === c.source),
        tn = nodes.find((n) => n.id === c.target);
      const sp = sourcePortType(s?.data.type, c.sourceHandle);
      const tp = tn ? NODE_TYPE_MAP[tn.data.type]?.inputs.find((p) => p.id === c.targetHandle)?.type : undefined;
      return !!sp && !!tp && portsCompatible(sp, tp);
    },
    [nodes],
  );

  const onConnect = useCallback(
    (c: Connection) => {
      setEdges((es) => {
        // One edge per input: replace the old edge
        const rest = es.filter((e) => !(e.target === c.target && e.targetHandle === c.targetHandle));
        const eid = `${c.source}.${c.sourceHandle}-${c.target}.${c.targetHandle}`;
        return addEdge(styledEdge({ ...c, id: eid } as Edge, { nodes: nodes.map((n) => ({ id: n.id, data: n.data })) }), rest);
      });
      markDirty();
    },
    [nodes, setEdges],
  );

  const selected = nodes.find((n) => n.id === selectedId) ?? null;
  // Nodes the current node can @-reference: has outputs, not itself, not downstream of it (would form a cycle)
  const refCandidates = useMemo<RefCandidate[]>(() => {
    if (!selectedId) return [];
    const g = fromFlow(nodes, edges);
    const down = new Set<string>([selectedId]);
    const deps = dependencyEdges(g);
    for (let grew = true; grew;) {
      grew = false;
      for (const e of deps)
        if (down.has(e.source) && !down.has(e.target)) {
          down.add(e.target);
          grew = true;
        }
    }
    return nodes
      .filter((n) => !down.has(n.id))
      .flatMap((n) => {
        const spec = NODE_TYPE_MAP[n.data.type];
        const port = spec?.outputs[0];
        const media = nodeMedia(n.data.type, n.data.params, runStates[n.id])[0];
        return port ? [{ id: n.id, label: n.data.label || pick(spec.title), port: port.type, media }] : [];
      });
  }, [nodes, edges, selectedId, runStates]);
  // Connected inputs of the current node (shown as chips above the prompt)
  const inputChips = useMemo<InputChip[]>(() => {
    const n = nodes.find((x) => x.id === selectedId);
    const spec = n && NODE_TYPE_MAP[n.data.type];
    if (!n || !spec) return [];
    return spec.inputs.flatMap((p) => {
      const e = edges.find((x) => x.target === n.id && x.targetHandle === p.id);
      const src = e && nodes.find((x) => x.id === e.source);
      if (!e || !src) return [];
      const sspec = NODE_TYPE_MAP[src.data.type];
      const media = nodeMedia(src.data.type, src.data.params, runStates[src.id]);
      const out = runStates[src.id]?.outputs?.[e.sourceHandle ?? ''];
      return [
        {
          port: p.id,
          portLabel: pick(p.label),
          source: src.id,
          sourceLabel: src.data.label || (sspec ? pick(sspec.title) : src.id),
          type: p.type,
          media: media.find((m) => out && typeof out === 'object' && (out as any).assetId === m.assetId) ?? media[0],
        },
      ];
    });
  }, [nodes, edges, selectedId, runStates]);
  const runStatesRef = useRef(runStates);
  useLayoutEffect(() => {
    runStatesRef.current = runStates;
  }, [runStates]);

  // Canvas actions for node cards / floating panel (stable refs, read latest state internally)
  const canvasApi = useMemo<CanvasApi>(() => {
    const touch = (nid: string, f: (d: StudioFlowNode['data']) => StudioFlowNode['data']) => {
      setNodes((ns) => ns.map((n) => (n.id === nid ? { ...n, data: { ...f(n.data), fresh: false } } : n)));
      setDirty(true);
    };
    const portFor = (nid: string, m: MediaRef) => {
      const n = gRef.current.nodes.find((x) => x.id === nid);
      const spec = n && NODE_TYPE_MAP[n.data.type];
      return portOfMedia(runStatesRef.current[nid]?.outputs, m) ?? spec?.outputs.find((p) => p.type === m.kind)?.id;
    };
    const select = (g: FlowGraph, nid: string): FlowGraph => ({
      ...g,
      nodes: g.nodes.map((n) => (n.selected === (n.id === nid) ? n : { ...n, selected: n.id === nid })),
    });
    return {
      setParam: (nid, key, value) => touch(nid, (d) => ({ ...d, params: { ...d.params, [key]: value } })),
      setLabel: (nid, label) => touch(nid, (d) => ({ ...d, label })),
      openViewer: (nid, index = 0) => setViewer({ nodeId: nid, index }),
      openEditor: (nid) => {
        setSelectedId(nid);
        setEditorNode(nid);
      },
      openInspector: (nid) => {
        setSelectedId(nid);
        // No sidebar in popover mode: "Advanced" opens the full-params modal instead
        if (paramModeRef.current === 'popup') {
          setEditorNode(nid);
          return;
        }
        setTab('inspector');
        setInspectorOpen(true);
      },
      switchMode: (nid, modeId) => {
        const n = gRef.current.nodes.find((x) => x.id === nid);
        const mode = n && genericOf(n.data.type)?.modes.find((m) => m.id === modeId);
        if (!mode) return;
        const r = switchNodeType(gRef.current, nid, mode.type, mode.params);
        commit(r.graph);
        message.info(t('canvas.mode.switched', { mode: pick(mode.label) }));
        if (r.dropped) message.warning(t('canvas.mode.dropped', { n: r.dropped }));
      },
      applyTry: (nid, tryId) => {
        const n = gRef.current.nodes.find((x) => x.id === nid);
        const g = n && genericOf(n.data.type);
        const tr = g?.tries.find((x) => x.id === tryId);
        const mode = tr && g?.modes.find((m) => m.id === tr.mode);
        if (!tr || !mode) return;
        let next = switchNodeType(gRef.current, nid, mode.type, { ...(mode.params ?? {}), ...(tr.params ?? {}) }).graph;
        const qa = tr.then ? quickActionsFor(mode.type).find((a) => a.id === tr.then) : undefined;
        if (qa) next = deriveNode(next, nid, qa.fromPort, qa.to, qa.toPort, qa.params)?.graph ?? next;
        commit(select(next, nid));
        setSelectedId(nid);
      },
      grabFrame: (nid, m, at, time) => {
        const port = portFor(nid, m);
        const r =
          port && deriveNode(gRef.current, nid, port, 'video.frame', 'video', { at, ...(at === 'time' ? { time: time ?? 0 } : {}) });
        if (r) commit(r.graph);
      },
      markImage: (nid, m, marks) => {
        const port = portFor(nid, m);
        const prompt = [
          t('canvas.viewer.markPrompt'),
          ...marks.map((k, i) => t('canvas.viewer.markItem', { n: i + 1, pos: t(`canvas.pos.${markPos(k)}`), x: k.x, y: k.y })),
        ].join('\n');
        const r = port && deriveNode(gRef.current, nid, port, 'image.generate', 'image', { prompt });
        if (r) {
          commit(r.graph);
          setSelectedId(r.id);
          message.success(t('canvas.viewer.marked'));
        }
      },
    };
  }, [setNodes, commit, message, t]);
  const canvasMeta = useMemo(() => ({ workflowId: id ?? '', projectId: wf?.projectId ?? null }), [id, wf?.projectId]);
  const viewerNode = viewer ? nodes.find((n) => n.id === viewer.nodeId) : undefined;
  const updateNode = (nid: string, patch: Partial<StudioFlowNode['data']>) => {
    setNodes((ns) => ns.map((n) => (n.id === nid ? { ...n, data: { ...n.data, ...patch } } : n)));
    markDirty();
  };
  const deleteNode = (nid: string) => {
    setNodes((ns) => ns.filter((n) => n.id !== nid));
    setEdges((es) => es.filter((e) => e.source !== nid && e.target !== nid));
    setSelectedId(null);
    markDirty();
  };
  const duplicateNode = (nid: string) => duplicateSel([nid]);

  function exportJson() {
    const blob = new Blob([JSON.stringify({ name, graph: graph() }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${name || 'workflow'}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  function importJson(file: File) {
    file.text().then((txt) => {
      try {
        const j = JSON.parse(txt);
        const g: WorkflowGraph = j.graph ?? j;
        if (!Array.isArray(g.nodes) || !Array.isArray(g.edges)) throw new Error();
        const f = toFlow(g);
        setNodes(f.nodes);
        setEdges(f.edges);
        if (j.name) setName(j.name);
        markDirty();
        message.success(t('ui.wfx.imported'));
        setTimeout(() => rf.fitView({ padding: 0.2 }), 50);
      } catch {
        message.error(t('ui.wfx.invalidJson'));
      }
    });
    return false;
  }

  // About to redirect to another view (the effect above): render none of the canvas. Its own Guided / Workflow switch
  // would otherwise stay on screen while the next page's code loads, and a click on "Workflow" there does nothing
  if (isLoading || !wf || (!searchParams.toString() && preferredView(wf.id, wf.graph) !== 'canvas'))
    return (
      <Flex align="center" justify="center" style={{ height: '100%' }}>
        <Spin />
      </Flex>
    );
  const runActive = runTask && (runTask.status === 'running' || runTask.status === 'queued');

  return (
    <CanvasContext.Provider value={canvasApi}>
      <CanvasMetaContext.Provider value={canvasMeta}>
        <RefContext.Provider value={refCandidates}>
          <InputChipsContext.Provider value={inputChips}>
            <div
              className={`workflow-editor${paletteOpen ? ' palette-open' : ''}${inspectorOpen ? ' inspector-open' : ''}${panelOn ? ' params-popup' : ''}`}
            >
              <WorkflowCoverPicker
                target={coverOpen && id ? { kind: 'workflow', id, name, coverUrl: wf?.coverUrl } : null}
                onClose={() => setCoverOpen(false)}
              />
              <div className="editor-palette">
                <Button
                  className="editor-panel-close"
                  type="text"
                  icon={<CloseOutlined />}
                  onClick={() => setPaletteOpen(false)}
                  aria-label={t('ui.common.close')}
                />
                <NodePalette
                  onAdd={(type, params) => {
                    addNode(type, undefined, params);
                    setPaletteOpen(false);
                  }}
                  onAllTools={() => setDrawer('tools')}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0 }}>
                {/* Toolbar */}
                <Flex className="editor-toolbar" align="center" gap={8} wrap>
                  <Button
                    className="editor-mobile-toggle"
                    icon={<AppstoreOutlined />}
                    onClick={() => {
                      setPaletteOpen(!paletteOpen);
                      setInspectorOpen(false);
                    }}
                    aria-expanded={paletteOpen}
                    aria-label={t('ui.refine.editorNodes')}
                  />
                  <Button
                    className="editor-mobile-toggle"
                    icon={<SettingOutlined />}
                    onClick={() => {
                      setInspectorOpen(!inspectorOpen);
                      setPaletteOpen(false);
                    }}
                    aria-expanded={inspectorOpen}
                    aria-label={t('ui.refine.editorInspector')}
                  />
                  <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => nav('/workflows')} aria-label="back" />
                  <Input
                    className="editor-workflow-name"
                    aria-label={t('ui.wf.name')}
                    variant="borderless"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      markDirty();
                    }}
                    style={{ fontFamily: 'var(--display)', fontSize: 22, maxWidth: 200 }}
                  />
                  <ModeSwitch
                    size="small"
                    value="workflow"
                    onChange={async (m) => {
                      if (m !== 'wizard' || !id || (dirty && !(await save(true)))) return;
                      // Opened from a work page: back to that work's newest version
                      const latest = wfTasks?.find((x) => x.status === 'succeeded') ?? wfTasks?.[0];
                      if (returnsToWork(id) && latest) return nav(`/works/${latest.id}`);
                      const v = wizardView(graph());
                      setWorkflowView(id, v);
                      nav(viewPath(id, v));
                    }}
                  />
                  <Tooltip title={t('ui.canvas.paramMode.label')}>
                    <Segmented
                      size="small"
                      value={paramMode}
                      aria-label={t('ui.canvas.paramMode.label')}
                      options={[
                        { value: 'sidebar', label: t('ui.canvas.paramMode.sidebar') },
                        { value: 'popup', label: t('ui.canvas.paramMode.popup') },
                      ]}
                      onChange={(v) => setParamMode(v as 'sidebar' | 'popup')}
                    />
                  </Tooltip>
                  {wf.projectId && id && (
                    <CanvasSwitcher
                      projectId={wf.projectId}
                      current={id}
                      beforeSwitch={() => (dirty ? save(true) : Promise.resolve(true))}
                    />
                  )}
                  <Badge
                    status={dirty || saving ? 'processing' : 'success'}
                    text={<span className="mono">{t(dirty || saving ? 'wfx.autosaving' : 'wfx.autosaved')}</span>}
                  />
                  <div style={{ flex: 1 }} />
                  <Popover
                    trigger="click"
                    title={issues.length ? t('ui.wf.issues') : t('ui.wfx.valid')}
                    content={
                      issues.length ? (
                        <List
                          size="small"
                          style={{ maxWidth: 360 }}
                          dataSource={issues}
                          renderItem={(i) => (
                            <List.Item
                              style={{ cursor: i.nodeId ? 'pointer' : undefined }}
                              onClick={() => {
                                if (i.nodeId) {
                                  setSelectedId(i.nodeId);
                                  setTab('inspector');
                                }
                              }}
                            >
                              <WarningOutlined style={{ color: 'var(--danger)', marginRight: 6 }} />
                              {i.message}
                            </List.Item>
                          )}
                        />
                      ) : null
                    }
                  >
                    <Button
                      icon={issues.length ? <WarningOutlined style={{ color: 'var(--danger)' }} /> : <CheckCircleOutlined />}
                      onClick={check}
                    >
                      {t('ui.wfx.validate')}
                      {issues.length ? ` (${issues.length})` : ''}
                    </Button>
                  </Popover>
                  <Tooltip title={t('ui.wf.export')}>
                    <Button icon={<DownloadOutlined />} onClick={exportJson} />
                  </Tooltip>
                  <Upload accept="application/json,.json" showUploadList={false} beforeUpload={importJson}>
                    <Tooltip title={t('ui.wf.import')}>
                      <Button icon={<UploadOutlined />} />
                    </Tooltip>
                  </Upload>
                  <CoverButton onClick={() => setCoverOpen(true)} />
                  <Divider orientation="vertical" />
                  <Button icon={<SaveOutlined />} loading={saving} onClick={() => save()}>
                    {t('ui.common.save')}
                  </Button>
                  <Tooltip title={t('ui.studio.drawsHint')}>
                    <Space.Compact>
                      <Button disabled style={{ color: 'var(--ink-2)', cursor: 'default' }}>
                        {t('ui.studio.draws')} ×
                      </Button>
                      <InputNumber
                        min={1}
                        max={20}
                        precision={0}
                        value={draws}
                        onChange={(v) => setDraws(Number(v) || 1)}
                        style={{ width: 64 }}
                      />
                    </Space.Compact>
                  </Tooltip>
                  <Button className="editor-run" type="primary" icon={<PlayCircleOutlined />} loading={!!runActive} onClick={run}>
                    {t('ui.common.run')}
                  </Button>
                </Flex>
                {runTask && (
                  <Flex
                    align="center"
                    gap={12}
                    style={{ padding: '6px 14px', borderBottom: '1px solid var(--rule)', background: 'var(--paper-2)' }}
                  >
                    <span className="eyebrow">{t('ui.wfx.runProgress')}</span>
                    <StatusTag status={runTask.status} />
                    <Progress
                      className="groove-progress"
                      style={{ flex: 1, margin: 0 }}
                      percent={Math.round(runTask.progress * 100)}
                      size="small"
                      status={runTask.status === 'failed' ? 'exception' : runActive ? 'active' : undefined}
                      strokeColor={CATEGORY_COLOR.music}
                    />
                    <Button size="small" type="link" onClick={() => nav(`/works/${runTask.id}`)}>
                      {t('ui.wfx.runLink')}
                    </Button>
                  </Flex>
                )}
                <div
                  ref={wrapper}
                  style={{ flex: 1, minHeight: 0, position: 'relative' }}
                  onMouseMove={(e) => {
                    lastMouse.current = { x: e.clientX, y: e.clientY };
                  }}
                  onDoubleClick={(e) => {
                    if ((e.target as HTMLElement).classList.contains('react-flow__pane')) openAddMenu({ x: e.clientX, y: e.clientY });
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                  }}
                  onDrop={onDrop}
                >
                  <GroupContext.Provider value={groupApi}>
                    <QuickActionContext.Provider value={quickAdd}>
                      <ReactFlow<StudioFlowNode, Edge>
                        nodes={flowNodes}
                        edges={flowEdges}
                        nodeTypes={nodeTypes}
                        onNodesChange={onFlowNodesChange}
                        onEdgesChange={(c) => {
                          onEdgesChange(c);
                          if (c.some((x) => x.type === 'remove')) markDirty();
                        }}
                        onConnect={onConnect}
                        onConnectEnd={(ev, cs) => {
                          // Edge dropped on empty space: open the add-node menu listing only compatible nodes
                          if (cs.isValid || cs.toNode || !cs.fromNode || cs.fromHandle?.type !== 'source') return;
                          const type = sourcePortType((cs.fromNode.data as StudioFlowNode['data']).type, cs.fromHandle.id);
                          const p = 'changedTouches' in ev ? ev.changedTouches[0] : ev;
                          if (type)
                            openAddMenu({ x: p.clientX, y: p.clientY }, { nodeId: cs.fromNode.id, handle: cs.fromHandle.id ?? '', type });
                        }}
                        isValidConnection={isValidConnection}
                        onSelectionChange={({ nodes: sel }) => setSelectedId(sel[0]?.id ?? null)}
                        onNodesDelete={() => setSelectedId(null)}
                        snapToGrid={snap}
                        panOnDrag={tool === 'hand' ? true : [1, 2]}
                        selectionOnDrag={tool === 'select'}
                        zoomOnDoubleClick={false}
                        snapGrid={[20, 20]}
                        deleteKeyCode={['Backspace', 'Delete']}
                        minZoom={0.2}
                        maxZoom={1.8}
                        defaultEdgeOptions={{ type: 'smoothstep' }}
                        proOptions={{ hideAttribution: true }}
                      >
                        <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="var(--canvas-dot)" />
                        <BottomBar
                          tool={tool}
                          pinned={pinnedTools}
                          onTool={setTool}
                          onAdd={() => openAddMenu()}
                          onAssets={() => setDrawer('assets')}
                          onCharacters={() => setDrawer('chars')}
                          onAllTools={() => setDrawer('tools')}
                          onHistory={() => setDrawer('runs')}
                          onKeys={() => setKeysOpen(true)}
                          onAgent={() => setAgentPrefill({ text: '', n: (agentPrefill?.n ?? 0) + 1 })}
                          onUseTool={applyTool}
                        />
                        <CanvasTools
                          hideEdges={hideEdges}
                          snap={snap}
                          panel={panelOn}
                          canUndo={history.canUndo || dirty}
                          canRedo={history.canRedo}
                          onUndo={undo}
                          onRedo={history.redo}
                          onLayout={tidy}
                          onHideEdges={setHideEdges}
                          onSnap={setSnap}
                          onPanel={setPanelOn}
                        />
                        <Controls position="bottom-left" />
                        <MiniMap
                          pannable
                          zoomable
                          position="bottom-right"
                          nodeColor={(n) =>
                            n.type === 'groupFrame'
                              ? 'transparent'
                              : CATEGORY_COLOR[NODE_TYPE_MAP[(n.data as any).type]?.category ?? 'input']
                          }
                          style={{ background: 'var(--card)', border: '1px solid var(--rule)' }}
                        />
                      </ReactFlow>
                    </QuickActionContext.Provider>
                  </GroupContext.Provider>
                  <AgentDock
                    workflowId={id}
                    prefill={agentPrefill}
                    launcher={tab !== 'copilot'}
                    selection={nodes.filter((n) => n.selected).map((n) => ({ id: n.id, label: n.data.label, type: n.data.type }))}
                  />
                  {addMenu && (
                    <AddNodeMenu
                      state={addMenu}
                      onClose={() => setAddMenu(null)}
                      onPick={pickAdd}
                      onHistory={() => {
                        setAddMenu(null);
                        setDrawer('assets');
                      }}
                      onAllTools={() => {
                        setAddMenu(null);
                        setDrawer('tools');
                      }}
                    />
                  )}
                  {nodes.length === 0 && (
                    <div className="editor-empty-state">
                      <AppstoreOutlined />
                      <h2>{t('ui.wfx.emptyCanvas')}</h2>
                      <p>{t('ui.refine.editorHelp')}</p>
                      <Button className="editor-mobile-toggle" onClick={() => setPaletteOpen(true)}>
                        {t('ui.refine.editorNodes')}
                      </Button>
                    </div>
                  )}
                </div>
              </div>

              <div className="editor-inspector">
                <Button
                  className="editor-panel-close"
                  type="text"
                  icon={<CloseOutlined />}
                  onClick={() => setInspectorOpen(false)}
                  aria-label={t('ui.common.close')}
                />
                <Tabs
                  activeKey={tab}
                  onChange={setTab}
                  style={{ height: '100%', display: 'flex', flexDirection: 'column' }}
                  tabBarStyle={{ padding: '0 14px', margin: 0 }}
                  items={[
                    {
                      key: 'inspector',
                      label: t('ui.wf.inspector'),
                      children: (
                        <div className="editor-inspector-pane">
                          <RefContext.Provider value={refCandidates}>
                            <Inspector
                              node={selected}
                              edges={edges}
                              onParams={(nid, params) => updateNode(nid, { params })}
                              onLabel={(nid, label) => updateNode(nid, { label })}
                              onDelete={deleteNode}
                              onDuplicate={duplicateNode}
                              extra={
                                selected?.data.type === 'agent.storyboard' ? (
                                  <StoryboardActions
                                    shots={runTask?.nodeStates?.[selected.id]?.outputs?.shots as string | undefined}
                                    script={runTask?.nodeStates?.[selected.id]?.outputs?.script as string | undefined}
                                    onExpand={(json) => expandStoryboard(selected.id, json)}
                                  />
                                ) : null
                              }
                            />
                          </RefContext.Provider>
                        </div>
                      ),
                    },
                    {
                      key: 'copilot',
                      label: t('ui.wf.copilot'),
                      children: (
                        <div className="editor-copilot-pane">
                          {dirty && (
                            <div style={{ padding: '6px 14px', fontSize: 12, color: 'var(--gold)' }}>
                              <Space>
                                <WarningOutlined />
                                {t('ui.wfx.saveFirst')}
                                <Button size="small" onClick={() => save()}>
                                  {t('ui.common.save')}
                                </Button>
                              </Space>
                            </div>
                          )}
                          <div style={{ flex: 1, minHeight: 0 }}>
                            <ChatPanel
                              workflowId={id}
                              compact
                              height="100%"
                              suggestions={[t('ui.wfx.s1'), t('ui.wfx.s2'), t('ui.wfx.s3'), t('ui.wfx.s4')]}
                            />
                          </div>
                        </div>
                      ),
                    },
                  ]}
                />
              </div>
              <ShortcutHelp open={keysOpen} onClose={() => setKeysOpen(false)} />
              <AllTools
                open={drawer === 'tools'}
                recent={recentTools}
                pinned={pinnedTools}
                onClose={() => setDrawer(null)}
                onUse={applyTool}
                onPin={setPinnedTools}
              />
              <AssetsDrawer
                open={drawer === 'assets'}
                projectId={wf.projectId}
                workflowId={id ?? ''}
                nodes={nodes}
                onLocate={focusNode}
                onClose={() => setDrawer(null)}
                onPick={(a) => NODE_TYPE_MAP[`input.${a.kind}`] && addNode(`input.${a.kind}`, undefined, { assetId: a.id })}
              />
              <CharactersDrawer
                open={drawer === 'chars'}
                onClose={() => setDrawer(null)}
                onPick={(c) => addNode('input.character', undefined, { characterId: c.id }, c.name)}
              />
              <RunsDrawer
                open={drawer === 'runs'}
                tasks={wfTasks ?? []}
                current={shownTaskId}
                onClose={() => setDrawer(null)}
                onPick={(tid) => {
                  setBaseTaskId(null);
                  setRunTaskId(tid);
                }}
              />
              <FindNode open={findOpen} nodes={nodes} onClose={() => setFindOpen(false)} onPick={focusNode} />
              {/* Node result viewer (image region marking / video frame grab) */}
              <MediaViewer
                open={!!viewerNode}
                title={viewerNode ? viewerNode.data.label || pick(NODE_TYPE_MAP[viewerNode.data.type]?.title ?? { zh: '', en: '' }) : ''}
                media={viewerNode ? nodeMedia(viewerNode.data.type, viewerNode.data.params, runStates[viewerNode.id]) : []}
                text={viewerNode ? outputText(runStates[viewerNode.id]?.outputs) : undefined}
                index={viewer?.index ?? 0}
                onIndex={(i) => viewer && setViewer({ ...viewer, index: i })}
                onClose={() => setViewer(null)}
                onGrab={viewerNode ? (m, at, time) => canvasApi.grabFrame(viewerNode.id, m, at, time) : undefined}
                onMark={viewerNode ? (m, marks) => canvasApi.markImage(viewerNode.id, m, marks) : undefined}
              />
              {/* Floating panel "Expand" modal: all params */}
              <Modal
                open={!!editorNode && !!nodes.find((n) => n.id === editorNode)}
                onCancel={() => setEditorNode(null)}
                footer={null}
                width={720}
                title={t('canvas.panel.editorTitle')}
                destroyOnHidden
              >
                <Inspector
                  node={nodes.find((n) => n.id === editorNode) ?? null}
                  edges={edges}
                  onParams={(nid, params) => updateNode(nid, { params })}
                  onLabel={(nid, label) => updateNode(nid, { label })}
                  onDelete={(nid) => {
                    deleteNode(nid);
                    setEditorNode(null);
                  }}
                  onDuplicate={duplicateNode}
                />
              </Modal>
            </div>
          </InputChipsContext.Provider>
        </RefContext.Provider>
      </CanvasMetaContext.Provider>
    </CanvasContext.Provider>
  );
}

export default function WorkflowEditor() {
  const { id } = useParams<{ id: string }>();
  // Switching canvas (another workflow in the project) remounts the editor, resetting undo history, run state, etc.
  return (
    <ReactFlowProvider key={id}>
      <Editor />
    </ReactFlowProvider>
  );
}
