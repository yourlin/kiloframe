import { Link, useParams } from 'react-router';
import { Result } from 'antd';
import { useTranslation } from 'react-i18next';
import { useTask, useTaskAssets } from '../lib/hooks';
import { WorkDetail } from '../components/works/WorkDetail';

/** Work page (/works/:id): the same Slate-style layout as the task page — big preview left, inputs / files / actions right */
export default function WorkPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const { data: task, isLoading } = useTask(id);
  const { data: all = [] } = useTaskAssets(id);
  const media = all.filter((a) => ['audio', 'image', 'video'].includes(a.kind));
  if (isLoading) return null;
  if (!task) return <Result status="404" title="404" extra={<Link to="/works">{t('ui.nav.works')}</Link>} />;
  return <WorkDetail variant="page" task={task} media={media} onClose={() => {}} />;
}
