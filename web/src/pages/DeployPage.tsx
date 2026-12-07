import { App as AntApp, Breadcrumb, Result } from 'antd';
import { ENDPOINT_PROFILES, defaultProfile } from '@kiloframe/shared';
import { pick } from '../lib/i18n';
import { useNavigate, useParams, useSearchParams, Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import type { ModuleKind } from '@kiloframe/shared';
import { api } from '../lib/api';
import { useMe, useSystem } from '../lib/hooks';
import { ModuleIcon } from '../components/ModuleIcon';
import { PageHead } from '../components/PageHead';
import { DeployWizard } from '../components/manage/DeployWizard';
import '../i18n/manage';
import '../i18n/cloud';

const MODS: ModuleKind[] = ['image', 'video', 'music'];

/** Deploy sub-page: /settings/deploy/:module — three-step nav on top, current step config below */
export default function DeployPage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { message } = AntApp.useApp();
  const { module } = useParams();
  // Multiple endpoints: ?profile= selects the capability profile to deploy (defaults to the module default)
  const [qs] = useSearchParams();
  const { data: me } = useMe();
  const { data: sys } = useSystem();
  if (me && me.role !== 'admin') return <Result status="403" title="403" />;
  if (!MODS.includes(module as ModuleKind)) return <Result status="404" title="404" />;
  const m = module as ModuleKind;
  const profile = ENDPOINT_PROFILES.find((p) => p.id === qs.get('profile') && p.module === m && p.available)?.id ?? defaultProfile(m);
  const prof = ENDPOINT_PROFILES.find((p) => p.id === profile)!;
  const eps = sys?.modules?.[m]?.endpoints ?? [];
  // "Delete old endpoint after deploy" only applies to the same capability profile
  const currentOfProfile =
    eps.find((e) => e.profile === profile)?.endpointName ??
    (!eps.length && profile === defaultProfile(m) ? sys?.modules?.[m]?.endpointName || undefined : undefined);
  return (
    <div className="deployment-page">
      <Breadcrumb
        style={{ marginTop: 20 }}
        items={[
          { title: <Link to="/settings">{t('ui.settings.title')}</Link> },
          { title: <Link to="/settings/deployments">{t('ui.nav.deployments')}</Link> },
          { title: t('ui.dm.title', { name: t(`mg.moduleNames.${m}`) }) },
        ]}
      />
      <PageHead
        seal={m}
        sealText={t(`nav.${m}`).slice(0, 1)}
        section={t('ui.nav.deployments')}
        sub={`${pick(prof.title)} · ${pick(prof.note)}`}
        title={t('ui.dm.title', { name: t(`mg.moduleNames.${m}`) })}
      />
      <div className="deployment-layout">
        <section className="deployment-configuration">
          <DeployWizard
            profile={profile}
            key={m}
            module={m}
            currentEndpoint={currentOfProfile}
            onClose={() => nav('/settings/deployments')}
            onSubmit={async (c) => {
              try {
                await api(`/api/deploy/${m}`, { body: { ...c, profile, confirm: true } });
                await qc.invalidateQueries({ queryKey: ['deployJobs'] });
                message.success(t('ui.cs.running'));
                nav('/settings/deployments');
              } catch (e) {
                message.error((e as Error).message);
              }
            }}
          />
        </section>
        <aside className="deployment-guide">
          <span className="deployment-module-icon">
            <ModuleIcon module={m} />
          </span>
          <h2>{t('ui.refine.deployGuide')}</h2>
          <p>{t('ui.refine.deployGuideBody')}</p>
          {sys?.modules?.[m]?.endpointName && (
            <div className="deployment-endpoint">
              <span className="eyebrow">{t('ui.refine.existingEndpoint')}</span>
              <code>{sys.modules[m].endpointName}</code>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
