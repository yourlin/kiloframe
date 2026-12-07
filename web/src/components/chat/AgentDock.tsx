import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { App as AntApp, Button, Input, Modal, Tooltip, Upload } from 'antd';
import {
  AppstoreOutlined,
  CloseOutlined,
  CompressOutlined,
  FireOutlined,
  FormOutlined,
  MinusOutlined,
  PushpinOutlined,
  RadarChartOutlined,
  ReadOutlined,
  ThunderboltOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { pick, registerStrings } from '../../lib/i18n';
import { ChatPanel, type ChatController } from './ChatPanel';
import { useQuery } from '@tanstack/react-query';
import { api, type Chat } from '../../lib/api';
import { useProject } from '../../lib/project';
import { useStudioEvent } from '../../lib/events';
import { ScriptSetter } from './ScriptSetter';
import { AGENT_MODES, withMode, type AgentMode } from './agentModes';
import '../../styles/outside.css';

registerStrings({
  zh: {
    dock: {
      title: 'Agent · 导演',
      fab: 'Agent',
      open: '打开 Agent',
      busy: 'Agent 正在工作中…',
      dock: '停靠到右侧',
      float: '浮动窗口',
      minimize: '收起',
      close: '关闭',
      start: '开始创作',
      setter: '剧本设定器',
      mode: '模式',
      free: '自由对话',
      ph: '说说你想创作什么，或点上方入口卡片开始…',
      phCanvas: '让 Agent 读画布、改节点或写剧本…',
      cards: {
        canvas: '感知画布开始创作',
        canvasSub: '读取当前画布，告诉你下一步',
        preset: '从爆款预设写剧本',
        presetSub: '8 个爆款方向，一键开写',
        adapt: '上传故事改编',
        adaptSub: '.txt / .md 或直接粘贴',
        optimize: '批量优化提示词',
        optimizeSub: '逐个检查生成节点的提示词',
      },
      msg: {
        canvas:
          '请先读取当前画布（工作流）的全部节点和连线，用几句话概括它在做什么、哪些节点还没跑或缺输入，然后给我 2–3 个继续创作的方向。',
        canvasNoWf: '请先看看本项目最近的工作流和素材，概括目前的创作进度，然后给我 2–3 个继续创作的方向。',
        optimize:
          '请逐个检查当前画布里所有图片 / 视频生成节点的提示词：按当前视频模型和图像模型的提示词规范（get_video_prompt_guide / get_guide）改写得更具体（主体、动作、镜头、光线、风格），保持各镜头角色外观一致。先列出每个节点的修改前后对比，等我确认后再保存工作流，不要运行。',
        adapt: '请把下面这个故事改编成短剧剧本：先给片名、人物和分集大纲，等我确认后再写第 1 集。\n\n<story>\n{{story}}\n</story>',
      },
      adaptTitle: '上传故事改编',
      adaptPh: '粘贴故事全文，或点上方上传 .txt / .md 文件',
      adaptUpload: '上传文件',
      adaptSend: '发给 Agent 改编',
      adaptTooLong: '故事过长，已截取前 {{n}} 字',
      selection: '对选中节点（{{n}}）',
      selectionHint: '开启后，消息会附上画布中选中节点的 id，Agent 只针对这些节点操作',
      selectionNote: '（只针对画布中选中的这些节点：{{list}}）',
    },
  },
  en: {
    dock: {
      title: 'Agent · Director',
      fab: 'Agent',
      open: 'Open agent',
      busy: 'Agent is working…',
      dock: 'Dock right',
      float: 'Float',
      minimize: 'Minimize',
      close: 'Close',
      start: 'Start',
      setter: 'Script setter',
      mode: 'Mode',
      free: 'Free chat',
      ph: 'Tell the agent what to create, or pick an entry card…',
      phCanvas: 'Ask the agent to read the canvas, edit nodes or write a script…',
      cards: {
        canvas: 'Start from the canvas',
        canvasSub: 'Reads the canvas and suggests next steps',
        preset: 'Script from a viral preset',
        presetSub: '8 proven directions, one click',
        adapt: 'Adapt an uploaded story',
        adaptSub: '.txt / .md or paste',
        optimize: 'Optimize all prompts',
        optimizeSub: 'Reviews every generation node’s prompt',
      },
      msg: {
        canvas:
          'Read every node and edge on the current canvas (workflow), summarize what it does and which nodes have not run or lack inputs, then suggest 2–3 directions to continue.',
        canvasNoWf:
          'Look at this project’s recent workflows and assets, summarize where things stand, then suggest 2–3 directions to continue.',
        optimize:
          'Review the prompt of every image / video generation node on the canvas and rewrite it per the prompt guides of the deployed video and image models (get_video_prompt_guide / get_guide) prompt guides: concrete subject, action, camera, light, style; keep characters consistent across shots. Show before / after per node and wait for my confirmation before saving the workflow; do not run it.',
        adapt:
          'Adapt the story below into a short-drama script: give the title, characters and episode outline first, then write episode 1 after I confirm.\n\n<story>\n{{story}}\n</story>',
      },
      adaptTitle: 'Adapt a story',
      adaptPh: 'Paste the story, or upload a .txt / .md file above',
      adaptUpload: 'Upload file',
      adaptSend: 'Send to agent',
      adaptTooLong: 'Story too long, kept the first {{n}} characters',
      selection: 'On selected nodes ({{n}})',
      selectionHint: 'When on, messages include the ids of the nodes selected on the canvas and the agent acts only on them',
      selectionNote: '(Only for these nodes selected on the canvas: {{list}})',
    },
  },
});

const STORE = 'kiloframe.agentDock';
const MAX_STORY = 20000;
interface Geo {
  docked: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Width when docked */
  dw: number;
}
// Default width must fit the header (auto/manual + director role + agent picker + new); narrower makes them overlap
const MIN_W = 480;
const DEFAULT_GEO: Geo = { docked: false, x: -1, y: -1, w: 560, h: 640, dw: 520 };
const loadGeo = (): Geo => {
  try {
    const g = { ...DEFAULT_GEO, ...JSON.parse(localStorage.getItem(STORE) ?? '{}') } as Geo;
    // The 420px width saved by older versions is too narrow: raise it to the minimum on read
    return { ...g, w: Math.max(g.w, MIN_W), dw: Math.max(g.dw, MIN_W) };
  } catch {
    return DEFAULT_GEO;
  }
};
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export interface AgentDockProps {
  /** Bound workflow (canvas / storyboard); empty means a project-level chat */
  workflowId?: string | null;
  /** Nodes currently selected on the canvas (U17 "for selected nodes…"); passed in by the canvas */
  selection?: { id: string; label?: string; type?: string }[];
  /** Externally posted message: when n changes, open the dock and fill the input (e.g. storyboard "Send to Agent") */
  prefill?: { text: string; n: number; send?: boolean } | null;
  /** Whether it starts expanded */
  defaultOpen?: boolean;
  /** Show the bottom-right launcher (hidden when the canvas "AI assistant" side tab is open, so it does not cover that input) */
  launcher?: boolean;
}

/**
 * Agent dock (U17 / U18 / U19): bottom-right launcher; when open it can dock right or float, move by dragging the title bar, and resize from the edges.
 * Reuses ChatPanel internally; adds entry cards, mode chips (original / adaptation / director, sent to the Agent as a prefix) and the script setter.
 */
const LAUNCHER_KEY = 'kiloframe.agentLauncherPos';
type LauncherPos = { right: number; bottom: number };
function clampLauncher(p: LauncherPos, el?: HTMLElement | null): LauncherPos {
  const w = el?.offsetWidth ?? 140;
  const h = el?.offsetHeight ?? 48;
  return {
    right: Math.round(Math.min(Math.max(8, p.right), window.innerWidth - w - 8)),
    bottom: Math.round(Math.min(Math.max(8, p.bottom), window.innerHeight - h - 8)),
  };
}
function loadLauncherPos(): LauncherPos {
  try {
    const p = JSON.parse(localStorage.getItem(LAUNCHER_KEY) ?? '');
    if (Number.isFinite(p?.right) && Number.isFinite(p?.bottom)) return clampLauncher(p);
  } catch {
    /* Default position */
  }
  return { right: 24, bottom: 24 };
}

export function AgentDock({ workflowId = null, selection = [], prefill, defaultOpen = false, launcher = true }: AgentDockProps) {
  const { t, i18n } = useTranslation();
  const { message } = AntApp.useApp();
  const [open, setOpen] = useState(defaultOpen);
  const [geo, setGeoState] = useState<Geo>(loadGeo);
  const [mode, setMode] = useState<AgentMode | null>(null);
  const [onSelection, setOnSelection] = useState(true);
  const [setter, setSetter] = useState<'custom' | 'presets' | null>(null);
  const [adaptOpen, setAdaptOpen] = useState(false);
  // Once a conversation exists, entry cards open from a title-bar button
  const [showCards, setShowCards] = useState(false);
  const [story, setStory] = useState('');
  const ctrl = useRef<ChatController | null>(null);
  // The launcher can be dragged anywhere on screen (saved locally and reused next time)
  const [launcherPos, setLauncherPos] = useState(loadLauncherPos);
  const launcherDragged = useRef(false);
  const startLauncherDrag = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    const sx = e.clientX;
    const sy = e.clientY;
    const start = launcherPos;
    let moved = false;
    let last = start;
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      if (!moved) el.setPointerCapture?.(e.pointerId);
      moved = true;
      last = clampLauncher({ right: start.right - dx, bottom: start.bottom - dy }, el);
      setLauncherPos(last);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (moved) {
        launcherDragged.current = true;
        localStorage.setItem(LAUNCHER_KEY, JSON.stringify(last));
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };
  // Launcher "running" state: ChatPanel is unmounted while collapsed, so track busy state of this canvas (or project) chat here
  const { projectId } = useProject();
  const { data: chats = [] } = useQuery({
    queryKey: ['chats', projectId, workflowId ?? ''],
    enabled: !!projectId,
    queryFn: () =>
      api<{ chats: Chat[] }>(`/api/projects/${projectId}/chats${workflowId ? `?workflowId=${workflowId}` : ''}`).then((r) => r.chats),
  });
  const [phases, setPhases] = useState<Record<string, string>>({});
  useStudioEvent('chat.status', (st: { chatId: string; phase: string }) => setPhases((p) => ({ ...p, [st.chatId]: st.phase })), []);
  const agentBusy = chats.some((c) => (phases[c.id] ? phases[c.id] !== 'idle' : !!c.busy));
  // Pending message: ChatPanel is not mounted yet right after opening, so hand it over on the next render
  const [pending, setPending] = useState<{ text: string; send: boolean } | null>(null);
  const geoRef = useRef(geo);
  useEffect(() => {
    geoRef.current = geo;
  }, [geo]);
  const setGeo = (g: Geo) => {
    setGeoState(g);
    localStorage.setItem(STORE, JSON.stringify(g));
  };

  // External post (prefill.n changed): open and fill (state adjusted during render)
  // A prefill that should auto-send on mount (new canvas from the unified entry) must also be handled, so the initial value stays empty
  // nosemgrep: react-props-in-state -- remembers the last prefill seen so a change is detected during render (React's previous-value pattern), not a copy that should follow the prop
  const [seenPrefill, setSeenPrefill] = useState(prefill?.send ? undefined : prefill?.n);
  if (prefill && prefill.n !== seenPrefill) {
    setSeenPrefill(prefill.n);
    setOpen(true);
    setPending({ text: prefill.text, send: !!prefill.send && !!prefill.text });
  }
  useEffect(() => {
    if (!pending || !open) return;
    // The chat panel is still creating / loading a session right after opening; post once the controller is ready (wait up to 15 s)
    let tries = 0;
    const h = setInterval(() => {
      const c = ctrl.current;
      if (!c && ++tries < 60) return;
      clearInterval(h);
      if (c) {
        if (pending.send) c.send(pending.text);
        else c.fill(pending.text);
      }
      setPending(null);
    }, 250);
    return () => clearInterval(h);
  }, [pending, open]);

  // Entry cards / setter: switch mode, then send. The message reaches ChatPanel in an effect after the next render,
  // by which time ChatPanel's send function has the new mode's transformOutgoing
  const deliver = (text: string, send = true, nextMode?: AgentMode | null) => {
    if (nextMode !== undefined) setMode(nextMode);
    setOpen(true);
    setPending({ text, send });
  };
  const transform = (text: string) => {
    let out = text;
    if (onSelection && selection.length)
      out += `\n\n${t('ui.dock.selectionNote', { list: selection.map((s) => `${s.label ?? s.id}（${s.id}${s.type ? ` · ${s.type}` : ''}）`).join('、') })}`;
    return withMode(mode, out, i18n.language);
  };

  // ---------- Drag / resize ----------
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const fx = geo.x < 0 ? vw - geo.w - 24 : clamp(geo.x, 0, vw - 120);
  const fy = geo.y < 0 ? vh - geo.h - 24 : clamp(geo.y, 0, vh - 60);
  const startDrag = (e: ReactPointerEvent, kind: 'move' | 'resize' | 'dockResize') => {
    if ((e.target as HTMLElement).closest('button, .ant-select, input') && kind === 'move') return;
    e.preventDefault();
    const sx = e.clientX,
      sy = e.clientY;
    const base = { ...geo, x: fx, y: fy };
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - sx,
        dy = ev.clientY - sy;
      if (kind === 'move') setGeoState({ ...base, x: clamp(base.x + dx, 0, vw - 120), y: clamp(base.y + dy, 0, vh - 60) });
      else if (kind === 'resize') setGeoState({ ...base, w: clamp(base.w + dx, MIN_W, vw - 16), h: clamp(base.h + dy, 360, vh - 16) });
      else setGeoState({ ...base, dw: clamp(base.dw - dx, MIN_W, Math.min(900, vw - 200)) });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      localStorage.setItem(STORE, JSON.stringify(geoRef.current));
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const cards = [
    {
      key: 'canvas',
      icon: <RadarChartOutlined />,
      onClick: () => deliver(t(workflowId ? 'dock.msg.canvas' : 'dock.msg.canvasNoWf'), true, 'director'),
    },
    { key: 'preset', icon: <FireOutlined />, onClick: () => setSetter('presets') },
    { key: 'adapt', icon: <ReadOutlined />, onClick: () => setAdaptOpen(true) },
    { key: 'optimize', icon: <ThunderboltOutlined />, onClick: () => deliver(t('dock.msg.optimize'), true, 'director') },
  ];
  const entryCards = (
    <div className="dock-cards">
      {cards.map((c) => (
        <button
          key={c.key}
          type="button"
          className="dock-card"
          onClick={() => {
            setShowCards(false);
            c.onClick();
          }}
        >
          <span className="dock-card-icon">{c.icon}</span>
          <b>{t(`dock.cards.${c.key}`)}</b>
          <span>{t(`dock.cards.${c.key}Sub`)}</span>
        </button>
      ))}
    </div>
  );
  const chips = (
    <div className="dock-chips" role="radiogroup" aria-label={t('ui.dock.mode')}>
      {AGENT_MODES.map((m) => (
        <button
          key={m.id}
          type="button"
          role="radio"
          aria-checked={mode === m.id}
          className={`dock-chip${mode === m.id ? ' is-on' : ''}`}
          onClick={() => setMode(mode === m.id ? null : m.id)}
        >
          {pick(m.label)}
        </button>
      ))}
      <Tooltip title={t('ui.dock.setter')}>
        <button type="button" className="dock-chip is-tool" onClick={() => setSetter('custom')}>
          <FormOutlined /> {t('ui.dock.setter')}
        </button>
      </Tooltip>
      {selection.length > 0 && (
        <Tooltip title={t('ui.dock.selectionHint')}>
          <button type="button" className={`dock-chip${onSelection ? ' is-on' : ''}`} onClick={() => setOnSelection(!onSelection)}>
            {t('ui.dock.selection', { n: selection.length })}
          </button>
        </Tooltip>
      )}
    </div>
  );

  const style = geo.docked ? { width: geo.dw } : { left: fx, top: fy, width: geo.w, height: geo.h };

  return (
    <>
      {!open && launcher && (
        <button
          type="button"
          className={`dock-launcher${agentBusy ? ' is-busy' : ''}`}
          style={{ right: launcherPos.right, bottom: launcherPos.bottom }}
          onPointerDown={startLauncherDrag}
          onClick={() => {
            // The browser also fires click after a drag: do not open if it was dragged
            if (launcherDragged.current) launcherDragged.current = false;
            else setOpen(true);
          }}
          aria-label={t('ui.dock.open')}
          aria-busy={agentBusy}
          title={agentBusy ? t('ui.dock.busy') : undefined}
        >
          <img src="/brand/muse-symbol.png" alt="" />
          <span>{t('ui.dock.fab')}</span>
        </button>
      )}
      {open && (
        <section className={`agent-dock ${geo.docked ? 'is-docked' : 'is-floating'}`} style={style} aria-label={t('ui.dock.title')}>
          <header className="dock-head" onPointerDown={(e) => !geo.docked && startDrag(e, 'move')}>
            <b className="display">{t('ui.dock.title')}</b>
            <span style={{ flex: 1 }} />
            <Tooltip title={t('ui.dock.start')}>
              <Button
                size="small"
                type={showCards ? 'primary' : 'text'}
                icon={<AppstoreOutlined />}
                onClick={() => setShowCards(!showCards)}
              />
            </Tooltip>
            <Tooltip title={geo.docked ? t('ui.dock.float') : t('ui.dock.dock')}>
              <Button
                size="small"
                type="text"
                icon={geo.docked ? <CompressOutlined /> : <PushpinOutlined />}
                onClick={() => setGeo({ ...geo, docked: !geo.docked })}
              />
            </Tooltip>
            <Tooltip title={t('ui.dock.minimize')}>
              <Button size="small" type="text" icon={<MinusOutlined />} onClick={() => setOpen(false)} />
            </Tooltip>
            <Tooltip title={t('ui.dock.close')}>
              <Button
                size="small"
                type="text"
                icon={<CloseOutlined />}
                onClick={() => {
                  setOpen(false);
                  setMode(null);
                }}
              />
            </Tooltip>
          </header>
          {showCards && <div className="dock-cards-pop">{entryCards}</div>}
          <div className="dock-body">
            <ChatPanel
              compact
              workflowId={workflowId}
              suggestions={[]}
              transformOutgoing={transform}
              welcomeExtra={entryCards}
              senderHeader={chips}
              controllerRef={ctrl}
              hideTitle
              placeholder={t(workflowId ? 'dock.phCanvas' : 'dock.ph')}
            />
          </div>
          {geo.docked ? (
            <div className="dock-resize-left" onPointerDown={(e) => startDrag(e, 'dockResize')} />
          ) : (
            <div className="dock-resize" onPointerDown={(e) => startDrag(e, 'resize')} />
          )}
        </section>
      )}
      <ScriptSetter
        open={!!setter}
        defaultTab={setter ?? 'custom'}
        onClose={() => setSetter(null)}
        onSubmit={(p) => deliver(p, true, 'original')}
      />
      <Modal
        open={adaptOpen}
        title={t('ui.dock.adaptTitle')}
        onCancel={() => setAdaptOpen(false)}
        okText={t('ui.dock.adaptSend')}
        okButtonProps={{ disabled: !story.trim() }}
        onOk={() => {
          deliver(t('dock.msg.adapt', { story: story.trim(), interpolation: { escapeValue: false } }), true, 'adapt');
          setAdaptOpen(false);
          setStory('');
        }}
      >
        <Upload
          accept=".txt,.md,.markdown,text/plain,text/markdown"
          showUploadList={false}
          beforeUpload={(file) => {
            file.text().then((txt) => {
              if (txt.length > MAX_STORY) message.warning(t('ui.dock.adaptTooLong', { n: MAX_STORY }));
              setStory(txt.slice(0, MAX_STORY));
            });
            return false;
          }}
        >
          <Button icon={<UploadOutlined />} style={{ marginBottom: 8 }}>
            {t('ui.dock.adaptUpload')}
          </Button>
        </Upload>
        <Input.TextArea
          value={story}
          onChange={(e) => setStory(e.target.value.slice(0, MAX_STORY))}
          placeholder={t('ui.dock.adaptPh')}
          autoSize={{ minRows: 8, maxRows: 18 }}
          showCount
          maxLength={MAX_STORY}
        />
      </Modal>
    </>
  );
}
