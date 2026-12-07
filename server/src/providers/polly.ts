// Amazon Polly text-to-speech: called directly from Studio with the configured AWS credentials (no endpoint to
// deploy; billed per character by Polly). Long scripts are split at sentence ends into requests under Polly's limit
// and joined into one MP3. The credentials need polly:SynthesizeSpeech.
import fs from 'node:fs';
import path from 'node:path';
import { PollyClient, SynthesizeSpeechCommand, type Engine, type VoiceId } from '@aws-sdk/client-polly';
import { awsClientConfig } from './aws.ts';
import { ffmpeg } from '../media.ts';

/** Polly voices offered in Studio (engine support per voice: neural for all, generative where Polly has it) */
export const POLLY_VOICES: { id: string; lang: string; generative?: boolean }[] = [
  { id: 'Zhiyu', lang: 'cmn-CN' },
  { id: 'Hiujin', lang: 'yue-CN' },
  { id: 'Ruth', lang: 'en-US', generative: true },
  { id: 'Matthew', lang: 'en-US', generative: true },
  { id: 'Danielle', lang: 'en-US', generative: true },
  { id: 'Stephen', lang: 'en-US', generative: true },
  { id: 'Joanna', lang: 'en-US', generative: true },
  { id: 'Gregory', lang: 'en-US' },
  { id: 'Amy', lang: 'en-GB', generative: true },
  { id: 'Arthur', lang: 'en-GB' },
  { id: 'Kazuha', lang: 'ja-JP' },
  { id: 'Takumi', lang: 'ja-JP' },
  { id: 'Seoyeon', lang: 'ko-KR' },
];

const LIMIT = 1400; // characters of text per request (well under Polly's 3,000 billed characters, SSML included)

/** Split at sentence ends (Chinese and Latin punctuation), then hard-wrap anything still too long */
export function chunks(text: string, max = LIMIT): string[] {
  const parts = text.replace(/\r/g, '').split(/(?<=[。！？!?；;\n]|\.\s)/);
  const out: string[] = [];
  let cur = '';
  for (const p of parts) {
    if ((cur + p).length > max && cur) {
      out.push(cur);
      cur = '';
    }
    cur += p;
    while (cur.length > max) {
      out.push(cur.slice(0, max));
      cur = cur.slice(max);
    }
  }
  if (cur.trim()) out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Speak `text` with a Polly voice into `out` (MP3). speed 0.5–2 (1 = normal) */
export async function pollySpeak(text: string, out: string, o: { voice: string; engine: 'neural' | 'generative'; speed: number }) {
  const v = POLLY_VOICES.find((x) => x.id === o.voice) ?? POLLY_VOICES[0];
  const engine: Engine = o.engine === 'generative' && v.generative ? 'generative' : 'neural';
  const client = new PollyClient(awsClientConfig());
  const pieces = chunks(text);
  if (!pieces.length) throw new Error('nothing to speak');
  const rate = Math.round(Math.min(2, Math.max(0.5, o.speed || 1)) * 100);
  const dir = path.dirname(out);
  fs.mkdirSync(dir, { recursive: true });
  const files: string[] = [];
  for (const [i, p] of pieces.entries()) {
    const ssml = rate !== 100;
    const r = await client.send(
      new SynthesizeSpeechCommand({
        Engine: engine,
        VoiceId: v.id as VoiceId,
        OutputFormat: 'mp3',
        SampleRate: '24000',
        TextType: ssml ? 'ssml' : 'text',
        // nosemgrep: html-in-template-string -- SSML for Polly: the text is escaped with esc(), rate is a clamped integer
        Text: ssml ? `<speak><prosody rate="${rate}%">${esc(p)}</prosody></speak>` : p,
      }),
    );
    if (!r.AudioStream) throw new Error('Polly returned no audio');
    const f = path.join(dir, `polly-${i}.mp3`);
    fs.writeFileSync(f, Buffer.from(await r.AudioStream.transformToByteArray()));
    files.push(f);
  }
  if (files.length === 1) fs.renameSync(files[0], out);
  else {
    const list = path.join(dir, 'polly-list.txt');
    fs.writeFileSync(list, files.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n'));
    await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', out], 120_000);
    for (const f of [...files, list]) fs.rmSync(f, { force: true });
  }
  return { voice: v.id, engine, chars: pieces.reduce((a, p) => a + p.length, 0), requests: pieces.length };
}
