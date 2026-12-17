# Archive Stories — Antigravity Workspace Guide & Context Router

## 1. Documentation Map (Read This First)
- **`FEATURES.md` is the current source of truth** for all implemented features, UI states, algorithms, schemas, and quirks.
- **`README.md` is historical**: it is the original phased implementation plan. Do not assume sections labeled as future phases there are unimplemented, or vice versa.
- **`HANDOFF.md`, `SESSION-2026-12-10.md`, `SESSION-2026-12-11.md` are older snapshots** and predate the 14–15 Dec redesign (3-stage UI, 7 music styles / 18 tracks, 8 tales, seek bar, wide-photo reel pans, `PURE` mode, manual `"Look closer"` CLIP trigger).
- **`CLAUDE.md`** holds original project rules and verification tips; observe its public-repo privacy/safety rules alongside this file.

## 2. Context Routing for New Requests
Before editing, read the matching section of `FEATURES.md` and **only** the relevant source files/ranges below instead of reading the entire codebase blindly:

| If the request involves… | Read `FEATURES.md` | Inspect these files / symbols |
|---|---|---|
| **UI layout, stages, mode tabs, tray curation, upload flow, CSS, peek grid** | §3, §10 | `index.html` L1–325 (CSS/DOM), `setWMode`, `stage`, `tab`, `sortable`, `renderTray`, `made`, `useMediaItems`, `useImages`, `inspectVideo`, `direct`, `pickFiles` |
| **Story slide layouts, safe zones, sky masks, framing/crops** | §4.1–4.2, §4.4 | `index.html` L462–663 (`K`, `centreOf`, `aim`, `shot`, `wide`, `fitPhoto`, `L` including `L.gallery`, `LIMIT`, `palette5`, `detailSpot`, `hueOf`), `mask/` |
| **Colour presets, adaptive grading, auto edit picker** | §4.3 | `index.html` L404–461 (`PRESET`, `ADAPT`, `grade`, `stats`, `pickEdit`, `groupEdit`), `reel/plan.js` L19–31 (`GRADES`), `reel/film.js` L17–40 |
| **Story player controls, templates, custom order, notes, Remix** | §4.1, §4.5 | `index.html` L664–754 (`build`, `go`, `orig`, `note`, `tick`), L775–866 (`occasionPlan`, `STORY_TPLS`, `autoPlan`), `storyPlan`, `recut`, `#stpls`, `#remix`, `#saved-*` |
| **Folder scan, EXIF/GPS/filename dates, bursts, curation in `#mdet`, moments** | §5.1–5.5 | `scan.js` L1–152 (`scanFiles`, `classify`, `findHome`, `moments`, `pick`), L244–482 (`render`, `insertInOrder`, `removePick`, `restoreSkipped`, `open`, `more`, `story`, `run`, `syncFromHost`, `meta`), `scan-worker.js` |
| **On-device CLIP, aesthetic scoring, scene tags, WebGPU** | §5.6 | `scan.js` L154–237 (`tag`, `pickML`, `look`), `ml/ml-worker.js`, `ml/prompts.json`, `ml/clip-text.json`, `ml/aesthetic-head.json`, `vendor/transformers/README.md`, `tools/build-clip-text.html` |
| **Browser reel music synthesis, moods, tracks, flexible lens, custom tunes** | §6.1–6.3 | `reel/synth.js`, `reel/folk.js`, `reel/music.js` (`MOODS`, `SCALES`, `TRACKS`, `tuneOf`, `trackFor`, `fitDeg`, `score`) |
| **Browser reel video/clips, durations, templates, camera moves, cuts, audio** | §6.1, §6.4–6.5 | `reel/plan.js` (`DURATIONS`, `planForDuration`, `REEL_TEMPLATES`, `sectionsFor`, `ROLE`, `TALES`, `CUTS`, `auto`, `moves`, `cropMoves`, `build`), `reel/film.js` (`prepare`, `draw`, `play`, `seek`, `seekPreview`, `syncVideos`, `unlock`), `index.html` L1377–1515 (`faceOf`, `extras`, `makeReel`, `playReel`, `#reelseek`, `#music`) |
| **✨ AI direction, prompts, streaming SSE, BYO API, `claude.ai` `PURE` mode** | §3.3, §7 | `index.html` L344–364 (`ON_CLAUDE`, `PURE`, `cap`), L1282–1369 (`sheet`, `PROMPT`, `clean`, `askModel`, `apiFetch`, `sse`, `showAI`, `#api-*`, `#ask`), `#reelai`, `reel/plan.js` L280–363 (`prompt`, `promptPure`, `fromSpec`) |
| **Exporting slides/ZIP, Save video, Save reel, Beats capture** | §8 | `index.html` L686–754 (`still`, `zipOf`, `#share`, `frameOf`, `recordStory`, `#video`), `#reelsave`, `reel/export.js`, `reel/capture.mjs` |
| **Sample archives, credits, Python reels, TTS, test roll** | §9 | `img/*/credits.json`, `tools/*`, `reel/story_to_reel.py`, `reel/jaisalmer_tale.py`, `reel/tale.py`, `reel/voice.py`, `reel/browser.html` |
| **Built-in browser AI (`LanguageModel` / Gemini Nano) plans** | — | `plans/browser-ai.md` |

## 3. Hard Project Rules & Invariants
1. **Real photos only:** Never add image-generation or inpainting models/APIs.
2. **Zero backend, zero build step:** No React, bundlers, or runtime CDNs. Keep `index.html` + static assets runnable directly from `python -m http.server 8000` and GitHub Pages (`main`, `/`).
3. **Privacy & secrets:**
   - Photos must remain on-device during scanning, grading, and reel rendering. Only `sheet()` (`~1200 px` JPEG contact sheet) may be sent, and only when the user clicks a ✨ button.
   - Never commit `personal/`, `testroll/`, `models/`, API keys, model endpoints, or any work/client-specific names or URLs (public repo).
   - Keep BYO API keys in `sessionStorage` by default (`localStorage` only when `"Remember"` is checked).
4. **Zero-AI baseline & non-invention:**
   - Keep sample archives, `autoPlan()`, `occasionPlan()`, `ReelPlan.auto()`, and `scan.js` quick picks working with zero AI.
   - Story slides must only state facts backed by photos, dates, or `credits.json`. Reels may tell a lightly fictionalized arc (with end-card disclosure), except `APOLLO`, which stays strictly factual.
5. **Preserve `PURE` (`claude.ai`) behavior:** When `PURE` is true, photos must remain pixel-unedited (`orig` grade, no vignette/flashes/captions/Story tab).
6. **Story safe zone & resolution:** Lay out slides in `720×1280` (`SW×SH`), render at `1080×1920` (`K=1.5`), and keep key titles/text within `SAFE_T = 170` to `SAFE_B = 1110`.
7. **User photos stay maskless:** Do not enable heuristic `segment()` on user photos for behind-subject text unless replaced by a vetted segmentation model; keep titles overlaid on top.
8. **Preserve `README.md`:** Unless asked otherwise, keep `README.md` intact and update `FEATURES.md` (and this guide if routing changes) when features change.

## 4. Known Gotchas Before Editing
- **`scan` stage unused:** `index.html` defines `#scanbox` and `data-stage="scan"`, but `scan.js` jumps straight into `stage('made')` and renders `#moments` inside `#mine`.
- **WebGPU disabled:** `scan.js` (`look()`) forces `device: 'wasm'` because the vendored `jsep` ONNX runtime fails `webgpuInit`.
- **Audio unlock on mobile:** `Film.unlock()` must execute synchronously inside user click/change events so `<audio>` playback works past iOS silent switches.
- **`RGEN` & `MUSIC` cache:** Changing reel settings or photo sets must respect `RGEN` (to drop stale renders) and `MUSIC[key]` cache keys.

## 5. Verification & Test Hooks
- **Serve locally:** `python -m http.server 8000` (check headless Playwright at desktop + mobile viewports with zero console/page errors).
- **JS hooks:**
  - `window.AS`: `busy`, `paint`, `peek`, `useImages`, `useMediaItems`, `sortable`, `status`, `stage`, `pickEdit`, `stats`, `play`, `plan`, `shot`, `setAdapt`, `photoCount`, `reel`, `reelSpec`, `reelPhotos`, `setWMode`, `wmode`
  - `window.ASScan`: `run`, `meta`, `look`, `more`, `syncFromHost`, `forget`; `window.__scan` (`LIB`, `MOMENTS`, `ms`, `mlDone`, etc.)
  - `window.archiveStory()`, `window.ArchiveReel`, `window.AS_ON_CLAUDE`
- **Mocking ✨ AI without keys:** Open `?api=https://mock.test/anthropic/v1` and intercept with a Playwright route returning streamed Anthropic SSE events (`content_block_delta` / `text_delta`).
- **Visual inspection:** Render `.slide canvas` elements and `Film.draw(ctx, AS.reel().R, t)` keyframes into contact sheets when modifying visuals or layouts.
