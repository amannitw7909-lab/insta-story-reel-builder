# Archive Stories — Implemented Features & Architecture Guide

> **Note on documentation:** [`README.md`](README.md) is the original phased implementation plan and development log. This document describes **everything actually implemented in the codebase right now** and how each subsystem works, so contributors and AI assistants (Antigravity) can locate the exact code and invariants needed for new requests. For automated workspace routing in Antigravity, see [`GEMINI.md`](GEMINI.md).

---

## 1. What Archive Stories Does

**Archive Stories** turns a set of real photos (4 photos up to a multi-thousand-photo folder) and/or video clips into two 9:16 vertical experiences, entirely in the browser with no backend, build step, or image generation:

1. **Story Slides (`Story slides` tab):** An interactive, Instagram-Stories-style multi-slide player (`720×1280` logical layout units drawn at `1080×1920`) with 18 distinct layouts across 5 curated Story templates, per-photo adaptive colour grading, subject-aware cropping, behind-the-sky depth titles on masked samples, "why" notes, and original-photo comparisons.
2. **Reel with Music (`🎵 Reel with music` tab):** A 9:16 video cut on the beat to procedural music synthesised in pure JavaScript (`44.1 kHz` stereo PCM, Web Audio / `<audio>`), with selectable target durations (`Auto`, `15s`, `30s`, `45s`, `1m`, `1:30`) or natural clip length, 7 visual Reel templates, mixed photo + video or video-only modes with inline clip trimming and audio mixing (`Music only`, `Music + Clips (ducked)`, `Original clip audio`), animated Ken Burns / horizontal pan moves, narrative captions, a silent beat before the drop, additive beat flashes, an end card, live seek scrubbing, and MP4/WebM recording.

### Core Invariants & Rules
- **Real photos only:** Nothing is ever generated or inpainted. No image-generation models.
- **No build step, no server, no frameworks:** Plain HTML/CSS/ES5-6+ JS + Canvas + Web Workers + static files. Served directly from the repo root (e.g., GitHub Pages `main` branch `/`).
- **Privacy first:** Photos never leave the device during scanning, grading, story building, or reel synthesis. Only one numbered JPEG contact sheet (`~1200 px` wide) leaves the browser if—and only if—the user explicitly clicks a **✨** AI button under *"Let AI write it"*.
- **Zero-AI baseline:** Sample stories, folder scanning, adaptive grading, automatic story planning (`autoPlan()`), automatic reel planning (`ReelPlan.auto()`), 8 built-in reel tales, and all 7 music styles work with no AI or API keys at all.
- **Dual deployment (`PURE` mode on `claude.ai`):** `index.html` detects whether it is running on GitHub Pages/localhost vs as a `claude.ai` artifact (`ON_CLAUDE`). On `claude.ai`, `PURE = true` disables all colour grades, vignettes, flashes, captions, and Story Slides; Claude only chooses photo order, crops, and music while photos stay pixel-unedited.

---

## 2. Quick Start & Repository Map

### Running Locally
```bash
python -m http.server 8000
# Open http://localhost:8000
```
Compare the browser reel against the original Python laptop reel:
- Open `http://localhost:8000/reel/browser.html`

### Repository Structure
| Path | Role |
|---|---|
| [`index.html`](index.html) | Core web app: UI stages, workspace mode tabs (`#wmodes`), interactive selection tray (`#tray`), 2D drag/keyboard `sortable()`, inline video inspector/trimmer, Story player, 18 slide layouts (`L`) + 5 Story templates (`STORY_TPLS`), adaptive colour grading (`grade`), `autoPlan` / `occasionPlan`, BYO-API & `claude.ai` `askModel()`, export (`#share`, `#video`, `#reelsave`), and embedded saved stories (`#saved-*`). |
| [`scan.js`](scan.js) | Folder & multi-photo pipeline (`window.ASScan`): worker orchestration, screenshot/forward filtering, GPS/time moment grouping, burst/blur/exposure picking, interactive `#mdet` curation (remove, restore burst duplicates in chronological/neighbor order, 2D drag reorder synced with `#tray`), on-device CLIP re-ranking (`look()`), and moment cards UI (`#moments`). |
| [`scan-worker.js`](scan-worker.js) | Web Worker for Stage 1 & 3: reads initial file bytes (`64 KB`+) for JPEG EXIF/GPS/embedded thumbnail, sniffs PNG/WebP/HEIC, parses filename dates, computes 480 px quality metrics (`scores`) and 64-bit `dhash`. |
| [`ml/ml-worker.js`](ml/ml-worker.js) | ES module Web Worker running `Xenova/clip-vit-base-patch32` (`dtype: 'q8'`) via vendored `transformers.js` (WASM) to produce normalized 512-d image embeddings. |
| [`ml/prompts.json`](ml/prompts.json), [`ml/clip-text.json`](ml/clip-text.json) | Zero-shot prompt definitions (people + 13 scene categories) and their 53 precomputed CLIP text embeddings. |
| [`ml/aesthetic-head.json`](ml/aesthetic-head.json) | LAION Aesthetic Predictor v1 linear weights (`512` dims + bias `3.421471`) applied to CLIP image embeddings (`1–10` score). |
| [`vendor/transformers/`](vendor/transformers/README.md) | Vendored `@huggingface/transformers` (`4.3.2`) + `onnxruntime-web` (`ort-wasm-simd-threaded.jsep.mjs` / `.wasm`) so zero runtime CDN calls are needed. |
| [`reel/synth.js`](reel/synth.js) | Pure-JS DSP synthesis engine (`window.Synth`): seeded RNG, Butterworth biquads, stereo `Mix`, `OfflineAudioContext` `ConvolverNode` reverb, `gate()`, look-ahead RMS/peak `master()` limiter, folk & band/electronic instruments, WAV encoder. |
| [`reel/folk.js`](reel/folk.js) | 9-section Rajasthani folk arrangement (`window.Folk`): `LEN`, `layout(sections, lens)`, `fitBeats()`, `score()`. |
| [`reel/music.js`](reel/music.js) | 7 music styles (`MOODS`), 7 scales (`SCALES`), 18 named tracks (`TRACKS`), `tuneOf()` validator/sanitizer, `trackFor()` photo-to-style matcher, `fitDeg()`, `Music.score()` with flexible section lengths (`lens`). |
| [`reel/plan.js`](reel/plan.js) | Reel planner (`window.ReelPlan`): `GRADES`, `DURATIONS`, `ARC_LADDER`, `planForDuration()`, `REEL_TEMPLATES`, `sectionsFor()`, `ROLE`, saved `JAISALMER` & `APOLLO` specs, `auto()` (dates / user lines / 8 `TALES` / `customOrder`), `prompt()` / `promptPure()`, `fromSpec()`, `CUTS`, `moves()` / `cropMoves()`, `build()` (including `clips` video timeline). |
| [`reel/film.js`](reel/film.js) | `1080×1920` reel compositor & playback/recording engine (`window.Film`): grades photos once & renders `<video>` clips with CSS filter approximation, renders 7 reel templates + camera moves + vignette + silent beat + flashes + captions + countdown chapters + drop title + end card, handles `<audio>`/Web Audio video-audio ducking & recording. |
| [`reel/export.js`](reel/export.js) | Story canvas exporter (`window.ArchiveReel`) for the offline Beats pipeline (`collect`, `download`). |
| [`reel/browser.html`](reel/browser.html) | Side-by-side comparison page playing the browser-synthesised Jaisalmer reel next to the pre-rendered Python [`reel/reel.mp4`](reel/reel.mp4). |
| [`reel/capture.mjs`](reel/capture.mjs) | Zero-dependency Node 22+ CDP script that opens `index.html` headlessly and saves `story.json` + slide PNGs into `reel/out/`. |
| [`reel/story_to_reel.py`](reel/story_to_reel.py) | Python adapter converting `story.json` + slide PNGs into a beat-synced MP4 using the external Beats engine + `ffmpeg` + cut verification (`cuts.md`). |
| [`reel/tale.py`](reel/tale.py), [`reel/jaisalmer_tale.py`](reel/jaisalmer_tale.py), [`reel/voice.py`](reel/voice.py) | Original Python/numpy reference synth + renderer for *"The Last Line"* (`reel/reel.mp4`) and optional Kokoro TTS Hindi voiceover. |
| [`img/`](img/), [`mask/`](mask/) | Built-in sample archives: `img/jaisalmer/` (24 photos + `credits.json` + 2 sky masks), `img/apollo11/` (20 photos + `credits.json`), `img/` (24 Kodak PhotoCD images + 6 sky masks). |
| [`tools/`](tools/) | Utility scripts: `fetch_commons_sample.py`, `fetch_nasa_sample.py`, `make_sky_masks.py`, `make_test_roll.py` (synthetic ~3,000-file camera roll generator), `build-clip-text.html`. |
| [`CLAUDE.md`](CLAUDE.md), [`README.md`](README.md), [`HANDOFF.md`](HANDOFF.md), [`SESSION-2026-12-10.md`](SESSION-2026-12-10.md), [`SESSION-2026-12-11.md`](SESSION-2026-12-11.md), [`plans/browser-ai.md`](plans/browser-ai.md) | Historical plans, session notes, Claude Code instructions, and future Chrome/Edge built-in AI probe plan. |

---

## 3. UI Flow, Stages & Runtime Modes (`index.html`)

### 3.1 Stages (`STAGE` / `.wrap[data-stage]`)
The app tracks `STAGE` (`'start'`, `'scan'`, `'made'`) and workspace mode `WMODE` (`'photos'`, `'mixed'`, `'videos'` via `#wmodes` tabs inside the main workspace):
- **`start` (initial load):**
  - Displays the `#wmodes` workspace mode tabs (`Photos`, `Photos + Videos`, `Videos only`), hero headline, file picker (`#files`), `"or pick a whole folder"` (`#folder`, hidden in `videos` mode and on touch devices), three privacy promises, and example buttons (`Jaisalmer`, `Apollo 11`, `Kodak film`, shown in `Photos` mode).
  - Adding a video in `Photos` mode (via `#files` or `#files-add`) automatically switches `WMODE` to `'mixed'`. Both `'mixed'` and `'videos'` modes hide `#tabs` / Story Slides and build reels directly (`'mixed'` defaults clip sound `VAUDIO` to `'music'` = **Music only**; `'videos'` defaults pace `CUTSTYLE` to `'clips'` and `VAUDIO` to `'duck'`).
  - Meanwhile, the default sample archive (`A = 'jaisalmer'`) loads and starts playing immediately inside the sticky 9:16 `#phone` frame on the left (desktop) or below the hero (mobile).
- **`made` (entered as soon as user media or an example set finish loading via `made()`):**
  - Shows `#tabs` (`Story slides` `#t-story` vs `🎵 Reel with music` `#t-reel` when `!PURE && WMODE === 'photos' && !hasVideo()`), chosen-media summary card (`#thumbs`, `#have-t`, `#have-s` date span or `"custom dragged order"`), replace/folder controls, `#traywrap` curation grid (`#tray` 2D pointer/keyboard `⋮⋮` sortable tiles, `×` remove down to min `4` photos or `1` clip, `▶ <len>` trim toggle on video tiles opening `#ptrim` Start/Keep sliders, `#files-add` `+ Add`, `#tray-burst` shortcut when scan burst duplicates exist, `#tray-reset` when manually dragged, `#prems` collapsible Removed drawer with chronological/neighbor `+ Add` restore), and optional title input `#place` (`"Call it"`).
  - Shows primary action buttons: **`▶ Play reel`** (`#reelmake`), **`↻ Remix`** (`#remix`), **`Save reel`** (`#reelsave`), **`Save pictures`** (`#share`), **`Save video`** (`#video`).
  - Shows **`#stpls`** (`Template` selector on Story tab), **`#music`** controls (`Length` `#durs` / `Template` `#rtpls` / `Story` `#tales` / `Music` `#moods` / `↳ Song` `#tracks` / `Pace` `#cuts` including `Natural clips` when videos exist / `Clip sound` `#vaudio` when videos exist), **`#moments`** (`Other sets from this folder`, `#mdet` `Use these N photos`, and skipped/burst restoration — placed right below `#reelstat`), **`#how`** (`"Change the words"` with 3 modes: `auto`, `mine`, `ai`), and **`#why`** (`"Why each slide looks the way it does"` — interactive slide editor for headers, captions, before/after labels, colour edits, layouts, notes, and `"Originals in this slide"` photo slots).
  - **Note on `scan` stage:** CSS and `#scanbox` still define a `data-stage="scan"` state, but in the current code `stage('scan')` is never called. Scanning a large folder immediately opens the top moment (`MOMENTS[0]`) in `stage('made')` while rendering `"Other sets from this folder"` in `#moments` below the controls.

### 3.2 Live Visual Feedback During Loading
- **`peek(src, rot)` (`#peek`):** While `direct()` reads photos or `ASScan.run()` scans a folder, up to `PEEKN = 45` square 120 px thumbnails stream into a 5-column grid inside the phone screen (cycling slot `(PEEK.n * 17) % 45` once full, throttled to every 30 ms) behind the busy overlay (`#load`), replacing the default sample visually from the first second.
- **`pickSheet()` (`#reelstage.sheet`):** While `makeReel()` synthesises audio and prepares frames in the background, `#reelc` displays a contact-sheet grid of up to 20 picked photos underneath `#reelov`.

### 3.3 Standard Mode vs `claude.ai` (`PURE`) Mode
- `ON_CLAUDE` is `true` if `window.claude` exists OR `location.hostname` is outside GitHub Pages (`*.github.io`), `file://` (`''`), or local/loopback/LAN hosts (`localhost`, `127.*`, `0.0.0.0`, `[::1]`/`[::]`, private IPs, `*.local`).
- When `PURE = ON_CLAUDE` is `true`:
  - UI copy updates to emphasize zero pixel edits (`"Real photos, never edited. No filters and no captions: only crops and music."`).
  - `#wmodes` workspace mode tabs, `#stpls` Story templates, `#rtpls` Reel templates, `#traywrap` reorder/remove UI, `Story slides` tab (`#tabs`), `"Tell it my story"` (`.mode[data-mode=mine]`), and `#tales` are hidden; `#how` moves above `.acts`; `tab('reel')` is forced; default mode in `made()` is `'ai'`.
  - `ReelPlan.build(..., { pure: true })` enforces `orig` grade, no vignette, no beat flashes, no captions/drop word, and a plain `#0b0b0b` end card.
  - On initial load, `makeReel()` runs automatically for the default Jaisalmer sample.

---

## 4. Story Slides Player, Layouts, Color Grading & Planning (`index.html`)

### 4.1 Player Mechanics
- **Canvas resolution:** Laid out in `720×1280` (`SW × SH`) and scaled by `K = 1.5` (`mkL`) to `1080×1920` (`K * SW × K * SH`).
- **Safe area:** Key titles and text are positioned between `SAFE_T = 170` and `SAFE_B = 1110` (`SH - 170`) so Instagram overlay UI does not cover them.
- **Timing & controls:** `DUR = 5500` ms per slide with `450` ms CSS opacity transition; `.kb` runs a 6 s `1.07 → 1.0` zoom-out (`@keyframes kb`); `.pan` translates horizontally (`--pan`); `.aft` wipes via CSS `clip-path` (`2.6 s` after `0.9 s` delay). Tap left 35% (`#tl`) / right 65% (`#tr`) or `ArrowLeft` / `ArrowRight` (when not typing in a field or tablist) to navigate; press-and-hold `>= 250 ms` on `#phone` pauses (`held` flag prevents release from triggering a tap).
- **Interactive slide editor (`#why` / `note()` / `renderSlide()`):** Opening `"Why each slide looks the way it does"` pauses auto-advance (`whyPaused`, toggleable via `▶ Auto-play` / `❚❚ Pause`), shows clickable slide switcher pills (`#w-pills`) + `‹`/`›` controls, and lets you live-edit each slide's core header (`s.word`, or `Before label` / `After label` / `Bottom badge` on `beforeafter`, or `Story title` / `Closing line` on `end`), caption (`s.caption`), colour edit (`s.edit`: `auto` or explicit preset), layout (`s.layout`, adapting photo counts via `photosForLayout()`), slide note (`s.note`), magnifier aim (`s.spot` on `detail` thumbnails), and slot photos (`#orig` selects), plus `Reset slide` (`ORIG_STORY` snapshot). Edits redraw only the affected slide via `renderSlide()` and invalidate `SHARE` / `VIDEO` export caches.

### 4.2 All 18 Slide Layouts (`L` and `LIMIT`)
| Layout | `LIMIT` | Visual & Mechanics | Motion |
|---|---|---|---|
| `depth` | 1 | Full-bleed photo with huge uppercase `Anton` word (`fit()` up to `420 px`). If a sample has a preloaded alpha foreground `MASK[n]`, the foreground is drawn a second time over the text (`destination-in`) so the word sits behind buildings/masts; luminance of top 25% switches ink dark (`#17120d`) vs white. If unmasked & wide (`aspect > 1.15`), uses `fitPhoto()` blurred backdrop with title in the top band. | `kb` |
| `beforeafter` | 1 | Renders two full canvases: `raw` (customizable `s.before`, default `ORIGINAL` / `RAW SCAN`) on bottom, graded `s.edit` (`aft`, customizable `s.after`, default `s.edit.toUpperCase()`) wiping left-to-right on top, plus a customizable `.tag` pill (`s.tag`, default `"Edit: <name>"`). Uses `fitPhoto()` if wide. | `wipe` |
| `polaroids` | 3 | Warm textured paper (`#ece3d4`), faint `word` at top, 3 rotated white-bordered polaroids (`-7°`, `+5°`, `-3°`), `Caveat` handwritten caption on the 3rd polaroid. | static |
| `grid4` | 4 | Dark background (`#0d0c0b`), 2×2 grid of `1:1.1` cells sharing one grade, `word` above, `Inter` caption below. | static |
| `stack2` | 2 | Two full-width `720×640` photos stacked vertically with large white `word` (up to `300 px`) and `caption` centered over the seam. | `kb` |
| `mosaic` | 1 (+ tiles) | Rebuilds photo `s.photos[0]` on a `54×96` grid by nearest RGB Euclidean distance against `TILE` (every photo in the current set plus up to 600 scan thumbnails if from a scan), tinted with `0.4` alpha of the target cell colour, bottom dark gradient + `word` + `caption`. | `kb` |
| `pan` | 1 | Scales a wide landscape photo to full height (`SH`) and wider-than-screen width (`Wl`), animating horizontal pan (`--pan`) under a fixed top gradient/title overlay canvas (`o`). | `pan` |
| `filmstrip` | 4 | Dark film strip (`#211a14`) with sprocket holes and orange frame numbers (`17..20A`). Reorders `[ps[1], ps[0], ps[2], ps[3]]` and circles `ps[0]` (the keeper) in a double-pass hand-drawn red grease-pencil loop (`rgba(222,38,38)`), with `Caveat` note (`"this one"`). | static |
| `palette` | 1 | Top `720×720` graded photo over `#f3eee6` paper, `word`, 5 rounded colour swatches computed via 12-iteration k-means (`palette5()`, sorted darkest to lightest) with `#HEX` labels and caption. | static |
| `split` | 2 | Diagonal slash (`y1 = 0.62*SH` left to `y2 = 0.38*SH` right) separating photo `a` (top) and `b` (bottom) with 6 px white divider, `caption` split on `/` into top-left and bottom-right labels, and `word` rotated along the diagonal. | `kb` |
| `detail` | 1 | Full-bleed photo with a `2.6×` circular magnifier (`R = 170`) connected by a callout line to either `s.spot: [u, v]` or automatic `detailSpot(n)` (6×6 grid scoring squared Laplacian texture weighted toward the visible 9:16 center). | static |
| `postcard` | 2 | Aged paper (`#d8c4a2`) with tilted postcard of photo `a`, `place` bottom-left, perforated postage stamp (`b || a` in `faded`), circular postmark (`arcText()` with place + today's date + wavy cancel lines), and `Caveat` caption below. | static |
| `huestrip` | 0 | Sorts all `N` photos in the set by saturation-weighted circular mean hue (`hueOf()`, desaturated greys sorted last), squeezes each into a `1×256` column across `SW`, and overlays a dark center band with `word` (`"N COLOURS"`) and caption. | `kb` |
| `cover` | 1 | Magazine cover: full photo (or `fitPhoto()` if wide & unmasked), top `Anton` masthead `word` (up to `230 px`), `"ISSUE 01 · MON YYYY · REAL PHOTOS ONLY"`, up to 3 `/` cover lines with gold accent bars (`#ffd34d`), and synthetic bottom-right barcode. | `kb` |
| `years` | 3–4 | Chronological vertical timeline (`#0f0d0b`) with center spine, alternating left/right frames (`310×196`), pink nodes (`#ee7aa8`), and `labelOf(n)` (year if multi-year, else `Mon DD`). | static |
| `number` | 1 | Graded photo (`s.edit \|\| 'mono'`) darkened by `0.64` alpha, giant `Anton` numeral (`word`, up to `460 px` — e.g., `"8"` days or `"5"` years) and pink caption explaining what the archive itself proves. | `kb` |
| `gallery` | 1 | Crisp cream museum mat (`#f7f5f0`) with a centered 4:5 photo frame, 5 `palette5()` colour swatch dots below, minimal `word` header, and `Inter` caption underneath. | `kb` |
| `end` | 0 | Filmstrip of up to 5 distinct photos used across the story (`faded`), uppercase `story.title`, customizable `Caveat` closing line (default `"that's a wrap"`), and archive credit footer when `!MINE`. | static |

### 4.3 Color Grading & Photo Analysis (`PRESET`, `grade()`, `stats()`, `pickEdit()`)
- **Pixel analysis (`stats(n)`):** Downsamples photo to `96 px` wide (cached in `STAT` WeakMap) and computes `mean` (BT.601 luminance), `std` (luminance std dev), `sat` (mean HSV saturation), `blue` (hue 175–255°, `S > 0.18, V > 70`), `warm` (hue 18–55°, `S > 0.25, V > 80`), `red` (hue `<18°` or `>335°`, `S > 0.4`), and `skin` (YCbCr `Cr ∈ (140,175), Cb ∈ (85,128), L ∈ (60,230)`).
- **Presets (`PRESET`):**
  - `warm`: `con 1.14, sat 1.18, vib 0.45, lift 6, RGB (1.07, 1.01, 0.90), grain 6, vig 0.30`
  - `teal`: `con 1.20, sat 1.25, vib 0.50, lift 2, split 52` (pushes highlights warm/red and shadows cool/blue), `grain 4, vig 0.30`
  - `punchy`: `con 1.24, sat 1.40, vib 0.60, lift 0, grain 3, vig 0.22`
  - `faded`: `con 0.92, sat 1.02, vib 0.30, lift 22, RGB (1.04, 1.00, 0.97), grain 8, vig 0.20`
  - `mono`: `con 1.28, sat 0, lift 8, RGB (1.04, 1.00, 0.95), grain 14, vig 0.40`
  - `golden`: `con 1.18, sat 1.12, vib 0.35, lift 0, RGB (1.04, 1.00, 0.93), hiWarm 34, shade 0.86, grain 5, vig 0.36`
  - `raw`: `null` (untouched).
- **Adaptive Strength (`ADAPT = true` in `grade()`):**
  - Samples every 16th pixel: computes `satK = clamp(1 - (sm - 0.3) * 1.8, 0.4, 1)` to prevent neon clipping on vivid shots; `conK = clamp((74 - sd) / 30, 0.3, 1)` when `p.con > 1` so high-contrast shots don't crush blacks/highlights; exposure gamma LUT pulls midtones halfway toward luminance `118`—except dark frames (`lm < 75`), which keep `e = 1` so night shots stay night.
  - Applies vibrance (`(1 - s0)` boost), contrast around 128, split toning (`p.split`), highlight warming + shadow deepening (`p.hiWarm` / `p.shade`), channel multipliers, black-point lift, random film grain, and radial canvas vignette.
- **Automatic Edit Selection (`pickEdit()` & `groupEdit()`):**
  1. `mean < 70` → `sat > 0.3` ? `punchy` (glowing night lights) : `mono`
  2. `warm + red > 0.35 && sat > 0.42 && blue < 0.06 && mean < 135` → `golden`
  3. `blue > 0.3` → `teal`
  4. `blue > 0.12 && warm > 0.2` → `teal` (warm stone vs blue sky)
  5. `sat < 0.1` → `mean > 135` ? `faded` : `mono`
  6. `std < 40` → `punchy`
  7. `sat > 0.5` → `faded` (keeps vivid frames from going neon)
  8. `warm > 0.25 || skin > 0.12` → `warm`
  9. Fallback → `punchy`.
  Multi-photo slides (`groupEdit()`) take the majority vote of `pickEdit()` across their photos and explain why (`"<k> of <m> photos call for it"`).

### 4.4 Subject Framing & Cropping
- `centreOf(n)`: Returns hand-set `FOCUS[n]` if present (used by Apollo 11), otherwise scans a 64 px downscale weighted by `(Laplacian + 40 * saturation)^1.5`, pulled 70% toward center (`0.7*mean + 0.15`) and cached in `CENTRE`.
- `aim(n, w, h)` maps `centreOf(n)` into valid `[0..1]` pan offsets so a cover-crop (`coverF`) centers the subject without overflowing frame bounds.
- Note: An experimental `segment(img)` sky-flood heuristic exists at lines 431–449 of `index.html`, but is intentionally unused; user photos always place titles on top rather than guessing masks.

### 4.5 Story Planning (`autoPlan`, `occasionPlan`, `storyPlan`)
- **Story Templates & Planning (`STORY_TPLS`, `autoPlan`, `occasionPlan`, `storyPlan`):**
  - **Saved stories:** On first open (and whenever `!MINE && !remix && !#place && STORY_TPL === 'classic' && !CUSTOM_ORDER && !REMOVED.length`), sample archives load hand-directed JSON plans from `<script type="application/json" id="saved-jaisalmer|saved-apollo|saved">`.
  - **5 Story Templates (`STORY_TPLS` / `#stpls`):** `classic` (*Mixed classic* across all layouts), `analog` (*Analog journal*: `cover` → `filmstrip` → `polaroids` → `postcard` → `beforeafter` → `end`), `editorial` (*Editorial magazine*: `cover` → `split` → `detail` → `palette` → `stack2` → `end`), `recap` (*Day / Trip recap*: `cover` → `years` → `grid4` → `number` → `huestrip`/`mosaic` → `end`), and `gallery` (*Minimal gallery*: up to 8 `L.gallery` 4:5 museum-mat frames → `end`).
  - **Custom Drag Order Preservation (`CUSTOM_ORDER`):** When the user drags items manually in `#tray` or `#mdet`, `autoPlan({ customOrder: true })` skips chronological `occasionPlan()` overrides and walks `IMG` strictly sequentially in the dragged order.
  - **Chronological archives (`occasionPlan`):** Triggers in `classic` mode when `!CUSTOM_ORDER`, `timeline !== false` (`jaisalmer` sets `timeline: false` because its Commons dates are upload dates, not capture dates), `>= 60%` of photos have timestamps, `>= 3` distinct date labels exist, and the span is `>= 2 days`. Builds: `cover` → `split` ("THEN & NOW") → `years` timeline → busiest-date stretch (`filmstrip` / `polaroids` / `grid4`) → `detail` → `number` (years or days) → `mosaic` → `end`.
- **General stories (`autoPlan`):** Picks `depth` (preferring masked sample photos or widest photo) or `cover` (most saturated photo), samples 3–6 varied layouts from `C` (`pan` if `aspect > 1.55`, `polaroids`, `grid4`, `filmstrip`, `palette`, `split` if brightness diff `>= 40`, `detail`, `postcard`, `stack2`, `beforeafter` on flattest photo), optionally inserts a second masked `depth`, ends with `huestrip` (50% chance when `N >= 10`) or `mosaic` (most saturated photo, tiled from `TILE`), then `end`.
- **Remix (`storyPlan(true)`):** Retries `autoPlan()` up to 6 times until slide 0 differs in layout or photo from the currently playing story.
- **User words (`MODE === 'mine'`):** Replaces captions evenly across non-payoff/non-end slides from `LINES`.

---

## 5. Large-Folder Scan & On-Device ML (`scan.js`, `scan-worker.js`, `ml/`)

### 5.1 Entry Thresholds (`index.html` & `scan.js`)
- **`Choose photos` (`#files*`):**
  - `< 6` files or sets containing video clips → `direct()` reads EXIF/filename dates via `ASScan.meta()` (worker pass without grouping) and video metadata via `inspectVideo()`, decodes up to `2048 px`, sorts chronologically if `>= 60%` have timestamps, and builds immediately.
  - `>= 6` photo-only files → hands off to `ASScan.run()` (falling back to `direct()` if unavailable, e.g. under `file://`).
- **`or pick a whole folder` (`#folder*`):** Always goes straight to `ASScan.run()`, filtering for `IMG_RX` (`jpg/jpeg/png/webp/heic/heif`). Folders with `<= 30` usable photos still run quality/burst picking (`pick(mo, { keepAll: true })`) and render `"Other sets from this folder"` (`#moments`), `"Use these N photos"` (`#mdet`), and `"burst duplicate"` restoration in `.mskip` (auto-expanded whenever burst duplicates are detected).

### 5.2 Stage 1 & 3 — Parallel Metadata + Pixel Scoring (`scan-worker.js`)
- Spawns `clamp(hardwareConcurrency - 1, 1, 6)` workers, keeping 2 files in flight per worker.
- **Fast header parse (`exif()`, `tiff()`):** Reads only the first `64 KB` (`HEAD = 65536`; expands to `m.need` if an `APP1` EXIF block exceeds 64 KB). Extracts:
  - Camera `make`, `model`, `orient` (EXIF orientation `1..8`).
  - `DateTimeOriginal` (`0x9003`), `OffsetTimeOriginal` (`0x9011`), `SubSecTimeOriginal` (`0x9291`).
  - `GPS` latitude/longitude (`N/S`, `E/W` rational DMS).
  - Embedded JPEG thumbnail (`IFD1` `0x0201`/`0x0202` byte slice, rotated visually via `thumbRot` in the DOM).
- **Timestamp fallback (`when()`, `fromName()`):**
  1. EXIF `dto` (`src: 'exif'` or `'exif-local'`).
  2. Filename date/time regex (`src: 'name'`), recognizing `IMG_YYYYMMDD_HHMMSS`, `PXL_YYYYMMDD_HHMMSSmmm`, `IMG-YYYYMMDD-WA####` (uses `-WA` counter seconds to preserve WhatsApp order when `nohour`), `WhatsApp Image YYYY-MM-DD at HH.MM.SS`, `Screenshot YYYY-MM-DD HHMMSS`, etc.
  3. `file.lastModified` (`src: 'file'`).
- **Pixel scoring (`scores()`, `dhash()`):**
  - Sniffs non-JPEG formats (`png`, `webp`, `heic`); `heic` and `other` skip immediately (`skip: 'heic'` / `'unsupported'`).
  - Decodes `createImageBitmap(file)` and scores a `<= 480 px` scaled `OffscreenCanvas`:
    - `lum` (mean luminance), `dark` (`l < 28` fraction), `bright` (`l > 245` fraction), `colour` (Hasler-Süsstrunk R-G / Y-B opponent spread + mean), `sharp` (variance of 4-neighbor Laplacian), `flat` (fraction of adjacent identical pixels — detects UI chrome/screenshots).
    - `dhash`: 9×8 grayscale horizontal difference hash stored as two 32-bit integers `[a, b]`.
  - If no embedded EXIF thumbnail was present, renders a `160 px` JPEG `thumbBlob`.

### 5.3 Classification (`classify()` in `scan.js`)
- **`screenshot`:** `type === 'png' && !camera && (flat > 0.25 || h > w * 1.9)` OR filename matches `/screenshot|screen shot|scrn/i`.
- **`forwarded`:** `!camera && (src === 'file' || /-WA\d|whatsapp/i.test(name))`. Crucially, forwarded images are marked `skip = 'forwarded'` **only if `fwd.length < kept / 2`** — so a folder composed mostly of WhatsApp-shared or downloaded photos is preserved as the trip itself.
- If zero usable photos exist and `heic > 0`, displays Windows HEIC guidance (`Settings › Camera › Formats › Most Compatible` on iPhone).

### 5.4 Stage 2 — Moment Grouping (`findHome()` & `moments()`)
1. **Home inference (`findHome()`):** Buckets GPS coordinates to `0.1°` cells and counts unique calendar days per cell; the cell with the most distinct days is `home` (median lat/lon of its points).
2. **Sessions:** Sorts usable photos by timestamp `t` and splits whenever consecutive gap `> 2 hours`. Each session computes median GPS and distance `km` from `home`; `far = km > 40`.
3. **Trips vs Days vs Everyday Dumps:**
   - Adjacent `far` sessions `< 48 hours` apart and `< 400 km` apart merge into a `trip` (temporarily absorbing intervening no-GPS sessions, and trimming trailing no-GPS sessions back to `local`).
   - Kept moments: `trip` with `>= 15` photos; `local` with `>= 30` photos (`day`: `"An evening"` if `< 7 h` starting `>= 16:00`, else `"A big day"`).
   - Remaining photos are grouped by `YYYY-MM` and merged into 3-month quarterly buckets (`>= 20` photos → `everyday`, `"Photo dump"`).
   - Sorted by priority (`trip: 3, day: 2, everyday: 1`) + recency/size `score`.
   - Always appends `"The whole folder"` (`all`, if `>= 4` usable photos and not redundant) so the user never hits a dead end.
   - **Undated guard:** If `> 50%` of a moment's items have `src === 'file'`, `undated = true` prevents fake date titles (`"Your photos"`, `"no dates on these photos"`).

### 5.5 Stage 3 — Within-Moment Picking (`pick()`)
1. **Quality drops:** `too dark` (`lum < 38 || dark > 0.55`), `blown out` (`bright > 0.5`), `blurry` (`sharp < max(40, medianSharp * 0.06)`).
2. **Burst deduplication:** Groups consecutive frames if both have camera timestamps (`src !== 'file' && !nohour`) and `Δt < 1.5 s` (or `Δt < 4 s` with `ham(dhash) <= 18`), OR if non-camera frames have `ham(dhash) <= 12` (so copied folders with timestamps seconds apart don't collapse unrelated photos into one burst!). Keeps frame maximizing `sharp * (1 - dark)` and marks the rest `'burst duplicate'`.
3. **Time-sliced selection:** Computes quality `q = log(1 + sharp/ms) + 0.8*log(1 + colour/mc) - 1.5*|lum - 120|/255 - bright`. Splits `pool` into `K = min(24, max(min(pool.length, 14), round(pool.length / 6)))` time slices, picking the highest-`q` frame per slice with `ham(dhash, prev) > 10` and attaching human-readable `why` chips (`"best of a N-shot burst"`, `"most colourful of the moment"`, `"vivid colour"`, `"crisp detail"`, or `"best of M from <time>"`).
4. **Fallback & Interactive Moment Curation UI (`open()`, `removePick()`, `restoreSkipped()`, `insertInOrder()`):**
   - When opening a moment (`story(m)`), if `< 4` picks exist, falls back to up to 24 evenly spaced non-flawed (or all) items.
   - Inside `#mdet`, picked photos render in `.mgrid` with `×` removal (`removePick()`, enforcing `min 4`) and 2D Pointer/Keyboard `⋮⋮` drag handles (`AS.sortable()`). Reordering sets `m.customOrder = true`, unlocks `"Reset to date order"`, and syncs bi-directionally with host `#tray` (`story(m, { syncOnly: true })` and `ASScan.syncFromHost()`).
   - `.mskip` lists all `'burst duplicate'` and `'removed by you'` items without truncation, each with a `+ Add` button (`restoreSkipped()`). `insertInOrder()` slots restored photos at their exact chronological position — or right adjacent to their original `burstOf` keeper / closest original neighbor even when `m.customOrder` is active.

### 5.6 Stage 4 — Optional On-Device CLIP (`look()` + `ml/ml-worker.js`)
- Triggered only when the user clicks **`"Look closer (optional)"`** inside `#moments` (disabled when `AS_ON_CLAUDE` is true).
- Shortlists up to 60 top-`q` photos per moment (`24` for `everyday`).
- Loads `ml/clip-text.json` (53 precomputed text embeddings from `ml/prompts.json`) and `ml/aesthetic-head.json` (`512`-d LAION linear predictor).
- Launches `clamp(floor(cores / 4), 1, 3)` module workers (`ml/ml-worker.js`) running `Xenova/clip-vit-base-patch32` (`q8`, WASM SIMD `jsep` build; checks `models/` first, else Hugging Face Hub, ~85 MB cached in browser). Note: WebGPU is intentionally not requested in `look()` (`device: 'wasm'`) because the vendored `jsep` runtime raises `webgpuInit is not a function` (see `vendor/transformers/README.md`).
- Each worker decodes straight to ~224 px short side (`createImageBitmap` resize), runs `CLIPVisionModelWithProjection`, and returns L2-normalized 512-d `emb`.
- `tag(p)` computes:
  - `p.aes = dot(HEAD.w, emb) + HEAD.b` (`~1–10`)
  - `p.ppl`: softmax probability across 6 `"yes"` vs 8 `"no"` people prompts
  - `p.scene` & `p.sceneP`: softmax over max-prompt-similarity across 13 scene classes (`beach`, `snow`, `city`, `food`, `pets`, `wildlife`, `party`, `sport`, `nature`, `home`, `transport`, `night`, `document`).
- `pickML(mo)` drops `document` frames (`scene === 'document' && sceneP > 0.6 && ppl < 0.5`), z-normalizes `aes` and `q`, scores `s = zaes + 0.5*zq + 1.2*(ppl - 0.4)`, greedily picks `K` frames penalizing near-duplicate embeddings (`-6 * max(0, cosine_sim - 0.8)`), updates `why` reasons, and renames the moment if a non-`everyday` theme has `>= 28%` share and `>= 1.3×` the runner-up (`"3-day snow trip"`, `"A party"`, `"Match day"`, etc.).

---

## 6. In-Browser Reel Synthesis, Music & Film Engine (`reel/`)

### 6.1 Sectional Score Structure & Flexible Durations (`reel/folk.js`, `reel/music.js`, `reel/plan.js`)
Every browser reel uses the modular section architecture (`Folk.LEN`, in 4/4 bars):
- Default bar lengths: `open` (`4`), `walk` (`2`), `bazaar` (`3`), `fort` (`3`), `still` (`1.5`), `sand` (`3.5`), `build` (`3`, ends with a silent 1-beat gate on `[b0+bars-1, 3] → [b0+bars]`), `drop` (`3`), `night` (`4`).
- `Folk.layout(sections, lens)` and `Music.run()` support per-section `lens` bar overrides and repeated section kinds (for longer 90 s reels), with `fitBeats()` (`folk.js`) and `fitDeg()` (`music.js`) fitting melodies safely to shortened bar lengths and proportional end fade-outs.
- `ReelPlan.sectionsFor(n)` sets default length by unique photo count (`27 / 22 / 19 / 14` bars).
- **Duration Presets (`ReelPlan.DURATIONS`, `ARC_LADDER`, `planForDuration()`):** Selecting `15s`, `30s`, `45s`, `1m`, or `1:30` matches candidate bar graphs (`7.5`–`45` bars) and adjusts tempo (`70–140 BPM`) so the synthesised score hits the chosen duration. In `Normal` / `Slow` pace, short durations (`15s`, `30s`, `45s`) also set `photoLimit` (`7`, `11`, `16`) so `topPhotoSubset()` picks fewer strong photos rather than rushing; `Fast cuts` keeps the full photo pool.

### 6.2 Audio Synthesis (`reel/synth.js`)
- `SR = 44100` Hz, deterministic seeded RNG (`Mulberry32`, `reseed(7)`), 2nd-order Butterworth `lp` / `hp` / `bp`.
- **`Mix`:** Accumulates stereo `dry` + `wet` reverb send buffers; `gate(t0, t1)` fades out over 12 ms, zeros `[t0, t1]`, and fades back in; `render(2.8)` generates two 2.8 s exponentially-decaying filtered noise IRs (`seeds 11, 23`) and convolves via `OfflineAudioContext` `ConvolverNode`.
- **`master()`:** Normalizes RMS across the `drop` reference window to `-12 dB`, then runs a 2 ms look-ahead peak limiter (`0.89` ceiling, 120 ms release smoothing) clipped to `[-0.99, 0.99]`.
- **Synthesised instruments:**
  - *Folk (`folk.js`):* `phrase()` (cosine meend pitch glides + delayed vibrato), `bowed()` (band-limited harmonics + 3 sarangi/kamaicha body bandpass resonances + bow hiss), `flute()` (algoza harmonics + breath + note-onset chiff), `dronePipe()`, `pluck()` (Karplus-Strong with fractional delay tuning), `tanpura()` (4-string Pa/Sa'/Sa'/Sa cycle with jawari upper-partial bloom), `morchang()` (swept-formant jaw harp), `dholak()` (`dha`, `dhi`, `ge`, `na`, `ti`, `ka`, `lub`), `khartal()`, `nagara()`, `ghungroo()`, `bell()`, `wind()`, `crickets()`.
  - *Band/Electronic (`music.js`):* `piano()` (inharmonic stretched partials via `partial()` oscillator + felt thump, memoized), `pad()` (stereo detuned polyBLEP saws), `sawLead()`, `synthPluck()`, `kick()`, `snare()`, `clap()`, `hat()`, `shaker()`, `riser()`, `sub()`, `impact()`.

### 6.3 Styles, Track Library & Tune Sanitizer (`reel/music.js`)
- **7 Styles (`Music.MOODS`):**
  - `folk` (`100 BPM`, delegated to `Folk.score`)
  - `calm` (`84 BPM`: piano, pads, glockenspiel, brushed kit, sub)
  - `pop` (`116 BPM`: synth plucks, 4-on-floor kick, claps, hats, stabs, saw lead)
  - `edm` (`124 BPM`: supersaw pads sidechain-pumped to kick, sub, riser, impact, octave lead)
  - `lofi` (`80 BPM`: lowpassed tremolo piano keys, vinyl hiss/crackle bed, swung boom-bap kit, sub)
  - `acoustic` (`96 BPM`: strummed Karplus-Strong guitar chords, stomps, claps, shaker, glockenspiel, whistled flute)
  - `cinematic` (`86 BPM`: stereo strings, low pads, piano ostinato, nagara kettle drums, low saw horn)
- **18 Library Tracks (`Music.TRACKS`):** Each defines `id`, `name`, `style`, `bpm`, `about`, and optional `tune` across 7 scales (`major`, `minor`, `dorian`, `mixolydian`, `phrygian`, `harmonic minor`, `bhairav`).
- **Auto Selection (`stylesFor()`, `trackFor()`):** Scores photo averages (`mean < 85` → `['edm','lofi','cinematic']`; `sat < 0.2` → `['calm','cinematic','lofi']`; `sat > 0.4 && mean > 115` → `['pop','acoustic','edm']`; `warm > 0.3` → `['folk','acoustic','calm']`; else `['calm','acoustic','lofi']`). `trackFor(photos, k)` orders matching-style tracks first, then the rest of `TRACKS`, and indexes by `k` so each Remix walks to a fresh track.
- **Tune Normalization (`tuneOf()`):** Takes any custom or AI-provided `{ key, scale, motif, resolve, home }`, clamps scale degrees to `[-4, 10]` and beat durations to `[0.25, 4]` (quarter-beat grid), pads/truncates `motif` to 8 beats (forcing the last note off degrees `0` / `7` so it stays unresolved), pads/truncates `resolve` to 12 beats and `home` to 8 beats (forcing ending on `0` or `7`), derives `fast` (3× doubled-tempo repeats with middle step shifted up +1) and a 4-bar chord progression (`minorish ? [0,5,2,6] : [0,4,5,3]`).

### 6.4 Reel Planning, Templates, Cuts, Video Clips & Camera Moves (`reel/plan.js`)
- **Spec sources (`reelSpec()` in `index.html`):**
  1. `REELSPEC` if `MODE === 'ai'` and photos match.
  2. Saved `ReelPlan.JAISALMER` (when `A === 'jaisalmer' && CUTSTYLE === 'story'`) or `ReelPlan.APOLLO` (when `A === 'apollo'`) only when untouched (`!CUT && !TALE && !DUR_TARGET && REEL_TPL === 'classic' && !CUSTOM_ORDER && !REMOVED.length && !hasVideo()`).
  3. `ReelPlan.auto(photos, { place, title, word, lines, seed: CUT, tale: TALE, customOrder, sections, photoLimit, lens, bpm })`.
- **`ReelPlan.auto()` logic:**
  - `topPhotoSubset()` enforces `photoLimit` when a short duration preset is active (time-stratified quality selection when dated, sequential evenly spaced when `customOrder`, or top quality overall).
  - `assign()` picks photos per section using `SCORE` multiplied by seeded jitter (`0.55..1.45` when `seed > 0`), or walks sequentially through `all` when `customOrder` is `true` so dragged order is preserved end-to-end.
  - Unless `customOrder` is `true`, if `>= 60%` of photos have timestamps `t`, sorts all chosen photos chronologically across the sections.
  - Caption sources (in priority order): **`lines`** (`Tell it my story`), **`dates`** (`Dates only`, disabled when `customOrder` overrides chronology), or the **8 `TALES`** (`'search'`, `'postcard'`, `'countdown'`, `'future'`, `'little'`, `'pov'`, `'trailer'`, `'thanks'`).
- **7 Reel Templates (`ReelPlan.REEL_TEMPLATES`):**
  - `classic` (*Classic story*), `dump` (*Beat-drop dump* with punch-zoom beat cuts & minimal timestamps), `film35` (*Retro 35mm* with rounded matte frame, gate weave & quartz date stamp), `editorial` (*Minimal editorial* 4:5 mat with textured paper & crossfades), `collage` (*Split & strip* 2-up / staggered 3-up beat frames), `polaroid` (*Polaroid board* tilted prints on textured paper with `Caveat` labels), and `countdown` (*Countdown 5→1* big numerals + gold tags counting into the drop).
- **4 Cut Paces (`ReelPlan.CUTS` + `clips`):**
  - `story` (**Normal**), `beat` (**Fast cuts**, disabled when videos are present; loads up to 60 scan photos via `extras()`), `slow` (**Slow**), and `clips` (**Natural clips**, shown whenever video clips are present: plays each trimmed video clip and `2.6 s` photos sequentially across an exact-second `naturalSec` timeline without looping/truncating clips).
- **Camera Moves & Subject Framing (`moves()`, `cropMoves()`):**
  - `zmax(p)` caps max zoom by pixel dimensions (`clamp(ch / 720, 1.05, 2.8)`) to avoid soft upscaling.
  - Landscape photos (`w/h > 1.2`) pan horizontally (`fx ± pan`) so the full 9:16 frame sweeps across the scene instead of shrinking inside blurred bars.
  - Close-ups (`close`, `closer`) lock onto `p.face` when `p.face && p.skin > 0.06`, otherwise `p.focus`.
  - `cropMoves()` uses AI-chosen `{ x, y, zoom }` in `PURE` mode.

### 6.5 Reel Rendering, Video Clips & Recording (`reel/film.js`)
- `Film.prepare(plan, music)`: Loads images and `<video>` elements (`HTMLVideoElement` with fallback thumb & CSS `filterStr()` grading), runs `Film.grade()` once per unique photo/grade pair (or keeps raw image if `grade.none`), pre-renders textured paper for `polaroid`/`editorial`, maps `[bar, beat]` or explicit `[aSec, bSec]` timestamps, and builds `1080×1920` end cards.
- `Film.draw(x, R, t)` & `seekPreview()`: Interpolates camera rect `cam()` / `drawCropped()` with smoothstep easing, composites active template (`classic`, `dump`, `film35`, `editorial`, `collage`, `polaroid`, `countdown`), renders vignette, `music.gate` silent beat, beat flashes, captions, drop title, and final fade-out (`music.fade`). `syncVideos()` & `shotVideos()` seek/play/pre-seek all active and collage `<video>` sources in sync.
- **Audio, Video Clip Audio Mixing & Seek (`unlock()`, `play()`, `seek()`):**
  - `unlock()` runs synchronously inside user click/change handlers: sets `navigator.audioSession.type = 'playback'` (iOS Safari 17+), creates/resumes `AudioContext`, plays a 1-sample buffer, and starts a silent data-URI WAV in `<audio playsinline>`.
  - Photo-only live playback uses `<audio>` (`wavURL(m)`); when video clips use `'duck'` (**Music + Clips (ducked)**) or `'original'` (**Original clip audio**), Web Audio mixes synthesized music (`AudioBufferSourceNode`) with `MediaElementAudioSourceNode` nodes (`MEDIA_SRC` WeakMap), ducking music to `0.26` during clips with audio (`'duck'`) or muting music during clips (`'original'`).
  - Recording (`play(..., { record: true })`) routes `masterOut` into `MediaStreamDestination` + `canvas.captureStream(30)` into `MediaRecorder` (`8 Mbps` video, `192 kbps` audio).
- **Generation Guard & Music Cache (`index.html`):**
  - `RGEN` increments on `resetReel()` and queued `recut()` rebuilds (`WANT_RECUT` + refcounted `making`), discarding stale renders cleanly.
  - `MUSIC[key]` caches rendered audio keyed by track/bpm/sections/`lens`/tune (and `clips|...` for natural clip timelines).

---

## 7. AI Art Direction & BYO Model API (`index.html`, `reel/plan.js`)

### 7.1 Contact Sheet & Prompts
- **`sheet()` (`index.html`):** Renders all `N` current photos into a 6-column grid (`200×134` cells → `1200 px` wide JPEG at `0.85` quality) stamped in yellow with 1-based photo numbers and date labels (`labelOf()`).
- **Story prompt (`PROMPT()` in `index.html`):** Lists all 17 non-end layouts with exact photo counts, rules (`depth` mask restrictions for samples, no invented facts, 5+ layouts, max 2 uses of any layout, `word <= 10 chars`, `caption <= 6 words`), and `clean()` validates JSON (`3..8` slides, pads/slices photo indices, clamps edits, appends `end`).
- **Reel prompts (`ReelPlan.prompt()` / `promptPure()` in `reel/plan.js`):** Gives the model the active `sectionsFor(N)` list, `ROLE` descriptions, music schema (`mood`, `key`, `scale`, `8-beat motif` not ending on `0`/`7`, `12-beat resolve` ending on `7`; plus `bpm` `70..132`, `home`, and `crops` `{photo, x, y, zoom}` in `PURE` mode). `ReelPlan.fromSpec()` validates sections (allowing at most 1 omitted section), sanitizes strings, and extracts `music` and `crops`.

### 7.2 Providers, Streaming & Persistence (`askModel()`, `apiFetch()`, `sse()`)
1. **`claude.ai` (`window.claude.use('sample')`):** Uses viewer's Claude login (`limits().images === true`).
2. **Bring-Your-Own Model API (GitHub Pages / local):**
   - Configured in `#api` (`"Use your own model API"`) or prefilled via query string `?api=<base>&model=<id>` (stored in `localStorage` and immediately stripped from the URL bar with `history.replaceState`).
   - Config (`{ base, model, format }`) lives in `localStorage['as-model-api']`; key lives in `sessionStorage['as-model-key']` by default (or `localStorage` if `"Remember the key"` is checked).
   - **Format detection (`apiFmt()`):** Explicit select (`anthropic` | `openai`), else inferred from `/anthropic/i.test(base)`.
   - **Anthropic Messages (`POST <base>/messages`):** Sends base64 JPEG + prompt with `stream: true`, `max_tokens: 32000`. Automatically tries `anthropic-version: 2026-10-21` then falls back to `2023-06-01` if a 400 mentions version. When hostname matches `api.anthropic.com`, attaches `x-api-key` + `anthropic-dangerous-direct-browser-access: true`; otherwise sends `Authorization: Bearer <key>` (or `credentials: 'include'` if key is blank).
   - **OpenAI Chat Completions (`POST <base>/chat/completions`):** Sends `text` + `image_url` data URI with `stream: true`.
   - **SSE streaming (`sse()`):** Parses `data: {...}` chunks, reporting live progress (`"N so far"` / `"k of n parts"`), abortable via `AbortController` (`■ Stop` button).
   - **`Save and test`:** Hits `GET <base>/models` and populates `<datalist id="api-models">`.

---

## 8. Export & Sharing (`index.html`, `reel/export.js`)

| Action | Trigger | Behavior & Delivery |
|---|---|---|
| **Save pictures** | `#share` | Renders `still()` (`1080×1920` JPEG @ `0.92`; `pan` captures center crop; `beforeafter` draws labelled 50/50 split). On mobile (`navigator.canShare({files})`), opens OS Share Sheet (with `"Tap to share"` retry if user activation expired). On `claude.ai`, sends an uncompressed CRC32 ZIP (`zipOf()`, including `credits.txt` for samples) through `DL.save()`. On desktop, triggers ZIP download. Cached per `story` in `SHARE`. |
| **Save video** | `#video` | Records Story slides in real time (`recordStory()` via `frameOf()` + `captureStream(30)` + `MediaRecorder` at `8 Mbps`, no audio; tries `mp4` `avc1` → `mp4` → `webm vp9` → `webm`). Cached per `story` in `VIDEO`. Delivers via `DL.save()`, mobile Share Sheet (`"Share video"` retry), or `<a download>`. |
| **Save reel** | `#reelsave` | Records the full music-synced reel in real time (`Film.play(..., { record: true })`, `8 Mbps` video + `192 kbps` audio). Disables transport controls while showing `● Recording X / Y s`. Cached per `REEL` in `REEL.file`. Delivers via `DL.save()`, coarse-pointer mobile Share Sheet, or `<a download>`. |
| **Offline Beats Export** | `window.ArchiveReel` | `reel/export.js` reads `window.archiveStory()` and `#slides .slide canvas` to produce `story.json` + `slide_NN.png` (+ `slide_NN_raw.png` for `beforeafter`). Driven headlessly by `node reel/capture.mjs` and rendered by `python reel/story_to_reel.py` using the external `beats` repo (`beats/render.py`, `beats/synth.py`). Note: No button in `index.html` invokes `ArchiveReel.download()` directly right now. |

---

## 9. Sample Archives, Offline Reels & Dev Tools

### 9.1 Built-in Sample Archives (`ARCH` in `index.html`)
- **`jaisalmer` (default):** 24 Wikimedia Commons CC BY / CC BY-SA photos (`img/jaisalmer/p01..p24.jpg` + `credits.json`), `timeline: false`, 2 sky masks (`mask/jaisalmer/p02.png`, `p04.png`), saved story `#saved-jaisalmer` (*"The Golden City"*), saved reel `ReelPlan.JAISALMER` (*"The Unfinished Tune"*).
- **`apollo`:** 20 NASA public-domain Apollo 11 photos (`img/apollo11/p01..p20.jpg` + `credits.json` with dates/years), `occasion: 'On this day'`, `cover: 4`, hand-tuned `focus` coordinates for all 20 photos, saved story `#saved-apollo` (*"Apollo 11: eight days"*), saved reel `ReelPlan.APOLLO` (*"Eight Days in July"*).
- **`kodak`:** 24 Kodak PhotoCD test images (`img/p01..p24.jpg`, 500 px wide), 6 sky masks (`mask/p03,p06,p12,p20,p21,p22.png`), saved story `#saved` (*"Summer, on film"*).

### 9.2 Python & Utility Scripts
- **`reel/jaisalmer_tale.py` + `reel/tale.py`:** Standalone Python/numpy/OpenCV implementation of *"The Last Line"* (also shrunk and committed as [`reel/reel.mp4`](reel/reel.mp4) and embedded in the footer `<details>`). Writes `cuts.md` verifying frame transitions against beat timestamps and `librosa` audio onsets.
- **`reel/voice.py`:** Optional Hindi narration for *"The Last Line"* using `kokoro` TTS (`hm_psi` / `hm_omega`) + DSP ageing + music ducking (`-6 dB`), writing `reel/out/voice/reel_narrated.mp4` with synthetic-voice disclosure on the end card.
- **`reel/capture.mjs` & `reel/story_to_reel.py`:** Headless Chrome/Edge CDP capture (`--archive jaisalmer|kodak`) → Beats EDM-drop reel (`--bpm 110..150`, `--drop-bars`, `--fps`, `--beats DIR`).
- **`tools/fetch_commons_sample.py` / `tools/fetch_nasa_sample.py`:** Rebuilds `img/jaisalmer/` or `img/apollo11/` and their `credits.json` from `tools/jaisalmer_picks.json` / `tools/apollo11_picks.json`.
- **`tools/make_sky_masks.py`:** Rebuilds RGBA sky masks in `mask/` using OpenCV HSV + Sobel gradient smoothness + connected components.
- **`tools/make_test_roll.py`:** Generates a synthetic ~3,000-file camera roll (`testroll/roll/` + `testroll/truth.json`, gitignored) from COCO 2017 val captions with 6 planted events (`Beach trip`, `Birthday party`, `Ski trip`, `Safari day`, `City break`, `Match day`), bursts, blur/dark flaws, screenshots, and WhatsApp/Pixel filenames.
- **`tools/build-clip-text.html`:** Browser helper that feeds `ml/prompts.json` to `ml/ml-worker.js` (`type: 'text'`) to regenerate `ml/clip-text.json`.

---

## 10. Known Quirks, Edge Cases & Verification Hooks

### Current Quirks in the Codebase
1. **Unused `scan` stage / `#scanbox` (`index.html` lines 204, 760):** `stage('scan')` is never called; `scan.js` transitions straight to `made()` (`data-stage="made"`) and populates `#moments` inside `#mine`. (Also line 313 of `scan.js` has an unreachable `window.scrollTo` after `return AS.useImages(...)`, though `made()` scrolls to top.)
2. **Unused `segment()` in `index.html` (lines 431–449):** Kept in source for reference; only hand-checked PNGs in `mask/` are used.
3. **WebGPU disabled in ML worker (`scan.js` line 217, `vendor/transformers/README.md`):** `look()` passes `device: 'wasm'` because the vendored `jsep` ONNX runtime throws `webgpuInit is not a function`.
4. **Unverified mobile/browser targets & historical docs:** `HANDOFF.md` and `SESSION-*.md` predate the 14–15 Dec redesign (which added the 3-stage layout, 7 music styles, 18 tracks, 8 tales, seek bar, wide-photo reel pans, `PURE` mode, and `look()` manual trigger). Always trust the source files and this document over older session notes.

### Exposed Test & Automation Hooks
- **`window.AS`** (`index.html` line 1224): `{ busy, paint, peek, useImages, useMediaItems, sortable, status, stage, pickEdit, stats, play, plan, shot, setAdapt, photoCount, reel, reelSpec, reelPhotos, setWMode, wmode }`
- **`window.AS_ON_CLAUDE`**, **`window.archiveStory()`**, **`window.ArchiveReel`**
- **`window.ASScan`** (`scan.js` line 479): `{ run, meta, look, more, syncFromHost, forget }` + **`window.__scan`** (`{ LIB, MOMENTS, ms, mlDone, mlMs, mlLoad, mlN }`)
- **`window.Synth`, `window.Folk`, `window.Music`, `window.Film`, `window.ReelPlan`**
- **Testing AI flows without a real key:** Open `http://localhost:8000/?api=https://mock.test/anthropic/v1` (or an OpenAI-style URL) and intercept network requests with a Playwright route returning streamed SSE JSON.
