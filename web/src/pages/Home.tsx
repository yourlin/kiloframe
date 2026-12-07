import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { App as AntApp, Button, Input } from 'antd';
import {
  ArrowRightOutlined,
  PictureOutlined,
  VideoCameraOutlined,
  CustomerServiceOutlined,
  ArrowUpOutlined,
  BulbOutlined,
  LoadingOutlined,
  PlaySquareOutlined,
  CodeSandboxOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { useProject } from '../lib/project';
import { registerStrings } from '../lib/i18n';
import { useTasks } from '../lib/hooks';
import { WorkflowBaseChip, WorkflowPick, type WorkflowBase } from '../components/compose/WorkflowPick';
import { useMotionStyles } from '../components/motion/hooks';
import { ModeSwitch } from '../components/ModeSwitch';
import { ComposePrefs, LookCards } from '../components/compose/ComposePrefs';
import { DEFAULT_DRAFT, askOf, type Draft, type Kind } from '../components/compose/draft';
import { SlateCard } from '../components/compose/SlateCard';
import { useMusicPlugins } from '../components/compose/musicPlugins';
import { setUiMode, setWorkflowView, uiMode, viewPath, type UiMode } from '../lib/viewPref';
import { AddMaterials, pasteFiles, MaterialList } from '../components/compose/Attachments';
import { useAttachments } from '../components/compose/useAttachments';
import { attachmentsAsk } from '../components/compose/materials';

registerStrings({
  zh: {
    agentx: {
      mode: 'Agent',
      modeHint: 'Agent 会根据你的描述判断要做图像、视频还是音乐，信息不够时一步步问你，或帮你补齐参数',
      web: '允许联网',
      webSuffix: '（如有需要，可以联网检索相关资料后再创作）',
      empty: '你好，我想创作点东西，请一步步引导我。',
      quick: '试试这些',
      q: [
        '帮我写一首歌，我来告诉你主题',
        '做一条 15 秒的产品宣传短视频',
        '生成一张小红书封面图',
        '先帮我查查资料，再做一条科普短视频',
        '做一支 MV：歌曲 + 封面 + 视频',
        '我也不知道做什么，给我点灵感',
      ],
      motionQ: ['用代码动画做一支 30 秒讲解片，主题是：', '把这组数据做成数据叙事动画：', '做一支发布会风格的软件产品介绍动画：'],
      starting: '正在连接 Agent…',
      musicPrefix: '【音乐】',
      hint: '写下想法会新建一张画布：选 Agent 时由 Agent 在画布上搭好整条流程，选图像 / 视频直接放好生成节点。',
    },
    home2: {
      title: {
        agent: '想做点什么？',
        image: '想画一张什么样的图？',
        video: '想做一段什么样的视频？',
        music: '想写一首什么样的歌？',
      },
      sub: {
        agent: '写一句话就够了。Agent 会判断要做图、视频还是歌，查资料、写稿、搭好流程，再交给模型生成。',
        image: '写下画面：主体、场景、光线、风格。会新建一张画布并放好生图节点。',
        video: '写下镜头：发生什么、怎么运镜、多长。会新建一张画布并放好视频节点。',
        music: '写下主题或歌词，Agent 会补齐曲风和结构，再生成整首歌。',
      },
      active: '{{n}} 个任务正在进行',
      more: '从模板开始',
    },
  },
  en: {
    agentx: {
      mode: 'Agent',
      modeHint:
        'The agent decides whether this is an image, video or song, asks step by step when details are missing, or fills them in for you',
      web: 'Web research',
      webSuffix: ' (feel free to research the web first if useful)',
      empty: 'Hi, I would like to create something — please guide me step by step.',
      quick: 'Try these',
      q: [
        'Write a song with me — I will tell you the theme',
        'Make a 15-second product promo video',
        'Create a social media cover image',
        'Research a topic first, then make an explainer video',
        'Make a music video: song + cover + video',
        'I have no idea yet — inspire me',
      ],
      motionQ: [
        'Make a 30-second code-animated explainer about: ',
        'Turn this data into an animated data story: ',
        'Make a keynote-style software product animation: ',
      ],
      starting: 'Connecting to the agent…',
      musicPrefix: '[Music] ',
      hint: 'Your idea opens a new canvas: with Agent, the agent builds the whole flow on it; Image / Video drop in a ready generate node.',
    },
    home2: {
      title: {
        agent: 'What would you like to make?',
        image: 'What should the picture be?',
        video: 'What should the video show?',
        music: 'What should the song be about?',
      },
      sub: {
        agent:
          'One sentence is enough. The agent works out whether it is an image, a video or a song, researches, writes, builds the flow and hands it to the models.',
        image: 'Describe the picture: subject, setting, light, style. A new canvas opens with an image node ready.',
        video: 'Describe the shot: what happens, how the camera moves, how long. A new canvas opens with a video node ready.',
        music: 'Give a theme or lyrics; the agent fills in the style and structure and generates the whole song.',
      },
      active: '{{n}} tasks in progress',
      more: 'Start from a template',
    },
  },
});

const icons: Record<Kind, React.ReactNode> = {
  agent: <VideoCameraOutlined />,
  image: <PictureOutlined />,
  video: <PlaySquareOutlined />,
  music: <CustomerServiceOutlined />,
  model3d: <CodeSandboxOutlined />,
};
const KINDS: Kind[] = ['agent', 'image', 'video', 'music', 'model3d'];

/**
 * Create page (Slate-style composer): one question, one input, a kind, a few optional choices and a clapperboard overview.
 * Guided mode (default) opens the guided view and hands the brief + choices to the agent; Workflow mode opens the canvas.
 */
export default function Home() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { projectId } = useProject();
  // The brief and choices survive a reload (per project) until the work starts
  const [d, setD] = useState<Draft>(DEFAULT_DRAFT);
  const [draftFor, setDraftFor] = useState<string | null>(null);
  if (projectId && draftFor !== projectId) {
    setDraftFor(projectId);
    try {
      const v = JSON.parse(localStorage.getItem(`kf-compose:${projectId}`) ?? 'null') as Partial<Draft> | null;
      setD(v ? { ...DEFAULT_DRAFT, ...v } : DEFAULT_DRAFT);
    } catch {
      setD(DEFAULT_DRAFT);
    }
  }
  useEffect(() => {
    if (!projectId || draftFor !== projectId) return;
    try {
      localStorage.setItem(`kf-compose:${projectId}`, JSON.stringify(d));
    } catch {
      /* storage full: not kept */
    }
  }, [d, projectId, draftFor]);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const [mode, setMode] = useState<UiMode>(uiMode);
  const [starting, setStarting] = useState(false);
  const [clap, setClap] = useState(false);
  const { message } = AntApp.useApp();
  const plugins = useMusicPlugins();
  const mats = useAttachments(projectId);
  const [over, setOver] = useState(false);
  const [base, setBase] = useState<WorkflowBase | null>(null);
  const photos = d.kind === 'model3d';
  const { data: motionStyles = [] } = useMotionStyles();
  const { data: tasks = [] } = useTasks({ limit: 20 });
  const active = tasks.filter((x) => x.status === 'running' || x.status === 'queued');
  const styleName = (id: string) => motionStyles.find((s) => s.id === id)?.name ?? id;
  const switchMode = (m: UiMode) => {
    setMode(m);
    setUiMode(m);
  };

  async function start() {
    if (!projectId || starting) return;
    if (!mats.validate(photos)) return;
    const text = d.brief.trim();
    const title = (text || t(`compose.kinds.${d.kind}`)).replace(/\s+/g, ' ').slice(0, 30);
    // Workflow mode keeps the old direct path for image / video: a ready node on the canvas
    const direct = mode === 'workflow' && (d.kind === 'image' || d.kind === 'video');
    const nodeParams: Record<string, unknown> = { prompt: text };
    if (d.kind === 'image' && d.ratio !== 'auto') nodeParams.aspect = d.ratio;
    if (d.kind === 'video') {
      if (d.ratio !== 'auto') nodeParams.aspect_ratio = d.ratio;
      if (d.seconds !== 'auto') nodeParams.duration_seconds = d.seconds;
    }
    const genId = d.kind === 'image' ? 'image_1' : 'video_1';
    const nodes: { id: string; type: string; position: { x: number; y: number }; data: { params: Record<string, unknown> } }[] = [];
    const edges: { id: string; source: string; sourceHandle: string; target: string; targetHandle: string }[] = [];
    if (direct) {
      // Library materials become input nodes wired into the generate node's reference inputs (first of each kind)
      const done = mats.list.filter((a) => a.state === 'done' && a.assetId);
      const wire = (kind: 'image' | 'video' | 'audio', handle: string) => {
        const a = done.find((x) => x.kind === kind);
        if (!a) return;
        const id = `${kind}_in`;
        nodes.push({
          id,
          type: `input.${kind}`,
          position: { x: -260, y: 60 + nodes.length * 170 },
          data: { params: { assetId: a.assetId } },
        });
        edges.push({ id: `${id}.${kind}-${genId}.${handle}`, source: id, sourceHandle: kind, target: genId, targetHandle: handle });
      };
      if (d.kind === 'image') wire('image', 'image');
      else {
        wire('image', 'ref_image');
        wire('video', 'ref_video');
        wire('audio', 'ref_audio');
      }
      nodes.push({
        id: genId,
        type: d.kind === 'image' ? 'image.generate' : 'video.generate',
        position: { x: 120, y: 120 },
        data: { params: nodeParams },
      });
    }
    const graph = { nodes, edges };
    setStarting(true);
    setClap(true);
    // Let the clapper close before leaving the page (no wait when the system asks for reduced motion)
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const beat = new Promise((r) => setTimeout(r, still ? 0 : 720));
    try {
      // Started from a workflow: a template is copied into the project, an own workflow is used as it is
      const [r] = await Promise.all([
        base?.kind === 'workflow'
          ? Promise.resolve({ id: base.id } as { workflow?: { id: string }; id?: string })
          : api<{ workflow?: { id: string }; id?: string }>(`/api/projects/${projectId}/workflows`, {
              body: base ? { templateId: base.id, name: base.name, description: text } : { name: title, description: text, graph },
            }),
        beat,
      ]);
      const id = r.workflow?.id ?? r.id;
      if (!id) throw new Error('create canvas failed');
      if (direct && !base) {
        setWorkflowView(id, 'canvas');
        return nav(`/workflows/${id}`);
      }
      const ask =
        (d.kind === 'music' ? t('ui.agentx.musicPrefix') : '') +
        (text ? askOf(t, d, styleName, plugins.any) : t('ui.agentx.empty')) +
        (d.web && d.kind !== 'model3d' ? t('ui.agentx.webSuffix') : '') +
        attachmentsAsk(t, mats.list, photos) +
        (base ? t('ui.wfpick.ask', { name: base.name, id }) : '');
      const view = mode === 'workflow' ? 'canvas' : 'guide';
      setWorkflowView(id, view);
      // The first message goes over in session storage, not the URL: with materials it can be tens of KB, and a URL that
      // long is refused by the server (431, request header too large)
      sessionStorage.setItem(`kf-ask:${id}`, ask);
      // Handed over: the next visit starts with an empty create page
      if (projectId) localStorage.removeItem(`kf-compose:${projectId}`);
      mats.clear();
      nav(`${viewPath(id, view)}?agent=1`);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setStarting(false);
      setTimeout(() => setClap(false), 600);
    }
  }
  const examples =
    d.kind === 'agent'
      ? [
          ...(t('ui.agentx.q', { returnObjects: true }) as string[]),
          ...(motionStyles.length ? (t('ui.agentx.motionQ', { returnObjects: true }) as string[]) : []),
        ]
      : ((t(`compose.ideas.${d.kind}`, { returnObjects: true, defaultValue: [] }) as string[]) ?? []);
  return (
    <div className="kf-home kf-compose">
      <div className="kf-compose-main">
        <header className="kf-home-head rise">
          <div className="kf-home-head-row">
            <h1>{t(`compose.titles.${d.kind}`)}</h1>
            <ModeSwitch value={mode} onChange={switchMode} />
          </div>
          <p>{t(`compose.subs.${d.kind}`)}</p>
        </header>
        <div className="kf-tabs rise rise-1" role="tablist" aria-label={t('ui.design.create')}>
          {KINDS.map((k) => (
            <button key={k} type="button" role="tab" className="kf-tab" aria-selected={d.kind === k} onClick={() => set({ kind: k })}>
              {icons[k]}
              <span>{t(`compose.kinds.${k}`)}</span>
            </button>
          ))}
        </div>
        <section
          className={`kf-composer rise rise-1${over ? ' is-over' : ''}${clap ? ' is-leaving' : ''}`}
          aria-label={t('ui.design.create')}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            void mats.addFiles([...e.dataTransfer.files]);
          }}
        >
          {over && <div className="kf-drop">{t('ui.attach.drop')}</div>}
          {base && <WorkflowBaseChip base={base} onClear={() => setBase(null)} />}
          <Input.TextArea
            id="kf-brief"
            value={d.brief}
            onChange={(e) => set({ brief: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void start();
            }}
            placeholder={t(`compose.placeholders.${d.kind}`)}
            onPaste={(e) => pasteFiles(e, mats)}
            aria-label={t('ui.design.prompt')}
            variant="borderless"
            autoSize={{ minRows: 3, maxRows: 10 }}
          />
          {!d.brief.trim() && examples.length > 0 && (
            <div className="kf-examples is-inline" aria-label={t('ui.agentx.quick')}>
              <BulbOutlined aria-hidden />
              {examples.slice(0, 4).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    set({ brief: q });
                    document.getElementById('kf-brief')?.focus();
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
          )}
          <MaterialList api={mats} photos={photos} />
          <div className="kf-composer-bar">
            <div className="kf-composer-tools">
              <AddMaterials api={mats} photos={photos} />
              <ComposePrefs d={d} set={set} styles={motionStyles} />
            </div>
            <Button type="primary" size="large" icon={<ArrowUpOutlined />} loading={starting} onClick={start}>
              {mode === 'workflow' ? t('ui.compose.startWorkflow') : t('ui.compose.start')}
            </Button>
          </div>
        </section>
        <WorkflowPick value={base} onPick={setBase} />
        {d.kind === 'model3d' && <LookCards d={d} set={set} />}
        {active.length > 0 && (
          <button type="button" className="kf-active-strip" onClick={() => nav('/works?status=active')}>
            <LoadingOutlined />
            <span>{t('ui.home2.active', { n: active.length })}</span>
            <ArrowRightOutlined />
          </button>
        )}
      </div>
      <SlateCard
        d={d}
        styleName={d.style === 'auto' ? null : styleName(d.style)}
        clap={clap}
        mode={mode}
        onMode={switchMode}
        files={mats.list.filter((a) => a.state !== 'error').length}
        models={mats.list.filter((a) => a.kind === 'model3d').map((a) => a.name)}
      />
    </div>
  );
}
