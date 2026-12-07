import { useState } from 'react';
import { App as AntApp, Button, Dropdown, Modal, Typography } from 'antd';
import { HistoryOutlined, SaveOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { api, fileUrl, type Workflow } from '../../lib/api';
import { registerStrings } from '../../lib/i18n';

registerStrings({
  zh: {
    versions: {
      save: '保存为版本',
      saved: '已保存「{{name}}」',
      list: '版本',
      none: '还没有保存的版本',
      restore: '恢复这个版本',
      restoreTitle: '恢复「{{name}}」？',
      restoreBody: '把画布恢复成保存这个版本时的样子（当前的改动会被覆盖；可以先把当前保存为一个版本）。已渲染的镜头会直接复用。',
      restored: '已恢复「{{name}}」',
      noFilm: '这个版本没有成片',
    },
  },
  en: {
    versions: {
      save: 'Save as version',
      saved: 'Saved "{{name}}"',
      list: 'Versions',
      none: 'No saved versions yet',
      restore: 'Restore this version',
      restoreTitle: 'Restore "{{name}}"?',
      restoreBody:
        'Puts the canvas back to how it was when this version was saved (current changes are overwritten; save them as a version first if needed). Rendered scenes are reused.',
      restored: 'Restored "{{name}}"',
      noFilm: 'This version has no film',
    },
  },
});

interface Version {
  id: string;
  name: string;
  filmAssetId: string | null;
  createdAt: number;
}

/** Save the current film as a version, play an earlier one, or put its graph back */
export function FilmVersions({
  workflowId,
  filmAssetId,
  size,
}: {
  workflowId: string;
  filmAssetId: string | null;
  size?: 'small' | 'middle';
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { message, modal } = AntApp.useApp();
  const [playing, setPlaying] = useState<Version | null>(null);
  const key = ['workflow-versions', workflowId];
  const { data: versions = [] } = useQuery({
    queryKey: key,
    queryFn: () => api<{ versions: Version[] }>(`/api/workflows/${workflowId}/versions`).then((r) => r.versions),
  });

  async function save() {
    try {
      const r = await api<{ name: string }>(`/api/workflows/${workflowId}/versions`, { method: 'POST', body: { filmAssetId } });
      message.success(t('ui.versions.saved', { name: r.name }));
      qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      message.error((e as Error).message);
    }
  }
  function restore(v: Version) {
    modal.confirm({
      title: t('ui.versions.restoreTitle', { name: v.name }),
      content: t('ui.versions.restoreBody'),
      onOk: async () => {
        const r = await api<{ workflow: Workflow }>(`/api/workflows/${workflowId}/versions/${v.id}/restore`, { method: 'POST' });
        qc.setQueryData(['workflow', workflowId], r.workflow);
        setPlaying(null);
        message.success(t('ui.versions.restored', { name: v.name }));
      },
    });
  }

  return (
    <>
      <Button size={size} icon={<SaveOutlined />} onClick={save}>
        {t('ui.versions.save')}
      </Button>
      <Dropdown
        trigger={['click']}
        menu={{
          items: versions.length
            ? versions.map((v) => ({
                key: v.id,
                label: `${v.name} · ${dayjs(v.createdAt).format('MM-DD HH:mm')}`,
                onClick: () => setPlaying(v),
              }))
            : [{ key: 'none', label: t('ui.versions.none'), disabled: true }],
        }}
      >
        <Button size={size} icon={<HistoryOutlined />}>
          {t('ui.versions.list')}
          {versions.length ? ` ${versions.length}` : ''}
        </Button>
      </Dropdown>
      <Modal
        open={!!playing}
        title={playing?.name}
        width={900}
        onCancel={() => setPlaying(null)}
        okText={t('ui.versions.restore')}
        onOk={() => playing && restore(playing)}
        destroyOnHidden
      >
        {playing?.filmAssetId ? (
          <video src={fileUrl({ id: playing.filmAssetId })} controls autoPlay style={{ width: '100%', borderRadius: 6 }} />
        ) : (
          <Typography.Text type="secondary">{t('ui.versions.noFilm')}</Typography.Text>
        )}
      </Modal>
    </>
  );
}
