import { useCallback, useEffect, useRef, useState } from 'react';
import { App as AntApp } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api, type Asset } from '../../lib/api';
import { model3dOf } from '../motion/Model3DViewer';
import {
  DESC_MAX,
  MEDIA_MAX,
  MODEL_MAX,
  TEXT_CHARS,
  TEXT_MAX,
  TEXT_TOTAL,
  textRoom,
  counts,
  kindOfFile,
  needsDesc,
  uploadAsset,
  type Attachment,
} from './materials';

const SAVE_KEY = (projectId: string) => `kf-materials:${projectId}`;
function readSaved(projectId: string): Attachment[] {
  try {
    const v = JSON.parse(localStorage.getItem(SAVE_KEY(projectId)) ?? '[]') as Attachment[];
    return Array.isArray(v) ? v.filter((a) => a && a.state === 'done' && a.key) : [];
  } catch {
    return [];
  }
}

let seq = 0;
const newKey = () => `a${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Materials on the create page: add (upload / library / text), describe, remove, validate before starting */
export function useAttachments(projectId: string | null | undefined) {
  const { t } = useTranslation();
  const { message } = AntApp.useApp();
  const qc = useQueryClient();
  const [list, setList] = useState<Attachment[]>([]);
  // Kept across a reload, per project: finished uploads (as library assets) and texts; an upload in progress cannot be
  // resumed after a reload, so it is not kept
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  if (projectId && loadedFor !== projectId) {
    setLoadedFor(projectId);
    setList(readSaved(projectId));
  }
  useEffect(() => {
    if (!projectId || loadedFor !== projectId) return;
    const keep = list.filter((a) => a.state === 'done').map(({ preview: _p, ...a }) => a);
    try {
      if (keep.length) localStorage.setItem(SAVE_KEY(projectId), JSON.stringify(keep));
      else localStorage.removeItem(SAVE_KEY(projectId));
    } catch {
      /* storage full: materials are just not kept */
    }
  }, [list, projectId, loadedFor]);
  const live = useRef(list);
  useEffect(() => {
    live.current = list;
  }, [list]);
  // Object URLs of local previews are released when the page goes away
  useEffect(
    () => () => {
      for (const a of live.current) if (a.preview) URL.revokeObjectURL(a.preview);
    },
    [],
  );

  const patch = useCallback(
    (key: string, p: Partial<Attachment>) => setList((l) => l.map((a) => (a.key === key ? { ...a, ...p } : a))),
    [],
  );

  const upload = useCallback(
    async (key: string, file: File) => {
      if (!projectId) return;
      patch(key, { state: 'uploading', progress: 0, error: undefined });
      try {
        const id = await uploadAsset(projectId, file, (p) => patch(key, { progress: p }));
        if (!live.current.some((a) => a.key === key)) return;
        patch(key, { state: 'done', assetId: id, progress: 1 });
        void qc.invalidateQueries({ queryKey: ['assets'] });
      } catch (e) {
        patch(key, { state: 'error', error: (e as Error).message });
        message.error(`${t('ui.attach.failed')}：${file.name}（${(e as Error).message}）`);
      }
    },
    [projectId, patch, qc, message, t],
  );
  const files = useRef(new Map<string, File>());

  const addFiles = useCallback(
    async (input: File[]) => {
      const c = counts(live.current);
      const add: Attachment[] = [];
      for (const f of input) {
        const kind = kindOfFile(f);
        if (!kind) {
          message.warning(t('ui.attach.unsupported', { name: f.name }));
          continue;
        }
        if (kind === 'text') {
          if (c.texts >= TEXT_MAX) {
            message.warning(t('ui.attach.tooMany', { what: t('attach.kinds.text'), n: TEXT_MAX }));
            continue;
          }
          let text = await f.text();
          if (text.length > TEXT_CHARS) {
            text = text.slice(0, TEXT_CHARS);
            message.warning(t('ui.attach.tooLong', { name: f.name, n: TEXT_CHARS }));
          }
          // Every text together stays within what the agent can read
          const room = textRoom([...live.current, ...add]);
          if (!room) {
            message.warning(t('ui.attach.textFull', { n: TEXT_TOTAL }));
            continue;
          }
          if (text.length > room) {
            text = text.slice(0, room);
            message.warning(t('ui.attach.textCut', { name: f.name, n: TEXT_TOTAL }));
          }
          c.texts++;
          add.push({ key: newKey(), kind, name: f.name, text, desc: '', state: 'done', progress: 1 });
          continue;
        }
        if (c.media >= MEDIA_MAX) {
          message.warning(t('ui.attach.tooMany', { what: t('attach.pick.image'), n: MEDIA_MAX }));
          continue;
        }
        c.media++;
        const key = newKey();
        files.current.set(key, f);
        add.push({
          key,
          kind,
          name: f.name.replace(/\.[^.]+$/, ''),
          desc: '',
          state: 'uploading',
          progress: 0,
          preview: kind === 'image' || kind === 'video' ? URL.createObjectURL(f) : undefined,
        });
      }
      if (!add.length) return;
      setList((l) => [...l, ...add]);
      for (const a of add) {
        const f = files.current.get(a.key);
        if (f) void upload(a.key, f);
      }
    },
    [message, t, upload],
  );

  const retry = useCallback(
    (key: string) => {
      const f = files.current.get(key);
      if (f) void upload(key, f);
    },
    [upload],
  );

  const addAssets = useCallback(
    (assets: Asset[]) => {
      const have = new Set(live.current.map((a) => a.assetId));
      const c = counts(live.current);
      const add: Attachment[] = [];
      for (const a of assets) {
        if (have.has(a.id)) continue;
        const is3d = !!model3dOf(a);
        if (is3d ? c.models >= MODEL_MAX : c.media >= MEDIA_MAX) {
          message.warning(
            t('ui.attach.tooMany', { what: is3d ? t('attach.pick.model3d') : t('attach.pick.image'), n: is3d ? MODEL_MAX : MEDIA_MAX }),
          );
          continue;
        }
        if (is3d) c.models++;
        else c.media++;
        add.push({
          key: newKey(),
          kind: is3d ? 'model3d' : (a.kind as 'image' | 'video' | 'audio'),
          name: is3d ? (model3dOf(a)?.name ?? a.name) : a.name,
          assetId: a.id,
          desc: '',
          state: 'done',
          progress: 1,
        });
      }
      if (add.length) setList((l) => [...l, ...add]);
    },
    [message, t],
  );

  const addText = useCallback(
    (text: string) => {
      const c = counts(live.current);
      if (c.texts >= TEXT_MAX) return message.warning(t('ui.attach.tooMany', { what: t('attach.kinds.text'), n: TEXT_MAX }));
      const room = textRoom(live.current);
      if (!room) return message.warning(t('ui.attach.textFull', { n: TEXT_TOTAL }));
      const body = text.slice(0, Math.min(TEXT_CHARS, room));
      setList((l) => [
        ...l,
        {
          key: newKey(),
          kind: 'text',
          name: t('ui.attach.pasteName', { n: c.texts + 1 }),
          text: body,
          desc: '',
          state: 'done',
          progress: 1,
        },
      ]);
    },
    [message, t],
  );

  /** A web link: its main text is fetched now and kept as a text material (the source URL on top) */
  const addLink = useCallback(
    async (url: string) => {
      const c = counts(live.current);
      if (c.texts >= TEXT_MAX) return message.warning(t('ui.attach.tooMany', { what: t('attach.kinds.text'), n: TEXT_MAX }));
      const key = newKey();
      let host = url;
      try {
        host = new URL(url).hostname;
      } catch {
        /* shown as typed */
      }
      setList((l) => [...l, { key, kind: 'text', name: host, text: '', desc: '', state: 'uploading', progress: 0.3 }]);
      try {
        const r = await api<{ url: string; title: string; text: string }>('/api/fetch-page', { body: { url } });
        const room = textRoom(live.current.filter((a) => a.key !== key));
        if (!room) throw new Error(t('ui.attach.textFull', { n: TEXT_TOTAL }));
        const body = `${t('ui.attach.linkSource')}: ${r.url}\n${r.title}\n\n${r.text}`.slice(0, Math.min(TEXT_CHARS, room));
        patch(key, { name: r.title || host, text: body, state: 'done', progress: 1 });
      } catch (e) {
        patch(key, { state: 'error', error: (e as Error).message });
        message.error(t('ui.attach.linkFailed', { url, error: (e as Error).message }));
      }
    },
    [message, t, patch],
  );

  const remove = useCallback((key: string) => {
    const a = live.current.find((x) => x.key === key);
    if (a?.preview) URL.revokeObjectURL(a.preview);
    files.current.delete(key);
    setList((l) => l.filter((x) => x.key !== key));
  }, []);

  const setDesc = useCallback((key: string, desc: string) => patch(key, { desc: desc.slice(0, DESC_MAX), bad: false }), [patch]);

  /** Before starting: uploads finished and required descriptions written (photos for a 3D asset are optional) */
  const validate = useCallback(
    (photos: boolean) => {
      const l = live.current;
      if (l.some((a) => a.state === 'uploading')) {
        message.warning(t('ui.attach.waitUpload'));
        return false;
      }
      const bad = l.filter((a) => a.state === 'done' && needsDesc(a) && !(photos && a.kind === 'image') && !a.desc.trim());
      if (bad.length) {
        setList((x) => x.map((a) => (bad.some((b) => b.key === a.key) ? { ...a, bad: true } : a)));
        document.getElementById(`kf-desc-${bad[0].key}`)?.focus();
        message.warning(t('ui.attach.fixDesc'));
        return false;
      }
      return true;
    },
    [message, t],
  );

  /** Start over (after the work has started): the list and what was kept for a reload */
  const clear = useCallback(() => {
    setList([]);
    if (projectId) localStorage.removeItem(SAVE_KEY(projectId));
  }, [projectId]);
  return { list, addFiles, addAssets, addText, addLink, remove, setDesc, retry, validate, clear };
}
export type AttachmentsApi = ReturnType<typeof useAttachments>;
