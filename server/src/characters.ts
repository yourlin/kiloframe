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
import { repo, json, now, uid, type CharacterRow as Row } from './repo/index.ts';
import { blobs, localBlobs, readablePath, removeStored, userKey } from './blob.ts';
import { ll, userIdLang, type Lang } from './lang.ts';

export type CharImageRole = 'main' | 'turnaround' | 'expressions' | 'other';
export interface CharImage {
  id: string;
  role: CharImageRole;
  file: string;
  width?: number;
  height?: number;
}
/** Before blob keys, character files lived in data/characters/<id>/ (moved by migrateCharacterFiles) */
const LEGACY_DIR = path.join(DATA_DIR, 'characters');
const charKey = (r: Pick<Row, 'id' | 'user_id'>, file?: string) => userKey(r.user_id, 'characters', r.id, ...(file ? [file] : []));
/** The character's folder on this disk (local files, the S3 store's cache) */
const charDir = (r: Pick<Row, 'id' | 'user_id'>) => localBlobs.pathOf(charKey(r));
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
  // In the cloud the sample is an S3 object (its cached copy may not be on this instance)
  hasVoiceSample: !!(r.voice_sample && ((blobs !== localBlobs && blobs.keyOf(r.voice_sample)) || fs.existsSync(r.voice_sample))),
  voiceText: r.voice_text ?? '',
  images: json<CharImage[]>(r.images_json, []).map(({ file, ...x }) => ({ ...x, url: fileUrl(file) })),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export async function listCharacters(userId: string) {
  return (await repo.characters.listByUser(userId)).map(characterView);
}
export async function characterRow(userId: string, id: string) {
  const r = await repo.characters.get(id);
  if (!r || r.user_id !== userId)
    throw Object.assign(new Error(ll(await userIdLang(userId), '角色不存在', 'Character not found')), { statusCode: 404 });
  return r;
}

export async function saveCharacter(
  userId: string,
  b: { id?: string; name?: string; appearance?: string; persona?: string; voice?: string | null },
) {
  const name = String(b.name ?? '')
    .trim()
    .slice(0, 60);
  if (b.id) {
    const r = await characterRow(userId, b.id);
    await repo.characters.update(r.id, {
      name: name || r.name,
      appearance: b.appearance !== undefined ? String(b.appearance).slice(0, 2000) : r.appearance,
      persona: b.persona !== undefined ? String(b.persona).slice(0, 4000) : r.persona,
      voice: b.voice !== undefined ? b.voice : r.voice,
      updated_at: now(),
    });
    return characterView(await characterRow(userId, r.id));
  }
  if (!name)
    throw Object.assign(new Error(ll(await userIdLang(userId), '请填写角色名', 'Please enter a character name')), { statusCode: 400 });
  const id = uid();
  await repo.characters.create({
    id,
    user_id: userId,
    name,
    appearance: String(b.appearance ?? '').slice(0, 2000),
    persona: String(b.persona ?? '').slice(0, 4000),
    voice: b.voice ?? null,
    images_json: '[]',
    voice_sample: null,
    voice_text: '',
    created_at: now(),
    updated_at: now(),
  });
  return characterView(await characterRow(userId, id));
}

/**
 * Change a character's image list: read it, apply `change`, write it back only if nobody changed it meanwhile (the
 * repository compares the stored list), else read again. Files the new list no longer has are removed after the write.
 */
async function changeImages(userId: string, id: string, change: (images: CharImage[], r: Row) => CharImage[]) {
  for (let round = 0; round < 8; round++) {
    const r = await characterRow(userId, id);
    const before = json<CharImage[]>(r.images_json, []);
    const after = change(before, r);
    if (await repo.characters.setImages(r.id, r.images_json, JSON.stringify(after), now())) {
      const kept = new Set(after.map((x) => x.file));
      for (const old of before) if (!kept.has(old.file)) await removeStored(old.file);
      return characterView(await characterRow(userId, r.id));
    }
  }
  throw Object.assign(new Error('character changed too often at once, try again'), { statusCode: 409 });
}

/** Add an image (a library file) to a character; only one `main` is kept */
export async function addCharacterImage(
  userId: string,
  id: string,
  src: string,
  role: CharImageRole,
  size?: { width?: number; height?: number },
) {
  const r = await characterRow(userId, id);
  const imgId = uid();
  const key = charKey(r, `${imgId}${path.extname(src) || '.png'}`);
  await blobs.putFile(key, await readablePath(src));
  const file = await blobs.localPath(key);
  try {
    return await changeImages(userId, id, (images) => [
      ...(role === 'main' ? images.filter((x) => x.role !== 'main') : images),
      { id: imgId, role, file, ...size },
    ]);
  } catch (e) {
    await removeStored(file);
    throw e;
  }
}

export function removeCharacterImage(userId: string, id: string, imageId: string) {
  return changeImages(userId, id, (images) => images.filter((x) => x.id !== imageId));
}

export async function deleteCharacter(userId: string, id: string) {
  const r = await characterRow(userId, id);
  for (const f of [...json<CharImage[]>(r.images_json, []).map((x) => x.file), r.voice_sample]) if (f) await removeStored(f);
  fs.rmSync(charDir(r), { recursive: true, force: true });
  await repo.characters.delete(r.id);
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
export type { Row as CharacterRow };

/** Voice sample (voice cloning): copy an audio clip from the library into the character dir; text = sample transcript
 * (optional; auto-detected and written back on the first voice-over) */
export async function setVoiceSample(userId: string, id: string, src: string | null, text = '') {
  const r = await characterRow(userId, id);
  if (r.voice_sample) await removeStored(r.voice_sample);
  let file: string | null = null;
  if (src) {
    const key = charKey(r, `voice-${uid()}${path.extname(src) || '.wav'}`);
    await blobs.putFile(key, await readablePath(src));
    file = await blobs.localPath(key);
  }
  await repo.characters.update(r.id, { voice_sample: file, voice_text: text.slice(0, 500), updated_at: now() });
  return characterView(await characterRow(userId, r.id));
}
export async function setVoiceText(userId: string, id: string, text: string) {
  const r = await characterRow(userId, id);
  await repo.characters.update(r.id, { voice_text: text.slice(0, 500) });
}

/**
 * One-time move of character files from data/characters/<id>/ into the owner's blob space, rewriting the stored paths.
 * Runs at startup and is idempotent: a crash between the move and the update is finished on the next start.
 * A move (not a mapping of u/<userId>/characters/<id>/ onto the old folder) keeps the owner in the file's path, so a
 * key can never reach another user's character by naming its id under one's own user id.
 */
export async function migrateCharacterFiles() {
  if (!fs.existsSync(LEGACY_DIR)) return;
  for (const r of await repo.characters.listAll()) {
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
        await repo.characters.update(r.id, { images_json: JSON.stringify(nextImages), voice_sample: voice });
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
