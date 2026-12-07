import { useRef, useState } from 'react';
import { Button, Dropdown, Empty, Input, Modal, Progress, Segmented, Tooltip } from 'antd';
import {
  CloseOutlined,
  CodeSandboxOutlined,
  CustomerServiceOutlined,
  FileTextOutlined,
  FolderOpenOutlined,
  PictureOutlined,
  PlusOutlined,
  UploadOutlined,
  VideoCameraOutlined,
  CheckCircleFilled,
  LinkOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { thumbUrl, type Asset } from '../../lib/api';
import { useAssets } from '../../lib/hooks';
import { model3dOf } from '../motion/Model3DViewer';
import { DESC_MAX, MODEL_MAX, UPLOAD_ACCEPT, counts, needsDesc, MEDIA_MAX, type AttachKind, type Attachment } from './materials';
import type { AttachmentsApi } from './useAttachments';

const ICON: Record<AttachKind, React.ReactNode> = {
  image: <PictureOutlined />,
  video: <VideoCameraOutlined />,
  audio: <CustomerServiceOutlined />,
  model3d: <CodeSandboxOutlined />,
  text: <FileTextOutlined />,
};

/** "+ Add materials": upload files, pick from the library, paste text */
export function AddMaterials({ api, photos }: { api: AttachmentsApi; photos: boolean }) {
  const { t } = useTranslation();
  const file = useRef<HTMLInputElement>(null);
  const [lib, setLib] = useState(false);
  const [paste, setPaste] = useState(false);
  const [text, setText] = useState('');
  const [linking, setLinking] = useState(false);
  const [links, setLinks] = useState('');
  const urls = links
    .split(/\s+/)
    .map((x) => x.trim())
    .filter((x) => /^https?:\/\/\S+$/i.test(x));
  const item = (key: string, icon: React.ReactNode, title: string, sub: string) => ({
    key,
    icon,
    label: (
      <span className="kf-add-item">
        <b>{title}</b>
        <small>{sub}</small>
      </span>
    ),
  });
  return (
    <>
      <Dropdown
        trigger={['click']}
        menu={{
          items: photos
            ? [
                item('upload', <UploadOutlined />, t('ui.attach.upload'), t('ui.attach.uploadPhotosSub')),
                item('library', <FolderOpenOutlined />, t('ui.attach.library'), t('ui.attach.librarySub')),
              ]
            : [
                item('upload', <UploadOutlined />, t('ui.attach.upload'), t('ui.attach.uploadSub')),
                item('library', <FolderOpenOutlined />, t('ui.attach.library'), t('ui.attach.librarySub')),
                item('paste', <FileTextOutlined />, t('ui.attach.paste'), t('ui.attach.pasteSub')),
                item('link', <LinkOutlined />, t('ui.attach.link'), t('ui.attach.linkSub')),
              ],
          onClick: ({ key }) =>
            key === 'upload'
              ? file.current?.click()
              : key === 'library'
                ? setLib(true)
                : key === 'link'
                  ? setLinking(true)
                  : setPaste(true),
        }}
      >
        <button type="button" className="kf-pref kf-add-btn" aria-haspopup="menu">
          <PlusOutlined />
          <span>{photos ? t('ui.attach.addPhotos') : t('ui.attach.add')}</span>
        </button>
      </Dropdown>
      <input
        ref={file}
        type="file"
        multiple
        hidden
        accept={photos ? 'image/png,image/jpeg,image/webp' : UPLOAD_ACCEPT}
        onChange={(e) => {
          void api.addFiles([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />
      <LibraryPick
        open={lib}
        onClose={() => setLib(false)}
        onPick={(a) => api.addAssets(a)}
        only={photos ? 'image' : undefined}
        taken={counts(api.list)}
      />
      <Modal
        open={linking}
        title={t('ui.attach.linkTitle')}
        okText={t('ui.attach.add')}
        okButtonProps={{ disabled: !urls.length }}
        onOk={() => {
          for (const u of urls) void api.addLink(u);
          setLinks('');
          setLinking(false);
        }}
        onCancel={() => setLinking(false)}
        destroyOnHidden
      >
        <Input.TextArea
          autoFocus
          value={links}
          onChange={(e) => setLinks(e.target.value)}
          placeholder={t('ui.attach.linkPh')}
          autoSize={{ minRows: 3, maxRows: 8 }}
        />
        <p className="kf-add-hint">{t('ui.attach.linkHint')}</p>
      </Modal>
      <Modal
        open={paste}
        title={t('ui.attach.pasteTitle')}
        okText={t('ui.attach.add')}
        okButtonProps={{ disabled: !text.trim() }}
        onOk={() => {
          api.addText(text.trim());
          setText('');
          setPaste(false);
        }}
        onCancel={() => setPaste(false)}
        destroyOnHidden
      >
        <Input.TextArea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('ui.attach.pastePh')}
          autoSize={{ minRows: 8, maxRows: 18 }}
        />
      </Modal>
    </>
  );
}

type LibTab = 'image' | 'video' | 'audio' | 'model3d';

/** Library picker with tabs; 3D assets are turntable videos carrying meta.model3d */
function LibraryPick({
  open,
  onClose,
  onPick,
  only,
  taken,
}: {
  open: boolean;
  onClose(): void;
  onPick(a: Asset[]): void;
  only?: 'image';
  taken: { media: number; models: number };
}) {
  const { t } = useTranslation();
  // `only` fixes the tab (the tab switcher is hidden then); otherwise the user's pick
  const [pickedTab, setTab] = useState<LibTab>('image');
  const tab: LibTab = only ?? pickedTab;
  const [sel, setSel] = useState<Asset[]>([]);
  const { data: assets = [] } = useAssets({ kind: tab === 'model3d' ? 'video' : tab });
  const shown = assets.filter((a) => (tab === 'model3d' ? !!model3dOf(a) : tab !== 'video' || !model3dOf(a)));
  const selModels = sel.filter((a) => model3dOf(a)).length;
  const toggle = (a: Asset) => {
    if (sel.some((x) => x.id === a.id)) return setSel(sel.filter((x) => x.id !== a.id));
    if (model3dOf(a) && selModels + taken.models >= MODEL_MAX) return;
    if (!model3dOf(a) && sel.length - selModels + taken.media >= MEDIA_MAX) return;
    setSel([...sel, a]);
  };
  const close = () => {
    setSel([]);
    onClose();
  };
  return (
    <Modal
      open={open}
      title={t('attach.pick.title')}
      width={760}
      onCancel={close}
      okText={t('attach.pick.ok', { n: sel.length })}
      okButtonProps={{ disabled: !sel.length }}
      onOk={() => {
        onPick(sel);
        close();
      }}
      destroyOnHidden
    >
      {!only && (
        <Segmented<LibTab>
          value={tab}
          onChange={setTab}
          options={(['image', 'video', 'audio', 'model3d'] as LibTab[]).map((k) => ({
            value: k,
            label: t(`attach.pick.${k}`),
            icon: ICON[k],
          }))}
          style={{ marginBottom: 12 }}
        />
      )}
      {tab === 'model3d' && <div className="kf-pick-note">{t('attach.pick.limit3d', { n: MODEL_MAX })}</div>}
      {shown.length ? (
        <div className="kf-pick-grid">
          {shown.map((a) => {
            const on = sel.some((x) => x.id === a.id);
            const name = model3dOf(a)?.name ?? a.name;
            return (
              <button key={a.id} type="button" className={`kf-pick-item${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => toggle(a)}>
                <span className="kf-pick-thumb">
                  {a.kind === 'audio' ? <CustomerServiceOutlined /> : <img alt="" src={thumbUrl(a)} loading="lazy" />}
                  {on && <CheckCircleFilled className="kf-pick-check" />}
                </span>
                <span className="kf-pick-name" title={name}>
                  {name}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <Empty description={t('attach.pick.empty')} style={{ margin: '40px 0' }} />
      )}
    </Modal>
  );
}

/** Added materials: thumbnail, name, state, description (required for images, video and 3D assets), remove */
export function MaterialList({ api, photos }: { api: AttachmentsApi; photos: boolean }) {
  const { t } = useTranslation();
  const { list } = api;
  if (!list.length) return null;
  const c = counts(list);
  const ph = (a: Attachment) =>
    photos && a.kind === 'image'
      ? t('ui.attach.descPhoto')
      : a.kind === 'model3d'
        ? t('ui.attach.descReq3d')
        : a.kind === 'video'
          ? t('ui.attach.descReqVideo')
          : needsDesc(a)
            ? t('ui.attach.descReq')
            : t('ui.attach.descOpt');
  return (
    <div className="kf-files">
      <div className="kf-files-sum">
        {t('ui.attach.sum', { n: list.length, m: c.media, mm: MEDIA_MAX })}
        {c.models ? t('ui.attach.sumModels', { k: c.models, km: MODEL_MAX }) : ''}
        {c.texts ? t('ui.attach.sumTexts', { x: c.texts }) : ''}
      </div>
      <ul className="kf-files-list" aria-label={t('ui.attach.add')}>
        {list.map((a) => (
          <li key={a.key} className="kf-file" data-kind={a.kind}>
            <span className="kf-file-thumb">
              {a.preview && a.kind === 'image' ? (
                <img alt="" src={a.preview} />
              ) : a.preview && a.kind === 'video' ? (
                <video muted playsInline preload="metadata" src={a.preview} />
              ) : a.assetId && (a.kind === 'image' || a.kind === 'video' || a.kind === 'model3d') ? (
                <img alt="" src={thumbUrl({ id: a.assetId })} />
              ) : (
                ICON[a.kind]
              )}
            </span>
            <span className="kf-file-name" title={a.name}>
              {a.name}
            </span>
            <span className="kf-file-meta">
              {t(`attach.kinds.${a.kind}`)}
              {a.kind === 'text' ? ` · ${(a.text ?? '').length}` : !a.preview && a.assetId ? ` · ${t('ui.attach.fromLib')}` : ''}
            </span>
            {a.state === 'uploading' && (
              <Tooltip title={t('ui.attach.uploading', { p: Math.round(a.progress * 100) })}>
                <Progress type="circle" size={18} percent={Math.round(a.progress * 100)} showInfo={false} />
              </Tooltip>
            )}
            {a.state === 'error' && (
              <Button size="small" type="link" danger onClick={() => api.retry(a.key)}>
                {t('ui.attach.retry')}
              </Button>
            )}
            <Button
              size="small"
              type="text"
              icon={<CloseOutlined />}
              aria-label={t('ui.attach.remove', { name: a.name })}
              onClick={() => api.remove(a.key)}
            />
            <Input
              id={`kf-desc-${a.key}`}
              className="kf-file-desc"
              size="small"
              variant="filled"
              status={a.bad ? 'error' : undefined}
              maxLength={DESC_MAX}
              placeholder={ph(a)}
              aria-label={ph(a)}
              value={a.desc}
              onChange={(e) => api.setDesc(a.key, e.target.value)}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Paste into a text box: files on the clipboard (a screenshot, copied images) become materials; text pastes as usual */
export function pasteFiles(e: React.ClipboardEvent, api: AttachmentsApi) {
  const files = [...(e.clipboardData?.files ?? [])];
  if (!files.length) return false;
  e.preventDefault();
  void api.addFiles(
    files.map((f, i) =>
      f.name && f.name !== 'image.png'
        ? f
        : new File([f], `paste-${Date.now()}-${i + 1}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: f.type }),
    ),
  );
  return true;
}
