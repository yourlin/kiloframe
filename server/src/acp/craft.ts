/**
 * Visual craft rules (director / cinematographer / editor skills): composition, shot sizes, the 180° line,
 * cutting and short-video conventions common to film grammar, summarised as rules in our own words (not quoted from any book).
 * Injected in three parts: image (AI prompt expansion), video (AI director), and multi-shot / MV planning (get_guide of the chat agent).
 */

import { CAMERA_MOVES } from '@kiloframe/shared';

/** Image: composition, shot size, camera angle, lens, lighting, grading, on-image text */
export const IMAGE_CRAFT = `## Visual craft (photography and composition)
- First decide the one core message the image must convey; the subject has a single focal point.
- Shot size: use a wide / long shot to establish the environment, a medium close-up or close-up for a character's emotion, an extreme close-up for detail.
- Composition: place the subject on the rule-of-thirds lines and leave lead room in the direction it faces; eyes at about the upper third of the frame;
  keep headroom small rather than large; keep the horizon level, and use a tilted (Dutch angle) frame only for unease; layer foreground / midground / background for depth;
  keep the background clean, with no poles or lines "growing" out of the head, and give the subject a light or colour contrast against the background.
- Camera angle: eye level is neutral; a low angle makes the subject look powerful; a high angle makes it look small and isolated.
- Lens and depth of field: for portraits use 85mm / telephoto to compress perspective, shallow depth of field, background bokeh; never use a wide-angle lens on a face up close (it distorts);
  for landscapes and spaces use wide-angle and deep focus.
- Lighting: state the key light's direction and quality (soft key from camera left / hard side light / backlight / rim light)
  and colour temperature (warm tungsten / cool moonlight / golden hour); add a catchlight for portraits; light direction must match the light sources in the scene.
- Grading: give concrete parameters instead of "looks nice": main colour + secondary colour, warm/cool relationship, contrast, saturation, highlight / shadow tint. Common style anchors:
  teal & orange (teal sky and shadows, warm orange skin and highlights), black gold (keep only reds, oranges and yellows, desaturate the rest),
  cyberpunk (cyan / magenta neon, wet reflective ground), Japanese look (low contrast, cyan tint, high-key soft light),
  vintage film (faded grey shadows, fine grain, warm yellow-green tint), cinematic (low saturation, teal shadows, soft highlights, shallow depth of field, side / back light). Use only one style per image.
- On-image text: the shorter the better (≤ 8 characters / a few words); write the exact text in quotes, and specify font style, weight, outline / high contrast and placement, inside the safe area.
- Vertical platforms (TikTok / Xiaohongshu): keep the subject in the centre safe area, and leave room at top and bottom for subtitles and titles.`;

/** Video: shot breakdown, the 180° line, camera movement, cut points, pacing, sound (AI director) */
export const VIDEO_CRAFT = `## Director's craft (follow strictly while writing the shots)
- Shot budget: about 2–4 s per shot. 4–6 s → 1–2 shots; 7–10 s → 2–3; 11–15 s → 3–5. A shot with dialogue or a key emotion lasts ≥ 2.5–3 s; fast action shots may be ~1.5 s.
- Every shot must add new information (place, person, detail, sound). Open with an establishing / wide shot of place and time; close on a wide shot, a pull-back, or the character leaving.
- Shot-size progression: wide → medium → close-up (save the tightest close-up for the emotional peak). Between adjacent shots change BOTH the shot size and the angle (≥ 30°) — never just enlarge on the same axis (jump cut).
- Lock identity and geography at the top: one fixed description per character (face, hair, outfit) reused verbatim in every shot; state "A stays screen-left facing right, B screen-right facing left; the camera never crosses the 180° line".
- Eyelines: if A looks screen-right, B's single looks screen-left. Moving subjects keep the same screen direction across shots; exit screen-right → enter screen-left.
- Dialogue coverage: two-shot (establish) → over-the-shoulder / external reverse on A → reverse on B → closer internal reverse for the key line → reaction shot of the listener (speaker's line continues off-screen) → back to the two-shot.
- Camera movement: ONE clear move per shot, motivated (follow the subject, follow an eyeline, reveal something). Write start frame → move → end frame and a speed word (slow, steady, gentle, sudden). The subject moves first and the camera follows; the camera settles before the subject stops. Slow dolly in = intimacy / realisation; slow pull out = loneliness or an ending; avoid 360° spins, erratic handheld or back-and-forth pans unless intended.
- Cuts: cut on action (the movement starts at the end of one shot and completes at the start of the next), on a look toward something off-screen, or on a strong sound / beat. Within one clip use straight cuts; dissolves only for time or place changes; a match cut (similar shape or motion) is the most elegant transition.
- Action: keep chase directions consistent; split a big hit into wind-up (medium) and impact (closer on the same axis); shorten shots toward the climax.
- Sound: describe the soundscape and key sound effects with timing; let ambience or music carry across cuts (sound bridge); start the sound slightly before the picture of a new scene; keep sung or spoken lines short enough for the shot.
- Look: one consistent grade for the whole clip (state contrast, saturation, colour temperature, highlights / shadows); cinematic feel = shallow depth of field, side / back light, gentle motion blur, slow motion only at the peak.
- Vertical platforms: hook in the first 1–3 s (contrast, transformation, spectacle); keep the subject inside the centre safe area.
- Camera-move vocabulary (prefer these exact phrasings): ${CAMERA_MOVES.map((m) => m.text).join('; ')}.`;

/** Multi-shot / MV planning (chat agent) */
export const PLANNING_CRAFT = `## Multi-shot and MV planning rules
- Write the shot list first: each line "start–end seconds · shot size · camera position · which side of frame the subject is on · eyeline / movement direction · action · sound / dialogue".
- One piece of information per shot; open by establishing place and time, close by returning to a wide shot or pulling back.
- Fix the character sheet in one sentence (appearance, outfit) and reuse it verbatim in every clip; keep left/right positions and movement direction fixed for the whole film, never cross the line.
  To change direction, first insert a shot in a neutral direction (facing toward or away from the camera) or a cutaway.
- Joining clips: the end frame of one clip is the starting condition of the next (same subject position, movement direction, lighting and dominant colour);
  you can join two clips with a wipe cut (something in the foreground crosses and fills the frame), a match cut (similar shape / motion), or a sound bridge.
- MV pacing follows the song: verses use longer narrative shots (medium shots, a cut every 2–4 beats), choruses get denser (close-ups and action, a cut on every beat),
  the bridge uses slow motion or slow dissolves, and the last shot fades out on the song's final bar. Lyric subtitles stay short and appear with the rhythm.
- Emotional arc: opening hook → narrative → climax (shorter shots, tighter sizes) → resolution (pull back, fade out).
- One grading style for the whole film; alternate motion and stillness (let a moving shot settle before cutting to a static one); shorten shot lengths gradually before the climax.`;
