import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useNavigate, useParams } from 'react-router';
import { Spin } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import { useMe } from './lib/hooks';
import i18n, { savePrefs, setLanguage } from './lib/i18n';
import { useAppearance } from './lib/AppearanceProvider';
import { connectEvents, disconnectEvents } from './lib/events';
import { ProjectProvider } from './lib/project';
import { AppLayout } from './layout/AppLayout';
import { Login } from './pages/Login';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { LanguagePicker } from './components/LanguagePicker';

// Tasks and works are one thing now: a task is a run of a work. Old links land on the works list / work page
function TaskRedirect() {
  const { id = '' } = useParams();
  return <Navigate to={`/works/${id}${window.location.search}`} replace />;
}
function TasksRedirect() {
  const group = new URLSearchParams(window.location.search).get('group');
  return <Navigate to={`/works?status=${group === 'active' ? 'active' : 'all'}`} replace />;
}

const Home = lazy(() => import('./pages/Home'));
const ImageModule = lazy(() => import('./pages/ImageModule'));
const VideoModule = lazy(() => import('./pages/VideoModule'));
const MusicModule = lazy(() => import('./pages/MusicModule'));
const Wizard = lazy(() => import('./pages/Wizard'));
const Chat = lazy(() => import('./pages/Chat'));
const Workflows = lazy(() => import('./pages/Workflows'));
const WorkflowEditor = lazy(() => import('./pages/WorkflowEditor'));
const Storyboard = lazy(() => import('./pages/Storyboard'));
const GuidePage = lazy(() => import('./pages/GuidePage'));
const WorkPage = lazy(() => import('./pages/WorkPage'));
const Library = lazy(() => import('./pages/Library'));
const Works = lazy(() => import('./pages/Works'));
const Characters = lazy(() => import('./pages/Characters'));
const Perf = lazy(() => import('./pages/Perf'));
const WorksPick = lazy(() => import('./pages/WorksPick'));
const Projects = lazy(() => import('./pages/Projects'));
const Settings = lazy(() => import('./pages/Settings'));
const DeployPage = lazy(() => import('./pages/DeployPage'));

function LegacyDeploymentRedirect() {
  const { module } = useParams();
  return <Navigate to={`/settings/deploy/${module}`} replace />;
}

const Loading = () => (
  <div style={{ display: 'grid', placeItems: 'center', height: '60vh' }}>
    <Spin />
  </div>
);

export function App() {
  const { data: user, isLoading, error } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  useEffect(() => {
    const onUnauth = () => {
      qc.setQueryData(['me'], null);
      navigate('/login');
    };
    window.addEventListener('studio:unauthorized', onUnauth);
    return () => window.removeEventListener('studio:unauthorized', onUnauth);
  }, [qc, navigate]);
  // Account prefs: after login apply the saved language / theme; if the account has none yet, save the current browser choice
  const { appearance, applyFromAccount } = useAppearance();
  useEffect(() => {
    if (!user) return;
    const p = user.prefs ?? {};
    if (p.language && p.language !== i18n.language) setLanguage(p.language, { persist: false });
    if (p.appearance && p.appearance !== appearance) applyFromAccount(p.appearance);
    // Language is chosen on the first-visit picker (see LanguagePicker); only appearance is filled in here
    if (!p.appearance) savePrefs({ appearance });
    // Sync once per signed-in user change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);
  useEffect(() => {
    if (user && !user.mustChangePassword) connectEvents(qc);
    return () => {
      if (!user) disconnectEvents();
    };
  }, [user, qc]);

  if (isLoading) return <Loading />;
  if (!user || error)
    return (
      <Routes>
        <Route path="*" element={<Login />} />
      </Routes>
    ); // error only appears on 401 or after repeated retries fail
  if (user.mustChangePassword) return <ChangePasswordModal forced open />;
  if (!user.prefs?.language) return <LanguagePicker user={user} />;

  return (
    <ProjectProvider>
      <Routes>
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route element={<AppLayout />}>
          <Route path="/deployments/:module" element={<LegacyDeploymentRedirect />} />
          <Route path="/deployments" element={<Navigate to="/settings/deployments" replace />} />
          {[
            ['/', Home],
            ['/image', ImageModule],
            ['/video', VideoModule],
            ['/music', MusicModule],
            ['/wizard', Wizard],
            ['/chat', Chat],
            ['/chat/:chatId', Chat],
            ['/workflows', Workflows],
            ['/workflows/:id/storyboard', Storyboard],
            ['/workflows/:id/guide', GuidePage],
            ['/tasks', TasksRedirect],
            ['/tasks/:id', TaskRedirect],
            ['/works', Works],
            ['/works/pick', WorksPick],
            ['/works/:id', WorkPage],
            ['/library', Library],
            ['/characters', Characters],
            ['/perf', Perf],
            ['/projects', Projects],
            ['/settings', Settings],
            ['/settings/deployments', Settings],
            ['/settings/deploy/:module', DeployPage],
          ].map(([path, C]: any) => (
            <Route
              key={path}
              path={path}
              element={
                <Suspense fallback={<Loading />}>
                  <C />
                </Suspense>
              }
            />
          ))}
        </Route>
        {/* Canvas is full-screen, without the usual page padding */}
        <Route element={<AppLayout fullBleed />}>
          <Route
            path="/workflows/:id"
            element={
              <Suspense fallback={<Loading />}>
                <WorkflowEditor />
              </Suspense>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ProjectProvider>
  );
}
