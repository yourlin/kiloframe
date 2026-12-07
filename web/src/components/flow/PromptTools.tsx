import { useState } from 'react';
import { Button, Popover, Select, Space, Tooltip } from 'antd';
import { BulbOutlined, CameraOutlined, VideoCameraOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { CAMERA_MOVES, CAMERA_RIG, MOVE_GROUPS, PRESET_GROUPS, PROMPT_PRESETS, cameraPhrase, type PromptSnippet } from '@kiloframe/shared';
import { pick, registerStrings, uiLang } from '../../lib/i18n';

registerStrings({
  zh: {
    ptools: {
      presets: '预设',
      moves: '运镜',
      camera: '摄像机',
      body: '机身',
      lens: '镜头',
      focal: '焦距',
      aperture: '光圈',
      insert: '插入',
      hint: '点击插入到提示词末尾',
    },
  },
  en: {
    ptools: {
      presets: 'Presets',
      moves: 'Camera moves',
      camera: 'Camera',
      body: 'Body',
      lens: 'Lens',
      focal: 'Focal length',
      aperture: 'Aperture',
      insert: 'Insert',
      hint: 'Click to append to the prompt',
    },
  },
});

function SnippetGrid({
  items,
  groups,
  onPick,
}: {
  items: PromptSnippet[];
  groups: Record<string, { zh: string; en: string }>;
  onPick(s: PromptSnippet): void;
}) {
  return (
    <div className="ptools-grid">
      {Object.entries(groups).map(([g, label]) => (
        <div key={g} className="ptools-group">
          <div className="eyebrow">{pick(label)}</div>
          <Space size={[4, 6]} wrap>
            {items
              .filter((s) => s.group === g)
              .map((s) => (
                <Tooltip key={s.id} title={uiLang() === 'zh' && s.textZh ? s.textZh : s.text} mouseEnterDelay={0.4}>
                  <Button size="small" onClick={() => onPick(s)}>
                    {pick(s.label)}
                  </Button>
                </Tooltip>
              ))}
          </Space>
        </div>
      ))}
    </div>
  );
}

function CameraRig({ onInsert }: { onInsert(text: string): void }) {
  const { t } = useTranslation();
  const [r, setR] = useState<{ body?: string; lens?: string; focal?: number; aperture?: string }>({ focal: 35, aperture: 'f/2' });
  const opt = (xs: (string | number)[], suffix = '') => xs.map((x) => ({ value: x, label: `${x}${suffix}` }));
  const phrase = cameraPhrase(r);
  return (
    <div className="ptools-rig">
      <Select
        allowClear
        size="small"
        placeholder={t('ui.ptools.body')}
        value={r.body}
        onChange={(v) => setR({ ...r, body: v })}
        options={opt(CAMERA_RIG.bodies)}
      />
      <Select
        allowClear
        size="small"
        placeholder={t('ui.ptools.lens')}
        value={r.lens}
        onChange={(v) => setR({ ...r, lens: v })}
        options={opt(CAMERA_RIG.lenses)}
      />
      <Select
        allowClear
        size="small"
        placeholder={t('ui.ptools.focal')}
        value={r.focal}
        onChange={(v) => setR({ ...r, focal: v })}
        options={opt(CAMERA_RIG.focals, 'mm')}
      />
      <Select
        allowClear
        size="small"
        placeholder={t('ui.ptools.aperture')}
        value={r.aperture}
        onChange={(v) => setR({ ...r, aperture: v })}
        options={opt(CAMERA_RIG.apertures)}
      />
      <div className="mono ptools-phrase">{phrase || '—'}</div>
      <Button size="small" type="primary" disabled={!phrase} onClick={() => onInsert(phrase)}>
        {t('ui.ptools.insert')}
      </Button>
    </div>
  );
}

/** Prompt insert tools: image = presets + camera; video = camera moves + camera */
export function PromptTools({ kind, value, onChange }: { kind: 'image' | 'video'; value: string; onChange(v: string): void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<string | null>(null);
  const insert = (text: string) => {
    const v = value.trimEnd();
    onChange(v ? `${v}${/[，,。.；;]$/.test(v) ? ' ' : kind === 'image' ? '，' : ', '}${text}` : text);
    setOpen(null);
  };
  const pop = (key: string, icon: React.ReactNode, label: string, content: React.ReactNode) => (
    <Popover
      key={key}
      trigger="click"
      open={open === key}
      onOpenChange={(o) => setOpen(o ? key : null)}
      placement="bottomLeft"
      title={
        <span className="ptools-title">
          {label}
          <span className="ptools-hint">{t('ui.ptools.hint')}</span>
        </span>
      }
      content={<div className="ptools-pop">{content}</div>}
    >
      <Button size="small" type="text" icon={icon}>
        {label}
      </Button>
    </Popover>
  );
  return (
    <div className="ptools">
      {kind === 'image'
        ? pop(
            'presets',
            <BulbOutlined />,
            t('ui.ptools.presets'),
            <SnippetGrid
              items={PROMPT_PRESETS}
              groups={PRESET_GROUPS}
              onPick={(s) => insert(uiLang() === 'zh' && s.textZh ? s.textZh : s.text)}
            />,
          )
        : pop(
            'moves',
            <VideoCameraOutlined />,
            t('ui.ptools.moves'),
            <SnippetGrid items={CAMERA_MOVES} groups={MOVE_GROUPS} onPick={(s) => insert(s.text)} />,
          )}
      {pop('camera', <CameraOutlined />, t('ui.ptools.camera'), <CameraRig onInsert={insert} />)}
    </div>
  );
}
