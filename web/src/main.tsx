import './lib/legacyStorage';
import { StrictMode, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntApp, ConfigProvider } from 'antd';
import { XProvider } from '@ant-design/x';
import zhCN from 'antd/locale/zh_CN';
import enUS from 'antd/locale/en_US';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import { useTranslation } from 'react-i18next';
import './lib/i18n';
import './i18n/design';
import './i18n/refine';
import './i18n/cloudManagement';
import './styles.css';
import './studio.css';
import { createTheme } from './theme';
import { AppearanceProvider, useAppearance } from './lib/AppearanceProvider';
import './themes.css';
import './pages.css';
import './shell.css';
import { App } from './App';

// After a rebuild the old hashed chunks are gone: a page opened before it fails to load a lazy route (white screen).
// Reload once to pick up the new build (guarded so a genuinely broken chunk does not loop).
window.addEventListener('vite:preloadError', (e) => {
  const last = Number(sessionStorage.getItem('kf.chunkReload') || 0);
  if (Date.now() - last < 30_000) return;
  e.preventDefault();
  sessionStorage.setItem('kf.chunkReload', String(Date.now()));
  window.location.reload();
});

const qc = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } });

function Root() {
  const { appearance } = useAppearance();
  const theme = useMemo(() => createTheme(appearance), [appearance]);
  const { i18n } = useTranslation();
  const zh = i18n.language !== 'en';
  dayjs.locale(zh ? 'zh-cn' : 'en');
  return (
    <ConfigProvider theme={theme} locale={zh ? zhCN : enUS}>
      <XProvider theme={theme}>
        <AntApp>
          <QueryClientProvider client={qc}>
            <BrowserRouter>
              <App />
            </BrowserRouter>
          </QueryClientProvider>
        </AntApp>
      </XProvider>
    </ConfigProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppearanceProvider>
      <Root />
    </AppearanceProvider>
  </StrictMode>,
);
