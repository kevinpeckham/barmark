# Changelog

All notable changes to `@barmark/score` are recorded here. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the
package uses [semantic versioning](https://semver.org/).

## [Unreleased]

## [0.12.5] - 2026-12-18

### Fixed

- **`<barmark-score>` defined before the page's markup takes over a
  server-drawn chart.** When the element was already defined as the
  browser reached a chart from `renderScoreHtml` (its module loaded early,
  or a page still streaming), it drew an empty grid of its own at the
  start tag, the browser could not attach the server's shadow root ("A
  second declarative shadow root cannot be created on a host" in the
  console, the `<template>` left as a child) and the element drew the
  chart again. It now waits while the page is still being parsed and it
  has no chart yet, and takes the server's markup over as it does when
  defined afterwards: nothing redrawn, nothing in the console, and
  `view="score"` honoured. An element with no chart at all draws its
  empty grid once the page is parsed.
- **With `chord-notes`, a focused bar keeps the focus when the grid is
  drawn again** (a new chart, theme or other option): focus went to the
  page's `<body>`. It now stays on the bar at the same place among the
  bars with chord symbols (the last of them if there are fewer now), with
  its focus ring and its chord notes shown, and that bar stays the grid's
  one tab stop. A redraw never takes focus from anywhere else, and
  never scrolls the page.
- **The Grid / Score switch is no longer printed.** It printed above the
  chart; in print it is now not drawn and takes no room, in both views,
  and what prints is the view shown. `renderScoreHtml`'s markup carries
  the same rule.

## [0.12.4] - 2026-12-18

### Changed

- **With `chord-notes`, the grid's bars are one tab stop, moved through
  with the arrow keys**, as in `@barmark/render`'s `<barmark-chart>`: Tab
  reaches the grid's bars with chord symbols once and the next Tab leaves;
  Right, Left, Down, Up, Home and End move among them; each is named by
  its own spoken sentence. The element makes its bars one stop again after
  each drawing of the grid. The keys, the single stop and the name come
  from `@barmark/render`'s element code: with an older `@barmark/render`
  the grid behaves as before, each bar with a chord symbol a tab stop.

## [0.12.3] - 2026-12-16

### Fixed

- `<barmark-score>` with a `src` that could not be loaded drew an empty
  box where the grid would be: the message ("Could not load …") was only
  a tooltip and screen-reader text. The message is now the box's visible
  text, as `<barmark-chart>` shows it since `@barmark/render` 0.28.0, and
  is still said once.
- `scoreCost` read a bar's slots, words and lyric syllables again for
  every time the bar is played: one bar of 30,000 chords then 10,000 `%`
  (100 KB) took 7 to 18 s after its 0.4 s parse, the same bar under a
  lyric row of 20,000 syllables repeated 5,000 times about 10 s, and a bar
  of 20,000 words repeated 5,000 times 3 to 4.4 s. Each array is now read once
  however often it plays, and each of those takes under 50 ms beyond the
  parse. Every chart costs the same as before, to the unit, and the same
  charts are refused. `engraveChart` and `<barmark-score>` stop counting
  at their budget and were not slow.

## [0.12.2] - 2026-12-15

### Fixed

- The size check before a score is engraved (`scoreCost`, run first by
  `engraveChart` and `<barmark-score>`) read a long heading, a bar's long
  words or a long sung syllable again for every bar that plays it: a
  100 KB heading or words replayed to 10,000 bars took about 20 s before
  the chart was refused, and a 1 MB one over two minutes. Each long text
  is now read once, and `engraveChart` stops counting at the first bar
  past `maxCost`: the same charts refuse in under 0.2 s, parsing
  included. The cost of every chart, and which charts are refused, are
  unchanged.

## [0.12.1] - 2026-12-09

### Changed

- README: the attributes table's last column is headed "What it
  does", where it was empty (barmark.dev's package page drew an empty
  table header, an accessibility finding, A18).

## [0.12.0] - 2026-12-02

### Added

- The grid follows `chord-notes` (`@barmark/render`'s chord notes: a chord
  symbol's notes on hover, a bar's on focus or tap), and Escape hides them
  as in `<barmark-chart>`. The score view ignores it.

### Changed

- Requires `@barmark/render` 0.24.0: the element takes its chord-notes
  handling from it.

## [0.11.1] - 2026-12-02

### Changed

- The package's npm homepage is its page on barmark.dev,
  <https://www.barmark.dev/packages/score>, which shows this README at the
  version the site installs.
- README: says Barmark for the project and links it to
  <https://www.barmark.dev>; Install has its own heading, after what the
  two components are.

## [0.11.0] - 2026-12-01

### Changed

- **The score's bar numbers are the grid's**, counted down the page
  (barmark's grammar A.7): a replayed section goes on from the count, and
  so does every bar after it, where the score printed the replayed
  section's first numbers again and numbered the bars after it as
  written. This comes from `@barmark/musicxml`, which now puts each bar's
  number on the page in a measure's `text`; the score gives Verovio that
  number, as before. The score still writes out what plays, so it differs
  from the grid in three places: passes written out for a repeat print
  their numbers again; a bar no pass plays is numbered in the score and
  has no number in the grid; and a replay cut by `->` or ended early by a
  Fine or To Coda leaves a gap in the score's numbers where the grid
  still draws the bar.
- **Requires `@barmark/musicxml` 0.10.0, `@barmark/render` 0.23.0 and
  `barmark` 0.27.0**, the releases that number bars down the page: the
  first writes the numbers the score prints, and the score's own tests
  compare it with the grid's.

## [0.10.3] - 2026-11-30

### Changed

- **Works with any `@barmark/render` 0.x from 0.22.0 and any
  `@barmark/musicxml` 0.x from 0.9.0.** Both dependencies were caret
  ranges, which in 0.x stop at the next minor, so every `render` or
  `musicxml` minor needed a release of this package before they could be
  installed together as one copy each. They are now `>=0.22.0 <1.0.0`
  and `>=0.9.0 <1.0.0`. `@barmark/engraver` and `verovio` stay pinned
  exactly. Nothing else changes.

## [0.10.2] - 2026-11-30

### Changed

- **Works with any `barmark` 0.x from 0.26.0.** The dependency was a
  caret range, which in 0.x stops at the next minor, so every `barmark`
  minor needed a release of this package before the two could be
  installed together as one copy. It is now `>=0.26.0 <1.0.0`. Nothing
  else changes.

## [0.10.1] - 2026-11-29

### Changed

- **Requires `barmark` 0.26.0**, whose minor release a caret range
  would not reach.

## [0.10.0] - 2026-11-28

### Added

- **The grid follows `bar-numbers="played"`** (`barNumbers: "played"` in
  `renderScoreHtml`), `@barmark/render`'s numbers in play order; the score
  view always prints written bar numbers.

### Changed

- **Requires `@barmark/render` 0.22.0**, for the played numbers and for
  its fix to a bar a pass leaves early, which the grid here draws too.

### Fixed

- **The score's measure numbers are the grid's bar numbers.** Bars the
  score writes out again (a replayed section, or a repeat inside a
  repeated section) were numbered on from the bars before them: after a
  replay, the grid's bar 27 could be the score's measure 39. The score now
  prints barmark's written bar numbers, each written bar counted once, as
  the grid and `PlayedBar.written` do. Only the printed numbers change;
  charts whose bars the score writes once each (plain repeats, endings,
  jumps, `x N` lines, pickups) were already numbered alike in both views.
  A system that begins on a written-out bar 1 has no number, since Verovio
  never prints 1 there. `result.xml` is still the export unchanged, where
  `number` counts the measures and `text` is the written bar number.

## [0.9.0] - 2026-11-26

### Changed

- **The worker's own copy of Verovio is now `@barmark/engraver`**, the
  modified, smaller build (about 3 MB, not 7), now a dependency of this
  package. If it cannot be loaded or takes longer than 20 seconds, stock
  Verovio loads instead, once, with one console warning: `<barmark-score>:
  the lighter Verovio was not used (<reason>); loading stock Verovio
  instead`. Stock `verovio` stays a dependency.
- **The lighter build is `@barmark/engraver` 0.1.2.** `ENGRAVER_CDN_URL`
  and `ENGRAVER_CDN_INTEGRITY` name it (its module's banner changed, so its
  digest did; the `.wasm` and its digest did not).
- **Bundlers:** set `worker: { format: "es" }` in every Vite, Vite 8
  included. Measured with Vite 8.3.5, the default `iife` worker is
  about 8.6 MB (2.5 MB gzipped) with both Verovios inside, and the `.wasm`
  (about 3.0 MB, 1.0 MB gzipped) is fetched too, more than stock alone before
  (about 7.4 MB). With `format: "es"` the worker is about 213 kB, the lighter
  glue 29 kB, and stock a separate chunk of about 8.3 MB fetched only on a
  fallback. A plain esbuild bundle (the worker bundled as a second entry
  named `worker`, see the README) inlines both Verovios (without `--splitting`) and emits no
  `.wasm`, so stock loads after the lighter build's `.wasm` is not found,
  with the warning; copying
  `node_modules/@barmark/engraver/dist/verovio-module.wasm` beside the
  worker bundle makes the lighter build run, but not download less. webpack 5
  follows `new URL(..., import.meta.url)` by its documentation (not measured
  here). The README has a Bundlers section.

## [0.8.0] - 2026-11-20

### Added

- **`switch="off"`** leaves the element's Grid / Score switch out, for a
  page that draws its own controls and sets `view` from them
  (`renderScoreHtml(text, { switch: false })` writes it on the server).

## [0.7.0] - 2026-11-19

### Added

- **`melody="off"`** is observed and reaches the grid, as in
  `@barmark/render`: the grid leaves a singer's melody line out and keeps
  its words. The score view still engraves the melody.

### Changed

- **Requires `@barmark/render` 0.21.0**, whose minor release a caret range
  would not reach.

## [0.6.3] - 2026-11-19

### Changed

- **Requires `barmark` 0.25.0**, whose minor release a caret range
  would not reach.

## [0.6.2] - 2026-11-18

### Fixed

- **A lyric row's rhythm slashes sit on their line.** A chart with words
  and no melody engraves the words on a one-line staff of slashes. Each
  slash was drawn two steps above the line, with ledger lines through it,
  which read as an unknown symbol. Verovio draws a one-line staff's line
  where a treble staff has E4, and `@barmark/musicxml` writes the slash at
  B4: the score now moves it for Verovio. The exported MusicXML is
  unchanged.

## [0.6.1] - 2026-11-14

### Changed

- **Requires `barmark` 0.24.0 (with `@barmark/render` 0.20.1 and `@barmark/musicxml` 0.9.2)**, whose minor release a caret range
  would not reach.
- **A chart with a flat sixth, an `add` before any tone or `Δ9` engraves**
  (`F#m(b6)`, `Cadd13`, `CΔ9`), as `barmark` now reads them.

## [0.6.0] - 2026-11-13

### Added

- **`chord-diagrams` and `diagram-hand`**: the element observes them and
  its grid view shows `@barmark/render`'s strip of guitar chord diagrams;
  `renderScoreHtml(text, { chordDiagrams: "guitar" })` writes it too. The
  score view (Verovio) ignores them. Requires `@barmark/render` 0.20.0.

### Changed

- **Unbundled pages: add `@barmark/fretboard` to the import map.**
  `@barmark/render`, which the element loads, imports it whether or not
  diagrams are on.

## [0.5.0] - 2026-11-10

### Added

- **`verovio-wasm-integrity`**: the SRI digest of the `.wasm` beside a
  `verovio-url` that loads its WebAssembly as a separate file, as
  `@barmark/engraver` does. The worker gives Emscripten an
  `instantiateWasm` hook that downloads the `.wasm` from beside the
  `verovio-url` (never from the module's `blob:` URL), with progress,
  checks its digest and only then compiles it. A missing or mismatched
  `.wasm` fails at once, raced against Verovio's factory, rather than
  hanging to the 60-second load deadline, and with `verovio-integrity`
  set falls back to the package's own copy with a warning. With
  `verovio-integrity` set, a separate `.wasm` needs this digest too
  ("verovio-wasm-integrity is needed for a Verovio that loads a separate
  .wasm"); a wasm digest without a module digest is supported. A
  malformed one is refused, and changing it clears a failure. Stock
  Verovio ignores it. Two elements share one engine: the first source
  loaded wins, and a second element's different digests are ignored.
- **`ENGRAVER_CDN_URL`, `ENGRAVER_CDN_INTEGRITY`,
  `ENGRAVER_WASM_INTEGRITY`**: `@barmark/engraver` 0.1.1, the smaller
  Verovio 6.4.1 build made by barmark, on jsDelivr, with its module's and
  its `.wasm`'s sha384, for `verovio-url`, `verovio-integrity` and
  `verovio-wasm-integrity`. Opt-in: they are literals, so a site that
  never uses the build never installs it. The build leaves out what this
  package never asks Verovio for (fonts other than Leipzig, footers,
  tablature tunings, `.mxl`); the README says how to load it, with the
  Content-Security-Policy it needs.

### Changed

- **A Verovio from `verovio-url` must match the toolkit's version**
  (`VEROVIO_VERSION`, 6.4.1): any other now fails to load, or, with
  `verovio-integrity` set, falls back to the package's own copy with a
  warning, where it was loaded anyway.
- **A download's progress is measured against the file its digest
  names**: Verovio's module, or `@barmark/engraver`'s module or `.wasm`.
  A compressed `verovio-url` download with no digest, or a digest of no
  build this package knows, shows the bar without a percentage instead of
  being measured against Verovio's 7.4 MB. With
  `verovio-wasm-integrity`, the `.wasm` is the download measured, so the
  bar runs to 100% once.

### Technical

- **The browser suite loads `@barmark/engraver`** from
  `packages/engraver/dist` (compiled on the VM, or CI's `engraver-dist`
  artifact): the build used with both digests and its `.wasm` measured,
  a `.wasm` with a flipped byte, a missing `.wasm` (falling back in
  seconds), a module digest without a wasm digest, and stock Verovio
  with a wasm digest.

## [0.4.0] - 2026-11-10

### Added

- **The grid takes `columns`** (`@barmark/render`'s `columns: "shared" |
  "row"`): `<barmark-score>` observes the `columns` attribute and redraws
  its grid, and `renderScoreHtml` passes the option through. With
  `columns="row"` each row of the grid sizes its own bars; the score view
  is unchanged.
- **A `scoreerror` event says why the score couldn't be drawn.** Whenever
  `<barmark-score>` shows "The score couldn't be drawn", it fires
  `scoreerror` (`bubbles`, `composed`) with `detail: { reason }`, the
  reason its console warning gives: Verovio failing to load or engrave, a
  refused `verovio-url` or `verovio-integrity`, a `src` that could not be
  loaded, or an engraving that is not clean SVG. Once per failure; a
  retry the chart or a new URL enables fires again if it fails.

### Changed

- **Requires `barmark` 0.23.0, `@barmark/render` 0.19.0** (the tempo
  beat, the `rehearsal-letters` rule) **and `@barmark/musicxml` 0.9.0**
  (an ending across lines), whose minor releases a caret range would not
  reach.
- **The grid follows `@barmark/render`'s new `rehearsal-letters` rule**:
  no letters beside a chart's own rehearsal marks (`@A`), so the grid's
  headings no longer show two marks, matching the score, which draws only
  the chart's own.

### Fixed

- **The grid's tempo shows the beat it counts**, from `@barmark/render`:
  "♩. = 40" in 6/8, 9/8 and 12/8, where it showed "♩ = 40".

### Technical

- **The README says when Vite needs `worker: { format: "es" }`**: on Vite 8
  too, with `verovio-url`, or the worker inlines Verovio's fallback copy
  and a reader downloads Verovio twice.

## [0.3.0] - 2026-11-10

### Added

- **Loading progress.** While its first score waits, `<barmark-score>`
  shows a themed status region (`role="status"`) and progress bar in
  three phases: "Loading the score engine…" (with a percentage while the
  download can be measured, and "X of Y MB" only when Y is the size
  actually transferred), "Preparing…" while Verovio's WebAssembly
  compiles and "Engraving…". Each phase is announced once; the bar
  carries the percentage and stands still under `prefers-reduced-motion`.
  A `verovio-url` is now downloaded by the worker with progress and
  imported from a `blob:` URL. A compressed response is measured against
  Verovio's decoded size (`VEROVIO_MODULE_BYTES`), never against its
  compressed `Content-Length`, so the bar never runs past 100%. The
  worker's new `Progress` message carries it (`LoadStatus`), and
  `Engine.engrave` takes an `EngraveCall` with `onStatus`
  (`EngineStatus`).
- **`verovio-integrity`.** With an SRI digest (`sha256-`, `sha384-` or
  `sha512-`), the worker checks the `verovio-url` copy with
  `crypto.subtle` before importing it, and on a mismatch or any failure
  to load it warns, naming the reason, and loads the package's own copy
  instead, once. `VEROVIO_CDN_URL` and `VEROVIO_CDN_INTEGRITY` are
  Verovio 6.4.1 on jsDelivr and its sha384, with `VEROVIO_VERSION` and
  the `VerovioSource` type.
- **`preload`.** `"intent"` starts loading Verovio on the first pointer,
  focus or touch on the Score switch; `"idle"` once the page is idle
  (`requestIdleCallback`, or half a second later), or on intent when the
  reader saves data or is on 2G. `"none"`, the default, keeps today's
  behaviour. A preload loads the engine only, shares the page's one load
  and does nothing the second time (`Engine.preload`).

### Changed

- **Verovio is pinned exactly at 6.4.1** (was `^6.4.1`): the decoded size
  and the CDN digest are those of that build.
- **A `verovio-url` is fetched, then imported from a `blob:` URL**, with
  or without `verovio-integrity`, where the worker used to `import()` it
  directly. A worker served with its own Content-Security-Policy needs
  the module's origin in `connect-src` and `blob:` in `script-src`.

## [0.2.0] - 2026-11-09

### Added

- **Limits on what a score may cost, exported.** `EngraveOptions.maxCost`
  and `maxXmlLength`, `scoreCost`, `MAX_SCORE_COST` and `MAX_XML_LENGTH`
  (`engraveChart`), and `createEngine`'s options `grace`, `loadDeadline`
  and `deadline` with their defaults `SUPERSEDED_GRACE_MS`,
  `LOAD_DEADLINE_MS` and `JOB_DEADLINE_MS`, and the `EngineOptions`,
  `Ready` and `WorkerMessage` types. What they bound is under Fixed.

### Changed

- **Requires `barmark` 0.22.0, `@barmark/render` 0.18.0 and
  `@barmark/musicxml` 0.8.0**, whose minor releases a caret range would
  not reach. Grid and Score now number a pickup alike: bar 0, with the
  first full bar 1.

### Fixed

- **A score too large to draw is refused, not attempted.** A short chart
  with repeats can play thousands of bars, and writing a crowded one out
  took gigabytes of MusicXML (and a phone's tab). The export now stops
  writing at `MAX_XML_LENGTH` (50,000,000 characters, `@barmark/musicxml`'s
  new `maxLength`), and before it, as a cheap early refusal, `engraveChart`
  estimates the score's size (`scoreCost`: every played bar's measure in
  every declared part, tacet ones too, each slot, pitch, chord degree,
  syllable and words with the length of its escaped text, and each bar's
  heading, in one pass) and refuses more than `MAX_SCORE_COST`
  (50,000,000) unexported. Either way the reason is "The score is too
  large to draw", so the element shows its note. `EngraveOptions.maxCost`
  and `maxXmlLength` set them. Needs the `@barmark/musicxml` release that
  adds `maxLength`.

- **A slow score no longer holds up every later one.** The worker takes
  one job at a time; a request its element has since replaced is never
  sent, and one already engraving is cut off (the worker is terminated and
  a fresh one takes the requests still waiting) once it has engraved for
  `SUPERSEDED_GRACE_MS` (3 s), so a normal job still finishes and keeps
  the loaded Verovio. A job still loading Verovio is never cut for this.
  Loading Verovio has `LOAD_DEADLINE_MS` (60 s, for a 7 MB download on a
  slow line) and engraving `JOB_DEADLINE_MS` (20 s, from the worker's new
  `Ready` message); past either the job is cut off and its request rejects
  with "The score engine failed", so the element shows its note. A worker
  that crashes fails only the job it was on; the requests still waiting
  run on a fresh one. All three are `createEngine` options (`grace`,
  `loadDeadline`, `deadline`). A fresh worker loads the Verovio the first
  one loaded (its `Ready` says which), so the first `verovio-url` that
  loads still wins for the page.

### Technical

- **The README gives Verovio's copyright and source**, and how to build with
  another Verovio (LGPL-3.0).

## [0.1.1] - 2026-11-09

Requires `@barmark/musicxml` 0.7.2.

### Fixed

- **A chord symbol is drawn as the chart spells it.** Verovio 6.4 appends
  every `<degree>` to the kind text, `print-object="no"` or not, so
  `D7sus4` was drawn `D7sus4(7)` and `G5(7)` as `G5(7)(no3)`. The score
  now drops a degree that is not printed before Verovio reads the
  MusicXML (with `@barmark/musicxml`'s next release, which hides a degree
  its kind text already spells). `Engraved.xml` is the export unchanged.
  The pass is linear (a single `indexOf` scan, no backtracking regex), so a
  hostile MusicXML given to `engraveXml` cannot stall it.
- **The Grid / Score switch follows the element's `theme`.** It sits
  outside the grid's themed `.bm-chart`, and render's `:host{all:initial}`
  reset its colour and font, so on a dark page it was black text in the
  browser's serif. It now takes render's ink and rule for `theme="dark"`,
  for `auto` (or no theme) under a dark colour scheme, and light ones
  otherwise and in print, honouring `--barmark-ink` and `--barmark-rule`,
  in render's label font (`--barmark-label-font`). A page no longer has to
  colour the host itself.
- **Chord accidentals and the tempo's note draw in Chromium.** Verovio
  declares its Leipzig font (the ♯, ♭ and ♩) inside the score's SVG, in the
  shadow root, where Chromium never registers a font face, so `C♯m7` drew
  as `C m7`. The element now copies that face, once per document, into a
  `<style data-barmark-score-font>` in the head. A page that copied it
  itself can drop the copy.

## [0.1.0] - 2026-11-08

First release.

### Added

- `<barmark-score>` (import `@barmark/score/element`, which also registers
  `<barmark-chart>`): the chart as the bar grid or as a full score, with a
  Grid / Score switch (a keyboard radio group). Its chart comes from `text`,
  `src` or a script child, as `<barmark-chart>`'s does, and it takes every
  grid attribute plus `view` (`grid` | `score`) and `verovio-url` (resolved
  against the page, http(s) only); a `viewchange` event follows the view. A
  `view="score"` set before the chart arrives waits for it. The score engine
  loads only on the first switch to the score, engraves at the element's
  width (again after a resize), and shows "Loading score…" meanwhile, the
  first time; a re-engrave keeps the score shown, marked `aria-busy`, until
  the new one lands, so a resize does not blank it. The drawn score is one
  image (`role="img"`) named for the chart's title, or "Score". A score that
  can't be drawn leaves the grid with a note by the switch; a new chart or a
  new `verovio-url` lets the Score radio try again. While `view="score"`
  waits for its chart, Grid is the radio checked, as the grid is what
  shows. Every element on a page shares one worker, so the first
  `verovio-url` that loads is the one used. A shadow
  root drawn by `renderScoreHtml` is taken over without redrawing the grid.
  Importing the package root registers no element.
- `renderScoreHtml` (from `@barmark/score/server`, which never reaches
  Verovio) draws `<barmark-score>` on the server: the bar grid, the Grid /
  Score switch and the chart text, so the grid shows before any script runs;
  any `view` but `"score"` reads as the grid, and `view: "score"` checks the
  Grid radio (the grid is what shows) while the element keeps `view="score"`
  and switches once it loads. `decodeCarried` reads the text back.
- `engraveChart` turns a chart into a full score (MusicXML from
  `@barmark/musicxml`, engraved by Verovio) as one SVG column, or says why
  it cannot (a chart that will not export, a score Verovio cannot read or
  one with no pages: `ok: false`, never a throw; a refusal about the whole
  chart does not read "Line 0: …").
- Safe, themed score markup: `cleanSvg` is an allow-list. A hand-written
  scanner keeps only the elements and attributes Verovio emits (and its own
  two stylesheets) and drops anything else with its content: scripts,
  `foreignObject`, `on*` attributes, links that leave the page and
  attributes whose value holds a character reference. It throws on markup it
  cannot read cleanly (a self-closing `style` or `title`), which
  `engraveChart` turns into `ok: false`. `scorePane` wraps the pages in
  render's `.bm-chart[data-theme]` so the score follows the palette (light,
  dark, auto, print), including the notes, which override Verovio's
  `color="black"`; `scoreStyles` is the score's own layout. `scorePane`
  takes the score's accessible name as an optional third argument (default
  "Score").
- A shared Verovio worker: `engine()` runs every score of a page through one
  module Worker that loads Verovio on first use, and for each element only
  the newest request is answered (`createEngine` takes any `WorkerLike`); a
  crashed worker rejects what is pending and is replaced on the next call.
- The README says how to use the element with Vite: Vite 8 (and Vite+)
  needs no config; Vite 7 needs `optimizeDeps.exclude` and
  `worker.format: "es"`.

[Unreleased]: https://github.com/kevinpeckham/barmark/compare/score-v0.12.5...HEAD
[0.12.5]: https://github.com/kevinpeckham/barmark/compare/score-v0.12.4...score-v0.12.5
[0.12.4]: https://github.com/kevinpeckham/barmark/compare/score-v0.12.3...score-v0.12.4
[0.12.3]: https://github.com/kevinpeckham/barmark/compare/score-v0.12.2...score-v0.12.3
[0.12.2]: https://github.com/kevinpeckham/barmark/compare/score-v0.12.1...score-v0.12.2
[0.12.1]: https://github.com/kevinpeckham/barmark/compare/score-v0.12.0...score-v0.12.1
[0.12.0]: https://github.com/kevinpeckham/barmark/compare/score-v0.11.1...score-v0.12.0
[0.11.1]: https://github.com/kevinpeckham/barmark/compare/score-v0.11.0...score-v0.11.1
[0.11.0]: https://github.com/kevinpeckham/barmark/compare/score-v0.10.3...score-v0.11.0
[0.10.3]: https://github.com/kevinpeckham/barmark/compare/score-v0.10.2...score-v0.10.3
[0.10.2]: https://github.com/kevinpeckham/barmark/compare/score-v0.10.1...score-v0.10.2
[0.10.1]: https://github.com/kevinpeckham/barmark/compare/score-v0.10.0...score-v0.10.1
[0.10.0]: https://github.com/kevinpeckham/barmark/compare/score-v0.9.0...score-v0.10.0
[0.9.0]: https://github.com/kevinpeckham/barmark/compare/score-v0.8.0...score-v0.9.0
[0.8.0]: https://github.com/kevinpeckham/barmark/compare/score-v0.7.0...score-v0.8.0
[0.7.0]: https://github.com/kevinpeckham/barmark/compare/score-v0.6.3...score-v0.7.0
[0.6.3]: https://github.com/kevinpeckham/barmark/compare/score-v0.6.2...score-v0.6.3
[0.6.2]: https://github.com/kevinpeckham/barmark/compare/score-v0.6.1...score-v0.6.2
[0.6.1]: https://github.com/kevinpeckham/barmark/compare/score-v0.6.0...score-v0.6.1
[0.6.0]: https://github.com/kevinpeckham/barmark/compare/score-v0.5.0...score-v0.6.0
[0.5.0]: https://github.com/kevinpeckham/barmark/compare/score-v0.4.0...score-v0.5.0
[0.4.0]: https://github.com/kevinpeckham/barmark/compare/score-v0.3.0...score-v0.4.0
[0.3.0]: https://github.com/kevinpeckham/barmark/compare/score-v0.2.0...score-v0.3.0
[0.2.0]: https://github.com/kevinpeckham/barmark/compare/score-v0.1.1...score-v0.2.0
[0.1.1]: https://github.com/kevinpeckham/barmark/compare/score-v0.1.0...score-v0.1.1
[0.1.0]: https://github.com/kevinpeckham/barmark/releases/tag/score-v0.1.0
