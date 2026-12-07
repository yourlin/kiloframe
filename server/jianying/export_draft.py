"""Turn a Studio work into a JianYing (剪映) draft with jianying-pro, so it can be edited further in JianYing.

Reads a JSON spec on stdin and prints one JSON line on stdout: {"ok": true, "name": ..., "dir": ...} or {"ok": false, "error": ...}.
The spec mirrors the Studio film: the clips in order on one video track (dissolves as JianYing transitions), the
music on an audio track (volume, start offset, looped to the film length, fade-out), subtitles as editable text.
Every file is copied into the draft folder by jianying-pro, so the draft does not depend on Studio's data folder.
Run with jianying-pro's Python (it needs that venv's packages); JY_SKILL_ROOT points at the jianying-pro checkout.
JY_DRAFTS_ROOT, when set, is the folder to write the draft into instead of JianYing's own drafts folder (a package that
Studio zips for download).
"""
import contextlib
import json
import os
import sys


def bootstrap():
    root = os.environ.get("JY_SKILL_ROOT", "").strip()
    scripts = os.path.join(root, "scripts")
    if not os.path.exists(os.path.join(scripts, "jy_wrapper.py")):
        raise RuntimeError(f"jianying-pro not found at {root or '(JY_SKILL_ROOT unset)'}")
    sys.path.insert(0, scripts)
    if sys.platform == "darwin" and "/opt/homebrew/bin" not in os.environ.get("PATH", ""):
        os.environ["PATH"] = "/opt/homebrew/bin:" + os.environ.get("PATH", "")


def build(spec):
    from jy_wrapper import JyProject  # noqa: E402  (after bootstrap)
    import pyJianYingDraft as draft  # vendored by jianying-pro

    us = lambda s: int(round(float(s) * 1_000_000))
    root = os.environ.get("JY_DRAFTS_ROOT", "").strip() or None
    p = JyProject(spec["name"], width=int(spec["width"]), height=int(spec["height"]), drafts_root=root, overwrite=False)
    look = spec.get("look") or {}
    track = "VideoTrack"
    # A transition picked from JianYing's library wins over the film's own dissolve
    trans = look.get("transition") or ("叠化" if spec.get("transition") == "fade" else None)
    t_sec = float(spec.get("transitionSeconds") or 0.5)
    starts = []
    for i, clip in enumerate(spec["clips"]):
        seg = p.add_media_safe(clip, track_name=track)
        if seg is None:
            raise RuntimeError(f"could not add clip {i + 1}: {os.path.basename(clip)}")
        starts.append(seg.target_timerange.start)
        if not spec.get("keepAudio", True) or spec.get("muteVoice"):
            seg.volume = 0.0
        if look.get("filter"):
            p.add_filter_simple(seg, look["filter"])
        if trans and i > 0:
            # A JianYing transition sits on the earlier segment of the pair
            p.add_transition_simple(trans, video_segment=prev, duration=us(t_sec))
        prev = seg
    total = p.get_track_duration(track)
    if look.get("effect"):
        p.add_effect_simple(look["effect"], start_time=0, duration=total)
    if look.get("sticker"):
        p.add_sticker(look["sticker"], start_time=0, duration=min(total, us(3)))

    bgm = spec.get("bgm")
    if bgm:
        vol = float(spec.get("bgmVolume", 0.6))
        offset = us(spec.get("bgmOffset") or 0)
        fade_out = us(spec.get("fadeOut") or 0)
        at = 0
        first = True
        while at < total:
            seg = p.add_audio_safe(bgm, start_time=at, duration=total - at, track_name="Music", volume=vol)
            if seg is None:
                raise RuntimeError("could not add the music")
            length = seg.material_instance.duration if hasattr(seg, "material_instance") else None
            if first and offset and length and offset < length:
                # Start the music where the film does (Studio's "music start")
                dur = min(seg.target_timerange.duration, length - offset)
                seg.source_timerange = draft.Timerange(offset, dur)
                seg.target_timerange = draft.Timerange(at, dur)
            at = seg.target_timerange.start + seg.target_timerange.duration
            first = False
            if seg.target_timerange.duration <= 0:
                break
        if fade_out:
            seg.add_fade(0, min(fade_out, seg.target_timerange.duration))

    style = {}
    if look.get("subtitle"):
        style["subtitle_template"] = look["subtitle"]
    elif look.get("flower"):
        style["flower"] = look["flower"]
    for c in spec.get("subtitles") or []:
        start, end = float(c["start"]), float(c["end"])
        if end > start and c.get("text", "").strip():
            p.add_text_simple(c["text"], start_time=us(start), duration=us(end - start), track_name="Subtitles", **style)

    # Narration for JianYing's own text-to-speech: one text segment per scene, from the start of its clip
    # (select the track in JianYing → 文本朗读 to voice it with any of JianYing's voices)
    for n in spec.get("narration") or []:
        i = int(n["clip"])
        if i >= len(starts):
            continue
        end = starts[i + 1] if i + 1 < len(starts) else total
        p.add_text_simple(n["text"], start_time=starts[i], duration=max(us(0.5), end - starts[i]), track_name="Narration")

    p.save()
    return {"ok": True, "name": p.name, "dir": p.draft_dir, "seconds": total / 1_000_000, "vip": p.get_vip_usage() if hasattr(p, "get_vip_usage") else None}


def main():
    spec = json.load(sys.stdin)
    try:
        bootstrap()
        # jianying-pro prints progress; keep stdout for the one result line
        with contextlib.redirect_stdout(sys.stderr):
            res = build(spec)
    except Exception as e:  # reported to Studio, which shows it to the user
        res = {"ok": False, "error": f"{type(e).__name__}: {e}"}
    print(json.dumps(res, ensure_ascii=False))


if __name__ == "__main__":
    main()
