/**
 * Character library (consistency assets reused across projects, like LibTV's character studio):
 * character = name + appearance (reused verbatim in every generation) + persona + images (main reference / turnaround /
 * expression sheet / other). Images are copied from the library into the owner's blob space (key
 * u/<userId>/characters/<id>/..., locally data/users/<userId>/characters/<id>/), so deleting a project doesn't affect
 * characters; they are imported as project assets when used in a project. Clients load images from the media URL in
 * the character JSON (readable by the owner and admins).
 */
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.ts';
import { all, get, json, now, run, uid } from './db.ts';
import { blobs, userKey } from './blob.ts';
import { ll, userIdLang, type Lang } from './lang.ts';

export type CharImageRole = 'main' | 'turnaround' | 'expressions' | 'other';
export interface CharImage {
  id: string;
  role: CharImageRole;
  file: string;
  width?: number;
  height?: number;
}
interface Row {
  id: string;
  user_id: string;
  name: string;
  appearance: string;
  persona: string;
  voice: string | null;
  voice_sample?: string | null;
  voice_text?: string;
  images_json: string;
  created_at: number;
  updated_at: number;
}
/** Before blob keys, character files lived in data/characters/<id>/ (moved by migrateCharacterFiles) */
const LEGACY_DIR = path.join(DATA_DIR, 'characters');
const charKey = (r: Pick<Row, 'id' | 'user_id'>, file?: string) => userKey(r.user_id, 'characters', r.id, ...(file ? [file] : []));
const charDir = (r: Pick<Row, 'id' | 'user_id'>) => blobs.localPath(charKey(r));
/** Media URL of a character file, or null if it is not in the store (not migrated) */
const fileUrl = (file: string) => {
  const key = blobs.keyOf(file);
  return key ? blobs.url(key) : null;
};

export const characterView = (r: Row) => ({
  id: r.id,
  name: r.name,
  appearance: r.appearance,
  persona: r.persona,
  voice: r.voice,
  hasVoiceSample: !!(r.voice_sample && fs.existsSync(r.voice_sample)),
  voiceText: r.voice_text ?? '',
  images: json<CharImage[]>(r.images_json, []).map(({ file, ...x }) => ({ ...x, url: fileUrl(file) })),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export function listCharacters(userId: string) {
  return all<Row>('SELECT * FROM characters WHERE user_id = ? ORDER BY updated_at DESC', userId).map(characterView);
}
export function characterRow(userId: string, id: string) {
  const r = get<Row>('SELECT * FROM characters WHERE id = ?', id);
  if (!r || r.user_id !== userId)
    throw Object.assign(new Error(ll(userIdLang(userId), '角色不存在', 'Character not found')), { statusCode: 404 });
  return r;
}

export function saveCharacter(
  userId: string,
  b: { id?: string; name?: string; appearance?: string; persona?: string; voice?: string | null },
) {
  const name = String(b.name ?? '')
    .trim()
    .slice(0, 60);
  if (b.id) {
    const r = characterRow(userId, b.id);
    run(
      'UPDATE characters SET name = ?, appearance = ?, persona = ?, voice = ?, updated_at = ? WHERE id = ?',
      name || r.name,
      b.appearance !== undefined ? String(b.appearance).slice(0, 2000) : r.appearance,
      b.persona !== undefined ? String(b.persona).slice(0, 4000) : r.persona,
      b.voice !== undefined ? b.voice : r.voice,
      now(),
      r.id,
    );
    return characterView(characterRow(userId, r.id));
  }
  if (!name) throw Object.assign(new Error(ll(userIdLang(userId), '请填写角色名', 'Please enter a character name')), { statusCode: 400 });
  const id = uid();
  run(
    'INSERT INTO characters (id, user_id, name, appearance, persona, voice, images_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    id,
    userId,
    name,
    String(b.appearance ?? '').slice(0, 2000),
    String(b.persona ?? '').slice(0, 4000),
    b.voice ?? null,
    '[]',
    now(),
    now(),
  );
  return characterView(characterRow(userId, id));
}

/** Add an image (a library file) to a character; only one `main` is kept */
export function addCharacterImage(
  userId: string,
  id: string,
  src: string,
  role: CharImageRole,
  size?: { width?: number; height?: number },
) {
  const r = characterRow(userId, id);
  const imgId = uid();
  const key = charKey(r, `${imgId}${path.extname(src) || '.png'}`);
  blobs.putFile(key, src);
  const file = blobs.localPath(key);
  let images = json<CharImage[]>(r.images_json, []);
  if (role === 'main') {
    for (const old of images.filter((x) => x.role === 'main')) fs.rmSync(old.file, { force: true });
    images = images.filter((x) => x.role !== 'main');
  }
  images.push({ id: imgId, role, file, ...size });
  run('UPDATE characters SET images_json = ?, updated_at = ? WHERE id = ?', JSON.stringify(images), now(), r.id);
  return characterView(characterRow(userId, r.id));
}

export function removeCharacterImage(userId: string, id: string, imageId: string) {
  const r = characterRow(userId, id);
  const images = json<CharImage[]>(r.images_json, []);
  const hit = images.find((x) => x.id === imageId);
  if (hit) fs.rmSync(hit.file, { force: true });
  run(
    'UPDATE characters SET images_json = ?, updated_at = ? WHERE id = ?',
    JSON.stringify(images.filter((x) => x.id !== imageId)),
    now(),
    r.id,
  );
  return characterView(characterRow(userId, r.id));
}

export function deleteCharacter(userId: string, id: string) {
  const r = characterRow(userId, id);
  fs.rmSync(charDir(r), { recursive: true, force: true });
  run('DELETE FROM characters WHERE id = ?', r.id);
}

/** One-line character description for prompts, in the given language (English by default) */
export const characterText = (c: { name: string; appearance: string; persona?: string }, lang: Lang = 'en') =>
  lang === 'zh'
    ? [`${c.name}：${c.appearance}`.trim(), c.persona ? `（人设：${c.persona}）` : ''].filter(Boolean).join('')
    : [`${c.name}: ${c.appearance}`.trim(), c.persona ? ` (persona: ${c.persona})` : ''].filter(Boolean).join('');

/** Character's main image (the first one when there is no main) */
export function mainImage(r: Row) {
  const images = json<CharImage[]>(r.images_json, []);
  return images.find((x) => x.role === 'main') ?? images[0] ?? null;
}
export type CharacterRow = Row;

/** Voice sample (voice cloning): copy an audio clip from the library into the character dir; text = sample transcript
 * (optional; auto-detected and written back on the first voice-over) */
export function setVoiceSample(userId: string, id: string, src: string | null, text = '') {
  const r = characterRow(userId, id);
  if (r.voice_sample) fs.rmSync(r.voice_sample, { force: true });
  let file: string | null = null;
  if (src) {
    const key = charKey(r, `voice-${uid()}${path.extname(src) || '.wav'}`);
    blobs.putFile(key, src);
    file = blobs.localPath(key);
  }
  run('UPDATE characters SET voice_sample = ?, voice_text = ?, updated_at = ? WHERE id = ?', file, text.slice(0, 500), now(), r.id);
  return characterView(characterRow(userId, r.id));
}
export function setVoiceText(userId: string, id: string, text: string) {
  const r = characterRow(userId, id);
  run('UPDATE characters SET voice_text = ? WHERE id = ?', text.slice(0, 500), r.id);
}

/**
 * One-time move of character files from data/characters/<id>/ into the owner's blob space, rewriting the stored paths.
 * Runs at startup and is idempotent: a crash between the move and the update is finished on the next start.
 * A move (not a mapping of u/<userId>/characters/<id>/ onto the old folder) keeps the owner in the file's path, so a
 * key can never reach another user's character by naming its id under one's own user id.
 */
export function migrateCharacterFiles() {
  if (!fs.existsSync(LEGACY_DIR)) return;
  for (const r of all<Row>('SELECT * FROM characters')) {
    const from = path.join(LEGACY_DIR, r.id);
    const to = charDir(r);
    try {
      if (fs.existsSync(from) && !fs.existsSync(to)) {
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.renameSync(from, to);
      }
      const moved = (f: string | null | undefined) => {
        if (!f || !path.resolve(f).startsWith(from + path.sep)) return f ?? null;
        const next = path.join(to, path.relative(from, path.resolve(f)));
        return fs.existsSync(next) ? next : f;
      };
      const images = json<CharImage[]>(r.images_json, []);
      const nextImages = images.map((x) => ({ ...x, file: moved(x.file)! }));
      const voice = moved(r.voice_sample);
      if (voice !== (r.voice_sample ?? null) || nextImages.some((x, i) => x.file !== images[i].file))
        run('UPDATE characters SET images_json = ?, voice_sample = ? WHERE id = ?', JSON.stringify(nextImages), voice, r.id);
    } catch (e) {
      console.error(`character ${r.id}: could not move its files: ${(e as Error).message}`);
    }
  }
  // Remove the old folder once nothing is left in it
  try {
    fs.rmdirSync(LEGACY_DIR);
  } catch {
    /* not empty (a character dir that could not move) */
  }
}
migrateCharacterFiles();
