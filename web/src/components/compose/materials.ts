// Materials added on the create page (Slate-style "Add materials"): uploads go straight into the project's library;
// library picks reference existing assets; text files / pasted text stay in the brief. The agent gets them as a list
// (asset id, kind, description); Workflow mode wires images / video / audio into the generate node's reference inputs.
import { registerStrings } from '../../lib/i18n';

export type AttachKind = 'image' | 'video' | 'audio' | 'model3d' | 'text';
export interface Attachment {
  key: string;
  kind: AttachKind;
  name: string;
  /** Library asset (uploads get one when done) */
  assetId?: string;
  /** Text materials: the content itself */
  text?: string;
  desc: string;
  state: 'uploading' | 'done' | 'error';
  progress: number;
  error?: string;
  /** Missing a required description (highlighted until filled) */
  bad?: boolean;
  /** Local preview while uploading (object URL) */
  preview?: string;
}

export const MEDIA_MAX = 100;
export const MODEL_MAX = 3;
export const TEXT_MAX = 100;
export const TEXT_CHARS = 20_000;
/** All text materials together (what the agent can read in one message alongside the brief) */
export const TEXT_TOTAL = 300_000;
/** Characters of text still allowed */
export const textRoom = (list: { kind: string; text?: string }[]) =>
  Math.max(0, TEXT_TOTAL - list.reduce((s, a) => s + (a.kind === 'text' ? (a.text?.length ?? 0) : 0), 0));
export const DESC_MAX = 120;
export const UPLOAD_ACCEPT = 'image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm,audio/*,.txt,.md,.csv,.json';
const TEXT_EXT = /\.(txt|md|markdown|csv|json)$/i;

/** Kind of a dropped / chosen file; null = not supported */
export function kindOfFile(f: File): AttachKind | null {
  if (f.type.startsWith('image/')) return 'image';
  if (f.type.startsWith('video/')) return 'video';
  if (f.type.startsWith('audio/')) return 'audio';
  if (f.type.startsWith('text/') || TEXT_EXT.test(f.name)) return 'text';
  return null;
}

/** Images, videos and 3D assets need a description: what it is and how to use it */
/** A description is required only for 3D assets (scenes place them by it); the agent looks at images and videos itself (view_asset) */
export const needsDesc = (a: Attachment) => a.kind === 'model3d';

export const counts = (list: Attachment[]) => ({
  media: list.filter((a) => a.kind === 'image' || a.kind === 'video' || a.kind === 'audio').length,
  models: list.filter((a) => a.kind === 'model3d').length,
  texts: list.filter((a) => a.kind === 'text').length,
});

/** Upload with progress (XHR: fetch has no upload progress) */
export function uploadAsset(projectId: string, file: File, onProgress: (p: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/projects/${projectId}/assets/upload`);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let d: { assetId?: string; error?: string } = {};
      try {
        d = JSON.parse(xhr.responseText || '{}');
      } catch {
        /* not JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300 && d.assetId) resolve(d.assetId);
      else reject(new Error(d.error || `HTTP ${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error('network error'));
    const form = new FormData();
    form.append('file', file);
    xhr.send(form);
  });
}

registerStrings({
  zh: {
    attach: {
      add: '添加资料',
      addPhotos: '加参考照片',
      upload: '上传文件',
      uploadSub: '图片、视频、音频，或 txt / md / csv 文字资料；也可以直接拖进来',
      uploadPhotosSub: '几张不同角度的照片，Agent 照着建模',
      library: '从素材库选',
      librarySub: '图片、视频、音频和 3D 素材',
      paste: '粘贴文字',
      pasteSub: '稿子、数据、要点，算一份文字资料',
      pasteTitle: '粘贴文字资料',
      pastePh: '把稿子、数据或要点粘贴在这里',
      pasteName: '文字资料 {{n}}',
      link: '添加链接',
      linkSub: '博客、在线文档、网页：加进来时就抓取正文',
      linkTitle: '添加网页链接',
      linkPh: 'https://…（每行一个，可以一次加几个）',
      linkHint: '只抓公开网页的正文；需要登录的文档请复制正文后用「粘贴文字」',
      linkFailed: '没能读取 {{url}}：{{error}}',
      linkSource: '来源',
      pasteImage: '已把粘贴的图片加为资料',
      drop: '松手就加进来：图片、视频和音频存进素材库，文字当参考资料',
      sum: '已添加 {{n}} 项 · 图片 / 视频 / 音频 {{m}}/{{mm}}',
      sumModels: ' · 3D 素材 {{k}}/{{km}}',
      sumTexts: ' · 文字 {{x}}',
      remove: '移除「{{name}}」',
      descReq: '这是什么、想在片子里怎么用（选填，不写 Agent 会自己看图判断）',
      descReqVideo: '这是什么、想用哪一段（选填，不写 Agent 会抽几帧看看）',
      descReq3d: '这是什么、想在片子里怎么用（必填）。比如：吉祥物，开场转身亮相再挥手',
      descPhoto: '拍的是哪里、哪个角度（可选）',
      descOpt: '加一句备注（可选）',
      uploading: '上传中 {{p}}%',
      failed: '没有上传成功',
      retry: '重试',
      kinds: { image: '图片', video: '视频', audio: '音频', model3d: '3D 素材', text: '文字' },
      fromLib: '来自素材库',
      unsupported: '「{{name}}」不支持：可以加图片、视频、音频，或 txt / md / csv / json 文字资料',
      tooMany: '{{what}}最多 {{n}} 个，先移除再加',
      tooLong: '「{{name}}」超过 {{n}} 字，只保留了前 {{n}} 字',
      textFull: '文字资料加起来已经到 {{n}} 字的上限，没有再添加',
      textCut: '文字资料加起来最多 {{n}} 字，「{{name}}」只保留了放得下的部分',
      waitUpload: '还有资料没有上传完，等一下再开始',
      fixDesc: '给图片、视频和 3D 素材各写一句描述再开始',
      pick: {
        title: '从素材库选',
        image: '图片',
        video: '视频',
        audio: '音频',
        model3d: '3D 素材',
        empty: '这里还没有素材',
        ok: '添加 {{n}} 项',
        limit3d: '3D 素材最多选 {{n}} 个',
      },
      ask: {
        head: '资料',
        image: '图片',
        video: '视频',
        audio: '音频',
        model3d: '3D 素材',
        text: '文字资料',
        id: 'asset_id',
        model3dHint: '3D 素材可以在代码动画场景里用 models 参数引用：每行「m01 asset_id」，场景代码里写 <Model3D id="m01" …>',
        photosHint: '这些是参考照片，照着它们建模（只当造型和配色参考）',
        mediaHint:
          '素材都在当前项目的素材库里，用 asset_id 引用；没写说明的图片和视频，先用 view_asset 看一下再决定怎么用（有说明的按说明用，也可以看）',
      },
      card: { files: '资料', none: '没有', models: '3D 素材' },
    },
  },
  en: {
    attach: {
      add: 'Add materials',
      addPhotos: 'Add reference photos',
      upload: 'Upload files',
      uploadSub: 'Images, video, audio, or txt / md / csv text; you can also drop them here',
      uploadPhotosSub: 'A few photos from different angles for the agent to model from',
      library: 'Pick from the library',
      librarySub: 'Images, video, audio and 3D assets',
      paste: 'Paste text',
      pasteSub: 'A script, data or notes, as a text material',
      pasteTitle: 'Paste text',
      pastePh: 'Paste a script, data or notes here',
      pasteName: 'Text {{n}}',
      link: 'Add a link',
      linkSub: 'A blog post, online doc or web page: its text is fetched when added',
      linkTitle: 'Add web links',
      linkPh: 'https://… (one per line; several at once is fine)',
      linkHint: 'Only public pages are read; for docs behind a login, copy the text and use Paste text',
      linkFailed: 'Could not read {{url}}: {{error}}',
      linkSource: 'Source',
      pasteImage: 'Added the pasted image as material',
      drop: 'Drop to add: images, video and audio go to the library, text becomes a reference',
      sum: '{{n}} added · images / video / audio {{m}}/{{mm}}',
      sumModels: ' · 3D assets {{k}}/{{km}}',
      sumTexts: ' · text {{x}}',
      remove: 'Remove "{{name}}"',
      descReq: 'What it is and how to use it in the film (optional: without a note the agent looks at it and decides)',
      descReqVideo: 'What it is and which part to use (optional: without a note the agent looks at a few frames)',
      descReq3d: 'What it is and how to use it (required). e.g. the mascot: turns to camera at the start, then waves',
      descPhoto: 'What it shows, which angle (optional)',
      descOpt: 'Add a note (optional)',
      uploading: 'Uploading {{p}}%',
      failed: 'Upload failed',
      retry: 'Retry',
      kinds: { image: 'Image', video: 'Video', audio: 'Audio', model3d: '3D asset', text: 'Text' },
      fromLib: 'from the library',
      unsupported: '"{{name}}" is not supported: add images, video, audio, or txt / md / csv / json text',
      tooMany: 'At most {{n}} {{what}}; remove one first',
      tooLong: '"{{name}}" is over {{n}} characters; kept the first {{n}}',
      textFull: 'Text materials together are at the {{n}}-character limit; not added',
      textCut: 'Text materials together can be {{n}} characters; "{{name}}" kept what fits',
      waitUpload: 'Some materials are still uploading; start when they are done',
      fixDesc: 'Describe each image, video and 3D asset before starting',
      pick: {
        title: 'Pick from the library',
        image: 'Images',
        video: 'Video',
        audio: 'Audio',
        model3d: '3D assets',
        empty: 'Nothing here yet',
        ok: 'Add {{n}}',
        limit3d: 'At most {{n}} 3D assets',
      },
      ask: {
        head: 'Materials',
        image: 'Image',
        video: 'Video',
        audio: 'Audio',
        model3d: '3D asset',
        text: 'Text',
        id: 'asset_id',
        model3dHint:
          'Use it in code-animation scenes through the models param (one "m01 asset_id" per line, <Model3D id="m01" …> in the scene code)',
        photosHint: 'These are reference photos: model from them (shape and colour reference only)',
        mediaHint:
          "All of them are in this project's library; refer to them by asset_id. For images and videos without a note, look at them with view_asset before deciding how to use them (those with a note: as the note says; looking is fine too)",
      },
      card: { files: 'Materials', none: 'None', models: '3D assets' },
    },
  },
});

type T = (k: string, o?: Record<string, unknown>) => string;

/** The materials block appended to the first message for the agent */
export function attachmentsAsk(t: T, list: Attachment[], photos: boolean) {
  const done = list.filter((a) => a.state === 'done');
  if (!done.length) return '';
  const lines: string[] = [];
  let text = '';
  for (const a of done) {
    if (a.kind === 'text') {
      text += `\n\n--- ${t('attach.ask.text')}「${a.name}」${a.desc.trim() ? `（${a.desc.trim()}）` : ''} ---\n${a.text ?? ''}`;
      continue;
    }
    const what = photos && a.kind === 'image' ? t('attach.ask.image') : t(`attach.ask.${a.kind}`);
    lines.push(`- ${what}「${a.name}」（${t('attach.ask.id')}: ${a.assetId}）${a.desc.trim() ? `：${a.desc.trim()}` : ''}`);
  }
  const notes: string[] = [];
  if (lines.length) notes.push(photos ? t('attach.ask.photosHint') : t('attach.ask.mediaHint'));
  if (done.some((a) => a.kind === 'model3d')) notes.push(t('attach.ask.model3dHint'));
  return `\n\n【${t('attach.ask.head')}】\n${[...lines, ...notes.map((n) => `- ${n}`)].join('\n')}${text}`;
}
