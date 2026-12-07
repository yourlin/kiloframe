import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import type { ModuleKind } from '@kiloframe/shared';
import { CapacityBanner, useCapacity } from '../components/CapacityBanner';
import { Alert, App as AntApp, Avatar, Button, Dropdown, Layout, Tooltip } from 'antd';
import {
  HomeOutlined,
  FolderOpenOutlined,
  AppstoreOutlined,
  SettingOutlined,
  LogoutOutlined,
  KeyOutlined,
  TranslationOutlined,
  TrophyOutlined,
  IdcardOutlined,
  DashboardOutlined,
  SunOutlined,
  MoonOutlined,
  FolderOutlined,
  CheckOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useCognitoAccounts, useMe, useModelCatalog, useSystem } from '../lib/hooks';
import { useProject } from '../lib/project';
import { useStudioEvent } from '../lib/events';
import { registerStrings, setLanguage } from '../lib/i18n';
import { NotificationBell } from '../components/NotificationBell';
import { TaskQueueButton } from '../components/TaskQueueButton';
import { ResourceDownloads } from '../components/ResourceDownloads';
import { ChangePasswordModal } from '../components/ChangePasswordModal';
import { useAppearance } from '../lib/AppearanceProvider';
import { isProjectScoped } from '../lib/pageScope';

registerStrings({
  zh: {
    navx: { create: '创作', canvases: '我的画布' },
    rail: {
      main: '主导航',
      create: '创作',
      canvases: '画布',
      tasks: '任务',
      works: '作品',
      library: '素材',
      characters: '角色',
      perf: '性能',
      settings: '设置',
      project: '项目',
      manageProjects: '管理项目…',
      language: 'English',
      paper: '纸感主题',
      cinematic: '电影主题',
    },
  },
  en: {
    navx: { create: 'Create', canvases: 'My canvases' },
    rail: {
      main: 'Main navigation',
      create: 'Create',
      canvases: 'Canvas',
      tasks: 'Tasks',
      works: 'Works',
      library: 'Library',
      characters: 'Cast',
      perf: 'Performance',
      settings: 'Settings',
      project: 'Project',
      manageProjects: 'Manage projects…',
      language: '中文',
      paper: 'Paper theme',
      cinematic: 'Cinematic theme',
    },
  },
});

/** Rail entries: path, icon, label key, and other path prefixes that count as this entry */
const ITEMS = [
  // Workflows are started from the create page ("start from a workflow") and opened from each work: no rail entry
  { to: '/', icon: <HomeOutlined />, key: 'create', also: ['/image', '/video', '/music', '/wizard', '/chat'] },
  { to: '/works', icon: <TrophyOutlined />, key: 'works', also: ['/workflows'] },
  { to: '/library', icon: <AppstoreOutlined />, key: 'library' },
  { to: '/characters', icon: <IdcardOutlined />, key: 'characters' },
  { to: '/perf', icon: <DashboardOutlined />, key: 'perf' },
];

/**
 * App shell: a narrow rail on the left (icon + short label; a bottom bar on narrow screens) and the page.
 * Secondary items — project, language, theme, password, sign out — live in the rail's project and avatar menus.
 */
export function AppLayout({ fullBleed = false }: { fullBleed?: boolean }) {
  const { t, i18n } = useTranslation();
  const { appearance, setAppearance } = useAppearance();
  const nav = useNavigate();
  const loc = useLocation();
  const qc = useQueryClient();
  const { notification } = AntApp.useApp();
  const { data: me } = useMe();
  // Render pages only after the local model config is merged (the deploy wizard and image model dropdown need the full catalog)
  const catalogReady = useModelCatalog(!!me);
  const { data: sys } = useSystem();
  const cognitoAccounts = useCognitoAccounts();
  const { projectId, projects, setProjectId } = useProject();
  const [pwOpen, setPwOpen] = useState(false);

  // Completion notifications: in-app popup + browser desktop notification
  useStudioEvent(
    'notify',
    (n) => {
      notification[n.level === 'error' ? 'error' : 'success']({
        title: n.title,
        description: n.body,
        placement: 'bottomRight',
        actions: n.taskId ? (
          <Button size="small" onClick={() => nav('/works/' + n.taskId)}>
            {t('ui.common.details')}
          </Button>
        ) : undefined,
      });
      if (sys?.browserNotifications !== false && 'Notification' in window && Notification.permission === 'granted' && document.hidden) {
        new Notification(n.title, { body: n.body, tag: n.id });
      }
    },
    [sys?.browserNotifications],
  );

  const path = loc.pathname;
  const selected = '/' + (path.split('/')[1] ?? '');
  const projectScoped = isProjectScoped(path);
  const isOn = (it: (typeof ITEMS)[number]) =>
    it.to === '/' ? path === '/' || (it.also ?? []).some((p) => path.startsWith(p)) : path.startsWith(it.to);
  // Demo-mode banner: module pages check only the current module; other pages list modules still in demo mode; hidden on settings
  const mods = (sys?.modules ?? {}) as Record<string, { provider: string }>;
  const pageMod = ['image', 'video', 'music'].includes(selected.slice(1)) ? selected.slice(1) : null;
  const mockMods = (pageMod ? [pageMod] : ['image', 'video', 'music']).filter((m) => mods[m]?.provider === 'mock');
  const { data: cap } = useCapacity(pageMod as ModuleKind | null);
  // While a module is deploying, the deploy notice replaces the demo banner (it already says demo mode applies until done)
  const anyMock = !!sys && projectScoped && mockMods.length > 0 && !(pageMod && cap?.deploying);
  const bannerText = pageMod
    ? t('ui.home.demoBannerModule', { names: t(`nav.${pageMod}`) })
    : mockMods.length === 3
      ? t('ui.home.demoBanner')
      : t('ui.home.demoBannerSome', { names: mockMods.map((m) => t(`nav.${m}`)).join(i18n.language === 'en' ? ', ' : '、') });
  const project = projects.find((p) => p.id === projectId);

  const logout = async () => {
    const r = await api<{ ok: true; logoutUrl?: string }>('/api/auth/logout', { method: 'POST' });
    qc.clear();
    // Cloud: also end the Cognito session (Hosted UI sign-out), which comes back to the studio
    window.location.href = r.logoutUrl ?? '/';
  };

  return (
    <Layout
      hasSider
      className={`studio-app kf-shell${selected === '/' ? ' is-workspace' : ''}${pageMod ? ' is-creator' : ''}${fullBleed ? ' is-fullbleed' : ''}`}
    >
      <a className="skip-link" href="#main-content">
        {t('ui.design.skip')}
      </a>
      <nav className="kf-rail" aria-label={t('ui.rail.main')}>
        <button type="button" className="kf-rail-logo" onClick={() => nav('/')} aria-label="Kiloframe">
          <img src="/brand/muse-symbol.png" width={36} height={36} alt="" />
        </button>
        {projectScoped && (
          <Dropdown
            trigger={['click']}
            placement="bottomLeft"
            menu={{
              selectable: true,
              selectedKeys: projectId ? [projectId] : [],
              items: [
                ...projects.map((p) => ({ key: p.id, label: p.name, icon: <FolderOutlined /> })),
                { type: 'divider' as const },
                { key: '__manage', label: t('ui.rail.manageProjects') },
              ],
              onClick: ({ key }) => {
                if (key === '__manage') return nav('/projects');
                setProjectId(key);
                qc.invalidateQueries();
              },
            }}
          >
            <button
              type="button"
              className="kf-rail-project"
              title={project?.name}
              aria-label={`${t('ui.rail.project')}: ${project?.name ?? ''}`}
            >
              <FolderOpenOutlined />
              <span>{project?.name ?? t('ui.rail.project')}</span>
            </button>
          </Dropdown>
        )}
        <div className="kf-rail-items">
          {ITEMS.map((it) => {
            const on = isOn(it);
            return (
              <NavLink key={it.to} to={it.to} className={`kf-rail-item${on ? ' is-on' : ''}`} aria-current={on ? 'page' : undefined}>
                {it.icon}
                <span>{t(`rail.${it.key}`)}</span>
              </NavLink>
            );
          })}
        </div>
        <div className="kf-rail-spacer" />
        <div className="kf-rail-tools">
          <ResourceDownloads />
          <TaskQueueButton />
          <NotificationBell />
        </div>
        {me?.role === 'admin' && (
          <NavLink to="/settings" className={`kf-rail-item${path.startsWith('/settings') ? ' is-on' : ''}`}>
            <SettingOutlined />
            <span>{t('ui.rail.settings')}</span>
          </NavLink>
        )}
        <Dropdown
          trigger={['click']}
          placement="topLeft"
          menu={{
            items: [
              { key: 'who', label: me?.displayName || me?.username, disabled: true },
              { type: 'divider' as const },
              {
                key: 'lang',
                icon: <TranslationOutlined />,
                label: t('ui.rail.language'),
                onClick: () => setLanguage(i18n.language === 'en' ? 'zh' : 'en'),
              },
              {
                key: 'paper',
                icon: <SunOutlined />,
                label: t('ui.rail.paper'),
                extra: appearance === 'paper' ? <CheckOutlined /> : undefined,
                onClick: () => setAppearance('paper'),
              },
              {
                key: 'cinematic',
                icon: <MoonOutlined />,
                label: t('ui.rail.cinematic'),
                extra: appearance === 'cinematic' ? <CheckOutlined /> : undefined,
                onClick: () => setAppearance('cinematic'),
              },
              { type: 'divider' as const },
              ...(cognitoAccounts
                ? []
                : [{ key: 'pw', icon: <KeyOutlined />, label: t('ui.auth.changePassword'), onClick: () => setPwOpen(true) }]),
              { key: 'out', icon: <LogoutOutlined />, label: t('ui.auth.logout'), onClick: logout },
            ],
          }}
        >
          <Tooltip title={me?.username} placement="right">
            <button type="button" className="kf-rail-avatar" aria-label={me?.username}>
              <Avatar size={34} className="kf-avatar">
                {(me?.displayName || me?.username || '?').slice(0, 1).toUpperCase()}
              </Avatar>
            </button>
          </Tooltip>
        </Dropdown>
      </nav>
      <Layout className="studio-body">
        <Layout.Content id="main-content" className={`studio-content${fullBleed ? ' is-fullbleed' : ''}`}>
          {pageMod && !fullBleed && <CapacityBanner module={pageMod as ModuleKind} />}
          {anyMock && !fullBleed && (
            <Alert
              type="warning"
              showIcon
              className="mode-banner"
              title={
                <Tooltip title={bannerText}>
                  <span className="compact-banner-title">{bannerText}</span>
                </Tooltip>
              }
              action={
                me?.role === 'admin' ? (
                  <Button size="small" onClick={() => nav('/settings')}>
                    {t('ui.nav.settings')}
                  </Button>
                ) : undefined
              }
            />
          )}
          {catalogReady ? <Outlet /> : null}
        </Layout.Content>
      </Layout>
      <ChangePasswordModal open={pwOpen} onClose={() => setPwOpen(false)} />
    </Layout>
  );
}
