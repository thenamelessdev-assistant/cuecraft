# Cuecraft

A local-first lyric timing studio for Spicy Lyrics. Cuecraft is an independent, open-source project, not a fork of the Spicy Lyrics TTML Tool.

![Cuecraft editor showing the lyric list, live preview, timing inspector and timeline](docs/cuecraft.png)

## Quick start

1. **Load audio** from your device. Drag the playhead, skip two seconds, or lower the playback speed to find the first cue.
2. **Paste lyrics**, one lyric line per row, or **Open TTML**. Choose **Line** or **Word** in the inspector; you can mix the two in one project.
3. Press **M** at each onset. Cuecraft closes the preceding cue at the next onset and advances the selection. Press **E** before a gap and to end the final cue.
4. Refine timings in the inspector: type seconds or a clock time, nudge by 50 ms, or use **Now** to take the playhead time. The live preview shows what the listener will see. **Export TTML** validates the cues before downloading.

Use **Duplicate line below** in the inspector to insert a copy of the selected line without timings. The text, word segmentation, timing mode, and voice are kept; you can edit the new line or undo the insertion.

| Key | Action |
| --- | --- |
| Space | Play / pause (when not interacting with a control) |
| M / E | Mark start / mark end |
| Left / Right | Skip two seconds (outside controls) |
| Up / Down | Select previous / next when a lyric row is focused |
| Ctrl or Command + Z | Undo; hold Shift to redo |

The timeline shows line clips and the individual timing marks for the selected word-synced line. The waveform is decoded locally when the browser supports it. If decoding is unavailable or the track exceeds 15 minutes, 256 MiB for WAV files, or 40 MiB for other formats, playback and timing still work without a waveform. Large WAVs can use substantial memory while decoding. Audio and lyrics are never uploaded. The current project autosaves in browser storage; audio and undo history do not survive a reload. Export a copy before clearing site data.

## Background vocals

Select a line and tick **Background vocal** to put it under the closest lead line above. Both lines must use **Word** timing: Spicy Lyrics can drop background vocals from line-synced files. Type the text without parentheses; export adds them in the format the official editor uses. Capture with **M** runs through lead lines and skips background lines. To time a background line, select it, mark its words, and press **E** to end it.

**New project** clears the autosaved title, lyrics, timings and credits after a confirmation. Loaded audio stays, and Undo brings the project back until you reload.

## Audio stems

Open **Audio stems** below the timeline and choose **Download model** (12.9 MB). Once downloaded, choose **Separate audio** for a loaded local file. Select **Original**, **Vocals**, or **Instrumental** below the timeline to change playback without moving the playhead or modifying any cue. Reopen **Audio stems** to download either stem as a WAV file.

Cuecraft uses the MIT-licensed [SCNet model](https://huggingface.co/audiojs/scnet) with ONNX Runtime Web in a disposable worker. Only the model is downloaded from Hugging Face; the runtime is served with the app. Your audio stays in the browser and is never sent to either host. The model is cached when storage is available and can be removed from the dialog. Generated stems stay in memory until a different audio file is opened or the page is closed; download any stems you want to keep. Separation is limited to mono or stereo tracks up to eight minutes and 100 MB. It can take several minutes, especially on slower devices.

## TTML compatibility

Use **Lint** next to Songwriters to check the current project before export. Errors identify problems that prevent Cuecraft from exporting; warnings flag likely mistakes, and hints highlight things to review by ear or against the credits. Click a finding to jump to its line or word. These are Cuecraft's own checks, not the private Discord bot's rules; a clean report does not guarantee acceptance. The linter checks the editable project only, not arbitrary TTML structures (Cuecraft cannot import translations, romanization or untimed background vocals).

To read someone else's line-by-line review, open the same TTML version they reviewed and choose **Lyrics → Paste review JSON**. Marked rows have an amber dot; select one to read its comments in the Inspector. Comments autosave with your local draft and are not included in TTML exports. Importing another review replaces the previous comments; `{"version":1,"comments":[]}` clears them. To write a review, use entries such as `{"line":4,"kind":"Fix","comment":"Remove the final period."}` in the comments array. **line** counts TTML paragraphs from 1, not editor rows. Use optional **background** with value 1 for the first backing vocal within that paragraph. Allowed kinds are Fix, Listen, Confirm and Optional.

Cuecraft uses the Spicy Lyrics / Apple-style profile:

- Line-only projects declare `itunes:timing="Line"` and use timed text paragraphs.
- Word and mixed projects declare `itunes:timing="Word"`. Words are individual timed spans, and each line-timed cue is exported as a single span covering the whole line, so a word-profile consumer won’t skip it.
- Vocal agents use `ttm:agent` (`v1` and `v2`), and lines carry `itunes:key` identifiers. Spaces between spans are retained; touching imported spans can represent parts of the same word.
- Use **Songwriters** next to the project title to enter one credit per line. Credits autosave and round-trip via the Spicy Lyrics-compatible iTunes metadata block in exported TTML.
- Cuecraft supports plain text and flat timed spans, not full general-purpose TTML. It supports timed background vocals, but does not author translations or romanization. The importer refuses files containing those extensions rather than silently discarding them.

The format was checked against the upstream [Spicy Lyrics exporter](https://github.com/spicylyrics/ttml-tool/blob/1c9bc2eb5951eeb087ddf12acc6cc76033424c5a/src/modules/project/logic/ttml-writer.ts) and [mobile consumer](https://github.com/spicylyrics/mobile/blob/f005aaa33a51d1fedfab8af15fce9f929dc41407/core/src/main/kotlin/com/tx24/spicyplayer/lyrics/spicy/parser/TtmlLyricsParser.kt). Cuecraft does not copy or bundle either implementation. Browser tests cover the supported export structures and round trips, not playback inside the Spicy Lyrics app.

## Develop

Cuecraft uses **Svelte 5** (no SvelteKit), **Vite**, and **Tailwind CSS 4**. It is still a browser-only static app: no backend, accounts, or upload service. Use Node 22.12+ (or Node 20.19+).

```sh
npm ci
npm run dev           # Vite dev server with hot reload
npm run build         # static site in dist/
npm run preview       # preview the production build
npm test              # TTML and timing unit tests
npx playwright install chromium
npm run test:browser  # builds and tests under /cuecraft/
```

### Code layout

- `src/App.svelte`: editing state, history, project actions, and keyboard shortcuts.
- `src/components/`: script, preview, inspector, timeline, and dialogs.
- `src/timing.js` and `src/transport.js`: TTML/timing logic and local media playback.
- `src/styles.css`: Tailwind tokens, shared control styles, and timeline/monitor styling.

### Deployment

On a push to `main`, GitHub Actions tests the production build, commits only the generated site to `gh-pages`, and deploys the exact published commit to GitHub Pages. The deploy job uses native Pages Actions because pushes made with `GITHUB_TOKEN` do not start a second branch-based Pages build. For a fork, set **Settings → Pages → Source** to **GitHub Actions**; no personal token or repository secret is required. Do not edit `gh-pages` directly.

MIT licensed.
