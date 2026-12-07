import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { registerStrings } from '../lib/i18n';

registerStrings({
  zh: { song: { estimated: '歌词时间按歌曲长度估算，可能和演唱略有偏差；点某一句可跳到那里' } },
  en: { song: { estimated: 'Line timing is estimated from the song length and may drift a little; click a line to jump there' } },
});

interface Line {
  text: string;
  /** section tag such as [Verse]: shown as a small label, not timed */
  tag?: boolean;
  start: number;
}

// Sung length of a line: CJK characters count one each, Latin words a bit more, plus a breath
const weight = (s: string) => {
  const cjk = (s.match(/[㐀-鿿豈-﫿぀-ヿ가-힯]/g) ?? []).length;
  const words = (s.replace(/[㐀-鿿豈-﫿぀-ヿ가-힯]/g, ' ').match(/[A-Za-z0-9']+/g) ?? []).length;
  return cjk + words * 1.3 + 1.5;
};

/**
 * Spread the lyric lines over the song: a short instrumental lead-in and tail, a pause at every section change,
 * then each line gets time in proportion to how long it is to sing. Free and local, so only an estimate.
 */
function timeLyrics(lyrics: string, duration: number): Line[] {
  const raw = lyrics
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);
  const lead = Math.min(8, duration * 0.06);
  const tail = Math.min(6, duration * 0.05);
  const SECTION_GAP = 4;
  const ws = raw.map((x, i) => (/^\[.*\]$/.test(x) ? (i === 0 ? 0 : SECTION_GAP) : weight(x)));
  const sum = ws.reduce((a, b) => a + b, 0) || 1;
  const span = Math.max(1, duration - lead - tail);
  let t = lead;
  return raw.map((x, i) => {
    const tag = /^\[.*\]$/.test(x);
    const line = { text: tag ? x.slice(1, -1) : x, tag, start: t };
    t += (ws[i] / sum) * span;
    return line;
  });
}

/** Audio player with its lyrics underneath: the line being sung is highlighted and kept in view; click a line to jump */
export function SongPlayer({
  src,
  lyrics,
  autoPlay,
  height = 240,
}: {
  src: string;
  lyrics: string;
  autoPlay?: boolean;
  height?: number | string;
}) {
  const { t } = useTranslation();
  const audio = useRef<HTMLAudioElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [duration, setDuration] = useState(0);
  const [now, setNow] = useState(0);
  const userScroll = useRef(0);
  const lines = useMemo(() => (lyrics.trim() && duration ? timeLyrics(lyrics, duration) : []), [lyrics, duration]);
  let active = -1;
  for (let i = 0; i < lines.length; i++) if (!lines[i].tag && lines[i].start <= now) active = i;

  // Keep the current line in the middle of the lyrics box (not the page); stand back for a moment after the user scrolls
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-i="${active}"]`);
    if (!el || !box.current || Date.now() - userScroll.current < 4000) return;
    const b = box.current;
    b.scrollTo({ top: el.offsetTop - b.clientHeight / 2 + el.clientHeight / 2, behavior: 'smooth' });
  }, [active]);

  const plain = !duration && lyrics.trim();
  return (
    <div className="kf-song">
      <audio
        ref={audio}
        src={src}
        controls
        autoPlay={autoPlay}
        preload="metadata"
        style={{ width: '100%' }}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
        onSeeked={(e) => setNow(e.currentTarget.currentTime)}
      />
      {lyrics.trim() && (
        <div
          ref={box}
          className="kf-song-lyrics"
          style={{ maxHeight: height }}
          onWheel={() => (userScroll.current = Date.now())}
          onTouchMove={() => (userScroll.current = Date.now())}
        >
          {plain && <pre>{lyrics}</pre>}
          {lines.map((l, i) =>
            l.tag ? (
              <div key={i} className="kf-song-tag">
                {l.text}
              </div>
            ) : (
              <div
                key={i}
                data-i={i}
                className={`kf-song-line${i === active ? ' is-on' : i < active ? ' is-past' : ''}`}
                onClick={() => {
                  const a = audio.current;
                  if (!a) return;
                  userScroll.current = 0;
                  a.currentTime = l.start;
                  void a.play().catch(() => {});
                }}
              >
                {l.text}
              </div>
            ),
          )}
        </div>
      )}
      {lines.length > 0 && <div className="kf-song-note">{t('ui.song.estimated')}</div>}
    </div>
  );
}
