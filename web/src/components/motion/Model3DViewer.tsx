import { lazy, Suspense, useRef, useState } from 'react';
import { App as AntApp, Button, Descriptions, Flex, Image, Modal, Segmented, Spin, Tag, Typography } from 'antd';
import { CodeSandboxOutlined, CopyOutlined, DownloadOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { fileUrl, type Asset } from '../../lib/api';
import { registerStrings } from '../../lib/i18n';

// three.js only loads when the viewer opens
const GlbViewer = lazy(() => import('./GlbViewer'));

registerStrings({
  zh: {
    model3d: {
      tab: '3D 素材',
      open: '3D 查看',
      webgl: '3D',
      webglHint: '拖动旋转，滚轮缩放，右键平移，双击复位（初始姿态，不带动作）',
      turntable: '转台',
      views: '多角度',
      actions: '动作预览',
      drag: '左右拖动画面可以转动模型',
      look: '影棚',
      looks: { product: '实体产品', animation: '动画素材' },
      triangles: '三角形',
      actionList: '动作',
      optional: '可隐藏部件',
      none: '无',
      glb: '下载 GLB',
      copyId: '复制素材 id',
      copied: '已复制：在代码动画镜头里用 models: [{id: "m01", asset_id}] 引用它',
      empty: '还没有 3D 素材：在对话里让 Agent 做一个（产品、角色、道具），做好后会出现在这里',
    },
  },
  en: {
    model3d: {
      tab: '3D assets',
      open: 'View in 3D',
      webgl: '3D',
      webglHint: 'Drag to orbit, scroll to zoom, right-drag to pan, double-click to reset (initial pose, no actions)',
      turntable: 'Turntable',
      views: 'Angles',
      actions: 'Actions',
      drag: 'Drag left / right on the picture to turn the model',
      look: 'Studio',
      looks: { product: 'Product', animation: 'Animation' },
      triangles: 'Triangles',
      actionList: 'Actions',
      optional: 'Hideable parts',
      none: 'none',
      glb: 'Download GLB',
      copyId: 'Copy asset id',
      copied: 'Copied: reference it in a code-animation scene with models: [{id: "m01", asset_id}]',
      empty: 'No 3D assets yet: ask the agent in chat to make one (a product, character or prop); it shows up here',
    },
  },
});

export interface Model3dMeta {
  name: string;
  look: 'product' | 'animation';
  triangles?: number;
  actions: Record<string, { loop?: boolean; period?: number; duration?: number; note?: string }>;
  order?: string[];
  optional: string[];
  views: string[];
  glb: boolean;
  actionsVideo: boolean;
}
export const model3dOf = (a: Asset): Model3dMeta | null => (a.meta?.model3d && typeof a.meta.model3d === 'object' ? a.meta.model3d : null);
const fileOf = (a: Asset, f: string) => `/api/motion/model3d/${a.id}/${f}`;
const ANGLES = ['35', '0', '90', '180', '270'];

/** Turntable video scrubbed by dragging: one full turn across the width of the picture */
function Turntable({ a }: { a: Asset }) {
  const v = useRef<HTMLVideoElement>(null);
  const drag = useRef<{ x: number; t: number } | null>(null);
  return (
    <video
      ref={v}
      src={fileUrl(a)}
      muted
      loop
      autoPlay
      playsInline
      style={{ width: '100%', maxHeight: 520, background: '#111', borderRadius: 6, cursor: 'grab', touchAction: 'none' }}
      onPointerDown={(e) => {
        const el = v.current;
        if (!el) return;
        el.pause();
        drag.current = { x: e.clientX, t: el.currentTime };
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const el = v.current;
        const d = drag.current;
        if (!el || !d || !el.duration) return;
        const w = el.getBoundingClientRect().width || 1;
        const t = (d.t + ((e.clientX - d.x) / w) * el.duration) % el.duration;
        el.currentTime = t < 0 ? t + el.duration : t;
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onDoubleClick={() => v.current?.play()}
    />
  );
}

export function Model3DButton({ a }: { a: Asset }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (!model3dOf(a)) return null;
  return (
    <>
      <Button type="text" size="small" icon={<CodeSandboxOutlined />} aria-label={t('ui.model3d.open')} onClick={() => setOpen(true)} />
      <Model3DModal a={a} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** The 3D asset viewer (WebGL / turntable / angles / actions + details) */
export function Model3DModal({ a, open, onClose }: { a: Asset; open: boolean; onClose(): void }) {
  const { t } = useTranslation();
  const { message } = AntApp.useApp();
  const m = model3dOf(a);
  const setOpen = (o: boolean) => !o && onClose();
  const [tab, setTab] = useState<string | null>(null);
  if (!m) return null;
  const cur = tab ?? (m.glb ? 'webgl' : 'turntable');
  const order = (m.order ?? Object.keys(m.actions)).filter((k) => m.actions[k]);
  return (
    <>
      <Modal open={open} onCancel={() => setOpen(false)} footer={null} width={860} title={m.name} destroyOnHidden>
        <Segmented
          value={cur}
          onChange={(v) => setTab(String(v))}
          options={[
            ...(m.glb ? [{ value: 'webgl', label: t('ui.model3d.webgl') }] : []),
            { value: 'turntable', label: t('ui.model3d.turntable') },
            { value: 'views', label: t('ui.model3d.views') },
            ...(m.actionsVideo ? [{ value: 'actions', label: t('ui.model3d.actions') }] : []),
          ]}
          style={{ marginBottom: 12 }}
        />
        {cur === 'webgl' && (
          <>
            <Suspense fallback={<Spin style={{ display: 'block', margin: '120px auto' }} />}>
              <GlbViewer url={fileOf(a, 'model.glb')} look={m.look} />
            </Suspense>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {t('ui.model3d.webglHint')}
            </Typography.Text>
          </>
        )}
        {cur === 'turntable' && (
          <>
            <Turntable a={a} />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {t('ui.model3d.drag')}
            </Typography.Text>
          </>
        )}
        {cur === 'views' && (
          <Image.PreviewGroup>
            <Flex wrap gap={8}>
              {ANGLES.filter((x) => m.views.includes(x)).map((x) => (
                <Image key={x} width={150} src={fileOf(a, `view-${x}.png`)} alt={`${x}°`} />
              ))}
            </Flex>
          </Image.PreviewGroup>
        )}
        {cur === 'actions' && (
          <video
            src={fileOf(a, 'actions.mp4')}
            controls
            autoPlay
            loop
            muted
            style={{ width: '100%', maxHeight: 520, background: '#111' }}
          />
        )}
        <Descriptions
          size="small"
          column={2}
          style={{ marginTop: 12 }}
          items={[
            { key: 'look', label: t('ui.model3d.look'), children: t(`model3d.looks.${m.look}`) },
            { key: 'tri', label: t('ui.model3d.triangles'), children: m.triangles?.toLocaleString() ?? '—' },
            {
              key: 'act',
              label: t('ui.model3d.actionList'),
              span: 2,
              children: order.length
                ? order.map((k) => (
                    <Tag key={k} title={m.actions[k].note}>
                      {k}
                    </Tag>
                  ))
                : t('ui.model3d.none'),
            },
            {
              key: 'opt',
              label: t('ui.model3d.optional'),
              span: 2,
              children: m.optional.length ? m.optional.join(', ') : t('ui.model3d.none'),
            },
          ]}
        />
        <Flex gap={8} style={{ marginTop: 12 }}>
          {m.glb && (
            <Button icon={<DownloadOutlined />} href={fileOf(a, 'model.glb')}>
              {t('ui.model3d.glb')}
            </Button>
          )}
          <Button
            icon={<CopyOutlined />}
            onClick={() => navigator.clipboard.writeText(a.id).then(() => message.success(t('ui.model3d.copied')))}
          >
            {t('ui.model3d.copyId')}
          </Button>
        </Flex>
      </Modal>
    </>
  );
}
