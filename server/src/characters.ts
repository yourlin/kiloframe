/**
 * Character library (consistency assets reused across projects, like LibTV's character studio):
 * character = name + appearance (reused verbatim in every generation) + persona + images (main reference / turnaround /
 * expression sheet / other). Images are copied from the library into data/characters/<id>/, so deleting a project doesn't
 * affect characters; they are imported as project assets when used in a project.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.ts';
import { all, get, json, now, run, uid } from './db.ts';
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
const DIR = path.join(DATA_DIR, 'characters');

export const characterView = (r: Row) => ({
  id: r.id,
  name: r.name,
  appearance: r.appearance,
  persona: r.persona,
  voice: r.voice,
  hasVoiceSample: !!(r.voice_sample && fs.existsSync(r.voice_sample)),
  voiceText: r.voice_text ?? '',
  images: json<CharImage[]>(r.images_json, []).map(({ file: _f, ...x }) => x),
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
  const dir = path.join(DIR, r.id);
  fs.mkdirSync(dir, { recursive: true });
  const imgId = uid();
  const file = path.join(dir, `${imgId}${path.extname(src) || '.png'}`);
  fs.copyFileSync(src, file);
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
  fs.rmSync(path.join(DIR, r.id), { recursive: true, force: true });
  run('DELETE FROM characters WHERE id = ?', r.id);
}

export function characterImageFile(userId: string, id: string, imageId: string) {
  const r = characterRow(userId, id);
  return json<CharImage[]>(r.images_json, []).find((x) => x.id === imageId)?.file ?? null;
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
    const dir = path.join(DIR, r.id);
    fs.mkdirSync(dir, { recursive: true });
    file = path.join(dir, `voice-${uid()}${path.extname(src) || '.wav'}`);
    fs.copyFileSync(src, file);
  }
  run('UPDATE characters SET voice_sample = ?, voice_text = ?, updated_at = ? WHERE id = ?', file, text.slice(0, 500), now(), r.id);
  return characterView(characterRow(userId, r.id));
}
export function setVoiceText(userId: string, id: string, text: string) {
  const r = characterRow(userId, id);
  run('UPDATE characters SET voice_text = ? WHERE id = ?', text.slice(0, 500), r.id);
}
