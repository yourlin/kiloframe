import { createContext, useContext, type ReactNode } from 'react';
import { Badge, Button, Flex, InputNumber, Tooltip } from 'antd';
import { AppstoreOutlined, ArrowRightOutlined, UnorderedListOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import type { ModuleKind } from '@kiloframe/shared';
import { registerStrings } from '../../lib/i18n';
import { MODULE_COLOR } from '../../theme';
import '../../i18n/module';
import '../../i18n/asyncCreator';

registerStrings({
  zh: {
    studio: {
      manuscript: '创作内容',
      settings: '参数',
      tray: '进行中',
      trayDone: '刚完成',
      trayEmpty: '暂无进行中的任务',
      allWorks: '作品集',
      openWorks: '在作品集中查看全部',
      viewWork: '查看',
      submitHint: '提交后异步生成，可继续创作；进度在任务中心，结果在作品集。',
      draws: '候选',
      drawsHint: '一次提交多个候选任务，每个使用不同的随机种子；完成后在作品集中比较与挑选。',
    },
  },
  en: {
    studio: {
      manuscript: 'Creative brief',
      settings: 'Settings',
      tray: 'In progress',
      trayDone: 'Just finished',
      trayEmpty: 'Nothing running',
      allWorks: 'Works',
      openWorks: 'See everything in Works',
      viewWork: 'View',
      submitHint: 'Runs asynchronously. Continue creating; follow progress in Tasks and find results in Works.',
      draws: 'Candidates',
      drawsHint: 'Submit several candidates with different seeds. Compare and curate them in Works when they finish.',
    },
  },
});
const ModuleCtx = createContext<ModuleKind | null>(null);

/** Creation is an asynchronous submission flow. Results belong to Works. */
export function ModuleShell({
  module,
  eyebrow,
  sub,
  form,
  submittedTaskId,
}: {
  module: ModuleKind;
  eyebrow: ReactNode;
  sub?: ReactNode;
  form: ReactNode;
  submittedTaskId?: string | null;
}) {
  const { t } = useTranslation();
  const nav = useNavigate();
  return (
    <div className={`studio async-studio studio-${module}`} style={{ ['--mc' as string]: MODULE_COLOR[module] }}>
      <header className="studio-head rise">
        <div className="studio-head-text">
          <h1>{t(`design.${module}Create`)}</h1>
          <div className="studio-sub sr-only">{t(`asyncCreator.${module}Sub`)}</div>
          <span className="sr-only">
            {eyebrow}
            {sub}
          </span>
        </div>
        <div className="creation-destinations">
          <Button type="text" icon={<UnorderedListOutlined />} onClick={() => nav('/works?status=all')}>
            {t('ui.nav.tasks')}
          </Button>
          <Button icon={<AppstoreOutlined />} onClick={() => nav(`/works?module=${module}`)}>
            {t('ui.studio.allWorks')}
          </Button>
        </div>
      </header>
      {submittedTaskId && (
        <div className="submission-receipt" role="status">
          <Badge status="success" />
          <div>
            <strong>{t('ui.asynccreator.submitted')}</strong>
            <span>{t('ui.asynccreator.submittedHint')}</span>
          </div>
          <Button type="text" onClick={() => nav(`/works/${submittedTaskId}`)}>
            {t('ui.asynccreator.track')}
            <ArrowRightOutlined />
          </Button>
        </div>
      )}
      <ModuleCtx.Provider value={module}>{form}</ModuleCtx.Provider>
    </div>
  );
}

export function Composer({ main, aside, action }: { main: ReactNode; aside: ReactNode; action: ReactNode }) {
  const { t } = useTranslation();
  const module = useContext(ModuleCtx);
  return (
    <div className="async-composer">
      <div className="creation-form-grid">
        <section className="creation-content">
          <h2 className="creation-section-title">
            <span>01</span>
            {t(module ? `refine.${module}Description` : 'design.description')}
          </h2>
          {main}
        </section>
        <section className="creation-options">
          <h2 className="creation-section-title">
            <span>02</span>
            {t(module ? `refine.${module}Parameters` : 'design.parameters')}
          </h2>
          {aside}
        </section>
      </div>
      <footer className="creation-submit-bar">
        <p>{t('ui.studio.submitHint')}</p>
        <div className="creation-submit-actions">{action}</div>
      </footer>
    </div>
  );
}
export function DrawCount({ value, onChange }: { value: number; onChange(v: number): void }) {
  const { t } = useTranslation();
  return (
    <Tooltip title={t('ui.studio.drawsHint')}>
      <span className="draw-count">
        <span className="draw-count-label">{t('ui.studio.draws')} ×</span>
        <InputNumber
          aria-label={t('ui.studio.draws')}
          min={1}
          max={20}
          precision={0}
          value={value}
          onChange={(v) => onChange(Number(v) || 1)}
          size="large"
          variant="borderless"
        />
      </span>
    </Tooltip>
  );
}
export function TitleField({ children }: { children: ReactNode }) {
  return <div className="title-field">{children}</div>;
}
export function FieldGroup({ title, extra, children }: { title: ReactNode; extra?: ReactNode; children: ReactNode }) {
  return (
    <div className="field-group">
      <Flex justify="space-between" align="center" className="field-group-head">
        <span className="eyebrow">{title}</span>
        {extra}
      </Flex>
      {children}
    </div>
  );
}
