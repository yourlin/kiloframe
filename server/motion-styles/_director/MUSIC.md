# 配乐编曲手册（muser）

muser 是本机的编曲引擎（免费，几秒钟一首，只出纯音乐、不唱歌）。**单独要一首纯音乐**（不要视频）时用 `make_music`：选 `mood`，或者按下面的格式自己写编曲放进 `arrangement`（先 `check_music` 校验），直接存成音频素材，不需要做片。要唱歌词的歌用 `compose_song`（生成式模型，收费）。

给成片配乐有两种用法：

1. **只选情绪**：`create_motion_film` 写 `bgm_mood`（calm / hopeful / bright / tech / warm / tense / cinematic / sad / epic / playful / mystery / romantic / lofi / chinese / chiptune / edm / jazz / rock / hiphop；后几种分别是忧伤、史诗、俏皮、神秘、浪漫、Lo-fi、国风、8-bit 游戏、动感电子、爵士、摇滚、嘻哈），换 `bgm_seed` 换一首。镜头起点自动算好传给配乐，段落和强拍落在剪辑点上。大多数片子用这个就够。
2. **自己编曲**：用户对音乐有具体要求（某种乐器、某个段落要起来、在某个镜头停住、某种风格）时，写一份 muser 工程，放在 `create_motion_film` 的 `bgm_arrangement`。先用 `check_music` 校验、看分析报告，改到没问题再交。

不管哪种，渲染后都会截到全片长度、最后 1.5 秒淡出、响度统一到 −20 LUFS（成片再在旁白处压低配乐并整体统一到 −16 LUFS），不用自己调总音量。

## 工程格式

```json
{
  "schema_version": 1,
  "tempo": 90,
  "time_signature": { "numerator": 4, "denominator": 4 },
  "seed": 1,
  "sections": {
    "intro": { "bars": 2, "chords": "Cmaj7 Am7" },
    "main":  { "bars": 4, "chords": "C G Am F" },
    "lift":  { "bars": 4, "chords": "F G Em Am" },
    "end":   { "bars": 1, "chords": "C" }
  },
  "form": ["intro", "main", "lift", "end"],
  "tracks": [
    { "name": "keys", "instrument": "poly.fm_electric_piano", "gain_db": -7,
      "parts": { "*": { "chordal": "1 5 8 3' 5' 3' 8 5", "octave": 4 }, "end": { "chordal": "c - - - - - - -", "octave": 4 } } },
    { "name": "bass", "instrument": "bass.finger", "gain_db": -8,
      "parts": { "main": { "chordal": "1 - - - 5 - - -", "octave": 2 }, "lift": { "chordal": "1 . 1 5 8 . 5 .", "octave": 2 } } },
    { "name": "drums", "instrument": "drums.acoustic", "gain_db": -12,
      "parts": { "lift": { "drummer": { "loop": "pop_ballad", "complexity": 0.3, "intensity": 0.5 } } } }
  ]
}
```

- **时间单位是拍**，1 拍 = 四分音符。4/4 拍一小节 = 4 拍 = `240 / tempo` 秒（90 BPM 一小节 2.667 秒）。
- `sections`：段落名 → `bars`（小节数）、`chords`（每个和弦占一小节；`"F G | Em Am"` 用 `|` 时一小节里平分）。和弦写法：`C` `Am` `Fmaj7` `G7` `Dm7` `Gsus4` `C/E` `Bb`。
- `form`：段落按顺序播放；条目可以带参数 `{ "section": "main", "transpose": 2, "mute": ["drums"], "seed": 3 }`。
- `parts`：每条音轨在每个段落演奏什么。键是段落名，`"main#2"` 只管第 2 遍，`"*"` 管其余段落；没写的段落这条轨休息。
- `chordal`：按当前和弦取音，每格 `step` 拍（默认 0.5 = 八分音符）。`1 3 5 7` 和弦音，`8` 高八度根音，`9` 九音，`c` 整个和弦（自动转位），`B` 低音，`.` 休止，`-` 延长；后缀 `'` `,` 升降八度，`!` 重音。`octave`：低音 2，和弦 3–4，琶音 / 旋律 5。
- 旋律：`chordal` 或 `"abc": "L:1/8\nK:C\nE2G2c4|..."`；加 `"transform": [{ "vary": 0.25 }]` 让重复处有变化，加 `"humanize": { "timing_ms": 6, "velocity": 0.08 }` 不那么机械。
- 鼓：`"drummer": { "loop": "<鼓型>", "complexity": 0–1, "intensity": 0–1 }`（自动加花、过门），或 `"grid": { "kick": "x...x...x...x...", "snare": "....x.......x...", "hat": "x.x.x.x.x.x.x.x." }`（每格 16 分音符，`X` 重音 `o` 轻）。鼓型只适用于 4/4。
- 段落可以有自己的速度：`"tempo": 96`（之后的段落沿用）；也可以有自己的拍号 `"time_signature": { "numerator": 2, "denominator": 4 }`（补半小节对齐剪辑点）。
- 效果：音轨或总线 `"effects": [{ "type": "reverb", "mix": 0.3, "decay_seconds": 2.2 }]`，常用 reverb / delay / chorus / compressor / eq。

## 对齐画面

- 算出每个镜头的起点（秒），让段落边界落在镜头起点上：段落时长 = `bars × 240 / tempo`。对不上时调这一段的 `tempo`（改动别超过 8%），或补一个 2/4 小节。
- 剪辑点上放强拍：新段落的第一拍是强拍；`drummer` 在段落前自动过门、段首有镲。想要更明显：在新段落的第一拍加 `"grid": { "kick": "X..............." , "crash": "X..............." }`。
- 曲式模板：
  - 短片（≤ 20 秒）：主题 4–6 小节 + 结尾和弦 1 小节。
  - 讲解片（30–90 秒）：引子 2 小节（只有铺底）→ A（和弦 + 低音）→ B（加鼓、旋律，在最重要的那个镜头起）→ 尾声 2 小节 → 结尾和弦 1 小节。
  - 广告（15–30 秒）：A 4 小节 → B（最满）在产品出现处 → 结尾和弦停在最后一个镜头。
- 结尾：最后一小节写主和弦长音（`"c - - - - - - -"`、低音 `"1 - - - - - - -"`），鼓只留第一拍。工程总长要 ≥ 全片长度，多出来的会被截掉淡出。
- 旁白很多的片子，音乐要稀：少用高音区旋律，铺底 + 低音 + 轻鼓就好；音量交给成片自动压低。

## 乐器（内置，已校准响度，gain_db 0 时大致一样响；常用 −6 到 −14）

- 键盘：`poly.polysynth_piano`（合成钢琴，没有真钢琴采样）、`poly.fm_electric_piano`、`poly.wurly`、`poly.juno_keys`、`organ.ballad`
- 铺底：`poly.soft_sine_pad`、`poly.warm_analog_pad`、`poly.glass_pad`、`poly.pwm_pad`、`poly.string_machine`、`poly.shimmer_pad`、`poly.dark_drone`、`strings.ensemble`、`choir.ooh`、`choir.aah`
- 弦乐 / 木管铜管：`strings.violin` `strings.cello` `strings.contrabass` `strings.violin_pizz` `strings.cello_pizz`、`wind.flute` `wind.clarinet` `wind.sax` `wind.trumpet` `poly.soft_horns`
- 拨弦 / 敲击：`guitar.nylon` `guitar.steel`、`mallet.marimba` `mallet.vibraphone` `mallet.celesta` `mallet.glockenspiel` `mallet.kalimba`、`poly.bell_pluck` `poly.trance_pluck` `poly.house_pluck`
- 低音：`bass.finger` `bass.slap`、`poly.deep_sub` `poly.moog_bass` `poly.synthpop_bass` `poly.rolling_bass`
- 鼓组：`drums.acoustic` `drums.lofi` `drums.808` `drums.909` `drums.house` `drums.cr78` `drums.trap` `drums.techno` `drums.dnb`
- 鼓型（drummer.loop）：pop_ballad、rock_basic、funk、disco、lofi、boom_bap、house_basic、techno_drive、jazz_swing、breakbeat、afrobeat、reggaeton_dembow、trap、ukg_2step、dnb_two_step、dnb_amen、dubstep_halftime

不允许：音频片段（`"instrument": "audio"`）、SFZ 音色库（`sfz:`）、歌声库（`ysvocal:`）、`@state` / 调律文件等引用本机文件的写法。第三方插件只有管理员在设置里开启后才能用，可用清单见 `get_music_guide` 返回的 `plugins`（写法：`"instrument": "plugin:<路径>"`，效果器 `{ "type": "plugin", "path": "<路径>" }`）。
