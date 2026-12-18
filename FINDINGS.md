# Findings

Gotchas and insights from building barmark: what a tool, a pattern or our
own process did that was not obvious, and what to do about it. Add an
entry whenever one surfaces (CLAUDE.md, "Working agreement"). Newest at
the top of each section; say where the lesson came from so the code can
be found. Conventions belong in CLAUDE.md, RELEASING.md or the grammar,
not here.

## Testing

### Playwright named a group that Chromium left unnamed (2026-12-17, `@barmark/render`)

**Symptom:** a chord-notes bar (`role="group"`, no `aria-label` or
`aria-labelledby`) showed in Playwright's `ariaSnapshot()` as `group: "bar
1: C"`, as if named by its text; Chromium's own accessibility tree
(`Accessibility.getFullAXTree` over CDP) gave the same focused bar the name
`""`.

**Cause:** Playwright computes names itself, and its snapshot lists a
generic container's text beside its role; ARIA gives a `group` no name from
its content, and Chromium follows that.

**Fix:** the bar is named with `aria-labelledby` (its own `.bm-sr`
sentence), and the browser test that checks it reads Chromium's tree over
CDP, not Playwright's snapshot or `toHaveAccessibleName`
(`packages/render/browser/render.pw.ts`, "in Chromium's accessibility
tree…"). To know what a screen reader is given, ask the browser.

### A field only a test read looked unread, because `bun test` does not type-check (2026-12-08, `@barmark/musicxml`)

**Symptom:** the round-trip review called `ReadMeasure.written` (the measure's
`text`) an unread field. Removing it passed `bun test tests/import/read.test.ts`
and then failed 24 tests in `order.test.ts`, each "as tests/play.ts plays its
export".

**Cause:** no source file reads it, but `order.test.ts` maps the import's
play order to the export's page numbers through it. Bun strips types and
reads `undefined` without complaint, so only `tsc` (`bun run check`) names
the reader.

**Fix:** kept and renamed `shown`, the export's name for the page number it
holds (`src/import/read.ts`). Before calling a field unread, run `bun run
check` with it removed, not only the tests.

### A wrapped `|:` drew a plain bar line for as long as sections have wrapped, and no test compared a sign wrapped with the same sign unwrapped (2026-12-05, `@barmark/render`)

**Symptom:** `|: C | F | G | Am :| x2` in a box narrow enough to wrap opened
with an ordinary 1px bar line; wide, with the 4px double line. The `:|` kept
its double line at both. Nobody had seen it: it showed only as two lines of
a computed-style diff in a review of something else (the third review of
the wrapped lines' numbers, #425).

**Cause:** the fit step's rule, `.bm-chart:not([data-wrap="off"])
.bm-grid[data-fit="N"] .bm-bar{…border-left:.075em solid…}`, is five classes
heavy; the sign's, `.bm-row>div.bm-bar[data-repeat-start]`, three and an
element. The later, section-scoped rule won. The right side was spared only
because the fit step's rule does not set it.

**Fix:** the sign's style and width once more by a heavier selector
(`styles.ts`, `REPEAT_START`, with the wrap rules appended at the
stylesheet's end, after their `@supports` block and not in it, since the rules before
them stay byte for byte for the shared-columns snapshots), and a browser test that draws a row and
a system wide and at 300px and expects every `|:` and `:|` to compute the
same (`browser/render.pw.ts`, "a repeat start keeps its double bar line").

**Lesson:** a rule scoped to a state (a fit step, a theme, print) carries
the scope's specificity with it and beats every base rule it overlaps,
including ones written for a special cell. When adding one, list what the
base rules set on the same element for special cases, and test one special
case in the state.

### A chart's key read in sixteen-beat windows invented key changes; ten seconds by the tempo did not (2026-11-30, barmark, `keyFromChart`)

**Symptom:** the first `keyFromChart` timed a chart in quarter notes and
read it in windows of sixteen. Six of eight real charts came out as their
declared key. Peaceful Dreams (declared D) read "E minor, then D from
bar 81", and Eat All the Clocks (declared E minor) "E minor, then A from
bar 21", both at margins under 0.05. At eight beats Eat All the Clocks
had four keys.

**Cause:** both charts are written mostly in power chords and suspended
chords, which have no third and fit several keys alike, so each window
is close to a tie and a short window tips to whatever its few chords
favour. The rule's cost of a change is one window's worth of chords: the
shorter the window, the cheaper a change. Stem Shovel's rule, and
stem-bench's Study 53 that measured it, use ten seconds; sixteen beats at
120 to 132 is seven or eight.

**Fix:** `keyFromChart` times the chart in seconds by its tempo (120
where it gives none), so its window is the measured ten seconds. All
eight charts then read as one key, the declared one, and the two
thirdless charts keep a margin near 0, which is the honest answer. From
24 beats up the result did not change on any of the eight. The window
was not tuned on these charts: it is the bench's.

**Where it lives:** `packages/barmark/src/chart/keyFromChords.ts`
(`barSeconds`, `keyFromChart`); the README's "The key from the chords".

### Sizes measured on a spike were not the product's (2026-11-26, score)

- **The symptom.** The README first said Vite's worker was about 8 kB.
  The element's real worker is 213 kB (73 kB gzipped) with
  `worker: { format: "es" }`.
- **The cause.** The 8 kB came from a hand-written worker shaped like
  score's, with its two dynamic imports of the two Verovios and little
  else; the element's worker also carries the engraving code, barmark and
  `@barmark/musicxml`.
- **The rule.** Measure a size with the real element and its real
  worker, never a spike's stand-in. `scripts/score-bundlers.ts` now builds
  the element's fixture page and prints the sizes it measured.
- **Where.** `packages/score/README.md` ("Bundling the worker"),
  `scripts/score-bundlers.ts`, `packages/score/tests/fixtures/bundlers/`.

### A `.wasm` with one flipped byte loads, then breaks engraving, with no fallback (2026-11-26, score)

- **The symptom.** A same-size copy of the lighter build's `.wasm` with
  its last byte flipped (the byte is in the data section) compiles and
  instantiates. Engraving then fails with "table index is out of bounds":
  the reader sees the "couldn't be drawn" note and stock Verovio is never
  tried.
- **The cause.** Score falls back to stock only when the lighter build
  cannot be fetched or compiled, or has not instantiated within its
  20-second deadline (`LITE_DEADLINE_MS`). A file cut short fails to
  compile and does fall back. A flipped byte passes both steps and fails later, in a
  running engine.
- **What the tests do.** The suite's `badwasm` scenario serves a cut-short
  file, so it exercises the fallback it names. The `verovio-url` tests keep
  the flipped-byte file, where `verovio-wasm-integrity` catches it before
  it is compiled.
- **Open, for Kevin.** Retry on stock after an engraving failure, or check
  the package's own copy's digest before using it? Neither is done.
- **Where.** `packages/score/browser/server.ts` (the `badwasm` scenario),
  `packages/score/browser/score.pw.ts`.

### Firefox hands its own warnings to `page.on("console")` (2026-11-26, score)

- **The symptom.** Six loading tests that counted every console warning
  failed in Firefox and passed in Chromium. WebKit was not run on the VM:
  it first runs in CI.
- **The cause.** Playwright's Firefox delivers the engine's own warnings
  as console messages of type `warning`, text `[JavaScript Warning: …]`.
  The tests took them for the element's.
- **The fix.** `consoleWarnings` in `packages/score/browser/score.pw.ts`
  skips messages with that prefix.
- **The rule.** Count messages by our own prefix, or skip the engine's;
  never "any warning".

### Firefox says the WebAssembly `try` instruction is deprecated, for both Verovios (2026-11-26, score)

- **The symptom.** When Firefox compiles Verovio it reports: "The
  WebAssembly exception handling 'try' instruction is deprecated and should
  no longer be used. Please recompile to use the 'try_table' instruction
  instead."
- **Which Verovio.** Observed with Playwright's Firefox on the VM, logging
  the raw console: the message appears with stock `verovio` (the test that
  loads it alone through `verovio-url`, `engine=local`) and with the
  lighter build (`lite=ok`). That both are built with the old instruction
  is inferred from the message appearing for both, not read from the
  binaries.
- **Not a fault today.** Everything draws. It is a forward risk: if a
  browser drops the old instruction, both Verovios stop compiling there
  until they are rebuilt. The lighter build is ours to rebuild (emsdk);
  stock is upstream's.
- **Where.** `consoleWarnings` in `packages/score/browser/score.pw.ts`
  keeps these out of the tests' counts.

### Balanced timing runs still spike: measure again before failing (2026-11-24, render)

- **The symptom.** "melody off: a long melody replayed many times is read
  once" read 20.04 against a limit of 20, once, in a full `bun test` on a
  VM that was also building, installing and running browsers. It passed
  three times alone straight after.
- **What was measured.** Alone, the same ratio came out between 7 and 15
  over eight runs, around a true 10: each run lasts 100 to 150 ms and the
  best of three still moves that much. Under 48 busy loops on 16 cores it
  stayed under 20 in 28 trials, with three runs or seven. So more runs do
  not help, and the failure is a rare spike: the load landing on every
  large run and missing a small one.
- **The fix.** `growth` takes the test's limit as `under`, and a
  measurement at or over it is taken again, up to three times, keeping the
  smallest (`settled`). A quadratic path measures about 100 every time and
  still fails; a spike does not repeat. Used in `packages/render/tests/scale.test.ts`;
  give any other timing test that spikes the same one-line change.
- **Left as they are.** Four tests still hold an absolute time: the
  expansion cap (32 ms against 1,000), the lyric sheet's hostile inputs
  (27 ms against 5,000 each), the shape finder over the vocabulary (about
  200 ms a pass against 2,000) and 100,000 different losses (about 15 ms
  against 2,000). They guard against a hang, not against growth, and have
  10 to 100 times the room.
- **Where.** `test-support/growth.ts`, `packages/render/tests/timing-helper.test.ts`.

### Text cleaned piece by piece can still make markup when the pieces are joined (2026-11-19, @barmark/lyricsheet)

**Symptom:** the lyric `<b- >loud </b- >soft` wrote the line
`[C]<b>loud </b>soft`: ChordPro prints "loud" bold with the tags gone, and
a malformed tag (`<spansize='40'>`) is a markup error and no PDF at all.
No loss was reported. Vercel's review of the pull request found it; two
Fable reviews and a 1,500-chart fuzz had not.

**Cause:** every syllable, word and margin text went through `untagged`
alone, where `<b` has no `>` after it and so is left as it is. The tag
exists only on the joined line. The fuzz inserted `<` and `>` nowhere.

**Fix:** `untagged` also runs on every whole line where the lines are
joined, beside the escape pass. A rule about what a reader sees belongs
where the text is what the reader gets.

**Where it lives:** `packages/lyricsheet/src/export/index.ts` (`joined`),
`packages/lyricsheet/tests/escapes.test.ts`.

### A reader's preprocessing is part of the format: ChordPro unescapes every line first (2026-11-19, @barmark/lyricsheet)

**Symptom:** the final review of `@barmark/lyricsheet` wrote a chart whose
lyric held the characters `\u007btitle:Yours\u007d`. The sheet was
written as the chart had it, and ChordPro's reference tool printed "Title:
Yours": the lyric had become a `{title}` directive and vanished. The same
way `la\u005bF#\u005dla` put a chord over a word, `\u007c` added a grid
bar, and any directive could be injected, with no loss reported. Separately,
a carriage return in a bar's words ended the line there, and the rest
(`#b[C]these words…`) was read as a comment, its chords and words lost.
Four rounds of review had closed brackets, braces, `#`, `<…>`, a final
backslash, tabs and a label's backslash-n, every one found by reading
ChordPro's grammar.

**Cause:** ChordPro does things to a line before it parses it, and the
grammar does not say so. `ChordPro/Song.pm` joins a line ending in `\`
to the next, then unescapes `\uXXXX`, a surrogate pair and `\u{…}`
(either case, and even after another backslash: `\\u007b` reads `\{`),
then turns tabs into spaces, all on every line, lyrics, directives and
grids alike; File::LoadLines has already split the file at CR as well as
LF. Only then does it look for `#`, `{…}` and `[…]`, and substitute
`%{…}` in lyrics, grids and directive values. We had read the parser, not
the reader.

**Fix:** the export puts a word joiner (U+2060, drawn as nothing) after
every backslash before a `u`, in one pass over every written line where
the lines are joined (`unescapable`, called from `joined` in
`export/index.ts`), and writes every control character and U+2028/2029 as
a space (`spaced`, shared by lyrics, words, comments and directive values);
each change is a `text-changed` loss. `%{…}` cannot reach a reader: every
`}` in chart text is written otherwise. The tests' reader unescapes each
line as the reference does before reading it, so the yardstick sees what a
reader sees; a test spells a directive, a chord and a bar with escapes at
every place chart text reaches the sheet; and the `injection` golden goes
through the reference tool, whose printed text (`pdftotext`) must hold the
escapes as written under the chart's own title. Before writing for a
reader, list what it does to a line before it parses it, from its source.

**Where it lives:** `packages/lyricsheet/src/export/text.ts` (`spaced`,
`unescapable`), `export/index.ts` (`joined`),
`packages/lyricsheet/tests/escapes.test.ts`, `tests/read-cho.ts`
(`unescaped`), `tests/fixtures/injection.chart.md`, and
`scripts/chordpro-check.ts` (`PRINTED`).

### Engravers disagree where a one-line staff's line is (2026-11-18, @barmark/score, @barmark/musicxml)

**Symptom:** on barmark.dev's home page, Amazing Grace's Score view drew
each slash of the "Lyrics" staff above its line with strokes through it:
Kevin took them for symbols he did not know. They were ledger lines. It
had looked that way since lyric rows were added (2026-11-06); every test
counted notes and verses, and none looked at where a note sat.

**Cause:** `@barmark/musicxml` writes a rhythm staff's slash as an
unpitched note displayed at B4, "the staff's middle line". A one-line
staff has no middle line, and MusicXML does not say which pitch its line
is. Verovio 6.4 draws the line where a treble staff has E4 (line 1), so B4
is two steps above it; MuseScore 4 draws it where F5 is, so B4 is two
steps below it; Dorico Elements 6.2 draws it where B4 is, so the slash
sits on the line there. Measured by engraving the same row at B4, E4 and
F5 in each (Dorico on 2026-11-19, through the Mac bench). Three
engravers, three lines.

**Fix:** `@barmark/score`'s `forVerovio` moves the slash to E4, where
Verovio's line is, and a test engraves a lyric row with real Verovio and
requires no ledger lines (and shows that the export, read as it is, has
them). The export stays at B4: it is right in Dorico, it is the middle
line the file's five-line reading implies, and no value is right in two
of the three. In MuseScore a lyric row's slashes therefore hang two steps
below their line; the MusicXML README says so.

**Where it lives:** `packages/score/src/engrave.ts` (`forVerovio`),
`packages/score/tests/for-verovio.test.ts`; the export's value is
`SLASH.rhythm` in `packages/musicxml/src/notes.ts`.

### A bundle-size test whose number depended on how the test was started (2026-11-13, @barmark/render)

- **The symptom.** `packages/render/tests/size.test.ts` measured the element
  at 52,865 gzipped in 18 of 20 runs started by filter (`bun test
  packages/render/tests/size.test.ts`) and 52,793 in the rest; started by
  `./` path it gave 52,793 every time. The base number, measured from a
  `git archive`, matched neither.
- **The cause.** Two things. The 72 bytes were barmark's `chords/name.ts`,
  dropped only when barmark's `"sideEffects": false` is honoured, which
  depends on how the workspace package resolved; the archive had no
  `package.json` at all, so its base always kept the file. And once the
  trees agreed, a few bytes still moved with the temp directory's random
  name. The cause was the ABSOLUTE path the test wrote into the generated
  entry file (`export * from "/tmp/.../element.ts"`), which changes the
  bundle; it is not that the minifier names identifiers from module paths
  in general.
- **The fix.** The test copies the sources it needs (`packages/render`,
  `barmark`, `fretboard` `src`) and the root `tsconfig.json` into a
  random directory (`mkdtemp`) with no `package.json` files, and builds the
  element from that copy through an entry at the copy's root with a
  RELATIVE specifier (`export * from "./packages/render/src/element.ts"`),
  so the directory can be anything; the base is built from `git archive` the
  same way. Eighteen random directories gave one size, and twenty runs, ten
  each way, give the same number. A size test
  must measure a tree it made, not one the runner resolves. See
  `packages/render/tests/size.test.ts`.

### A finder that drops answers still gives every chord one valid shape (2026-11-13, @barmark/fretboard)

- **The symptom.** The shape finder's first version silently dropped every
  voicing that has two muted strings above it (`x32010` was found, `x320xx`
  was not). Every chord of the vocabulary still got a valid shape, so 29
  tests passed.
- **The cause.** The pruned search treated a muted string after the
  voicing began as the end of the search, and was wrong about how many
  muted strings it could still take. The tests checked only that each
  chord got one shape that sounds it, a question a search missing half the
  answers still passes.
- **The fix.** An oracle: `tests/finder-oracle.test.ts` enumerates every
  fingering by brute force over the whole vocabulary and requires the
  finder's list to equal the oracle's, order included. It failed on the
  first run ("finder x32010 x32013 x3201x x32050 ... / oracle x32010
  x32013 x3201x x320xx ..."). Muting a string is always allowed now; only
  playing after the voicing ended is not. Where a search prunes, test it
  against one that does not. See `packages/fretboard/src/finder.ts`.

### A timing test that a loaded machine fails: balance the runs, or count the work (2026-11-12, every package)

- **The symptom.** With the VM at a load of 15 to 20, timing tests that
  pass in CI failed: the lyric rows' "print in linear time" (an absolute
  1,000 ms bound, and 3.5 to 5.5 s a run against the 5 s default
  timeout), `nameNotes`' exhaustive double-accidental check (timed out at
  5 s), `parts-scale` (28.8 against 20), musicxml's `maxLength` (the cut
  export 210 ms against half of 288). The ending-lines walk failed CI
  itself twice in a day, at 17.1 and 18.3 against 16, on GitHub's
  runners: its 2,000-line side takes 3 to 7 ms.
- **The cause.** Three, compounding. A long test under the 5 s default
  timeout fails on time, not on its bound. Best-of-three timed all of one
  size and then the other, so a burst of load could land on one side
  only. And the worst: a run of a few milliseconds can finish inside one
  time slice, while a run of hundreds is always shared with the load, so
  a loaded machine made a linear parse look superlinear: "every part
  sings" measured 8 alone and 12 to 28 at load 17, best of five or not,
  until the two runs lasted as long. A forced collection before each run
  removed some of the rest: without it the large side pays for the
  garbage of the run before.
- **The fix.** `test-support/growth.ts`: `growth(small, large, { balance,
  repeat, runs, floorMs })` warms both sides, alternates the runs,
  collects before each, runs the small side `balance` times (the ratio of
  the sizes) so both runs last as long, and floors the small run so a
  quick one can't blow the ratio up. The scale tests in barmark,
  musicxml, render, score and sync use it, with `TIMING_TIMEOUT`; the
  site's paste test copies it (the site can't import the root). Long
  exhaustive tests (`nameNotes`, midi's property tests, score's engrave-all)
  carry a timeout of their own. Balanced, `parts-scale` measured at most
  11.5 across three runs at load 11 to 22, where unbalanced it failed.
- **Each test still fails on the regression it guards.** Mutants on a
  private worktree, each reverted: the lyric rows' old heading scan
  (`lines.some(...)` per row) failed the balanced ratio at 31 against 16,
  and the new read count (a `Proxy` over the parse's lines, as the
  MusicXML import's test does) at 67.6 M reads against a bound of 10.7 M,
  where the fix reads 59 K. Making each part read every line failed
  `parts-scale`'s "parts with two lines" at 24.6 against 20. An
  ending-line walk that copies the lines after it failed at 35 to 41
  against 16 (4,000 and 32,000 lines: at 2,000 and 16,000 a review saw it
  clear 16 by 11%). Score's refusals are timed with no MusicXML length
  limit, since the limit would cut a late refusal short and hide it: a
  refusal moved after the export took 9.3 s against 5, and 0.71 of the
  export's time against a bound of over 2 (4.2 when refused first). But a cheap quadratic hides behind a ratio: looking each part's
  label up with `parts.find` in `projectPart` (parts × parts) passed every
  `parts-scale` test, and the lyric rows' scan passed an unbalanced 8× ratio
  until the input was large. Where the quadratic step is cheap, count the
  steps (`packages/barmark/tests/chart/lyric-rows.test.ts`).

### Score's browser suite was red for three tasks and nobody noticed (2026-11-10, @barmark/score)

- **The symptom.** From Task 8 to Task 11 of the engraver plan, two of
  score's Chromium tests (the gzipped loads measured to 100%) failed,
  and nobody saw it until Task 11 ran `bun run test:browser`.
- **The cause.** Task 8 measured a download by its declared digest, and
  those tests declared none, so they correctly showed no percentage. Each
  task's gate ran `bun test` only, which never runs Playwright, and the
  branch had no PR, so CI never ran either.
- **The fix.** The tests declare the digest, and a new one pins the
  no-digest case (`packages/score/browser/score.pw.ts`). A task that
  touches score's download, worker or element code runs
  `bun run test:browser`, and a long branch opens a draft PR early so CI
  runs on every push.

### An indented code fence in the grammar shifts every corpus chart after it (2026-11-10, grammar)

- **The symptom.** Adding an example to grammar 5.1 inside a list item,
  its fence indented two spaces, made `sounding.test.ts` fail for a
  grammar block that had nothing to do with endings, and regenerating
  `sounding.json` dropped one chart and changed another.
- **The cause.** The MusicXML corpus reads the grammar's blocks with
  `/```[a-z]*\n([\s\S]*?)\n```/` (`packages/musicxml/tests/charts.ts`),
  which needs a closing fence at the start of a line. An indented one
  doesn't close, so the block ran on to the next fence and every block
  after it paired the wrong way round.
- **The fix.** Grammar examples stay unindented, outside lists
  (`docs/grammar-v0.1-draft.md` 5.1). A new example is a new corpus chart:
  `bun scripts/musicxml-sounding.ts` adds it to `sounding.json`, and the
  diff must be additions only.

### linkedom is not a browser for custom elements (2026-11-08, @barmark/score)

- **The symptom.** Writing `<barmark-score>`'s tests on linkedom, three
  things behaved unlike a browser: switching to the score asked the
  engine twice; a server-drawn element connected after `define` never
  upgraded; and every engraving was asked for at width `undefined`.
- **The cause.** linkedom's `MutationObserver` reports attribute changes
  to an observer that asked only for `childList` and `characterData`, so
  setting `view` looked like a new chart; its `customElements.define`
  upgrades only elements already connected, not ones connected later;
  and it has no layout, so `clientWidth` is `undefined`, not 0.
- **The fix.** The element ignores `attributes` records and reads
  `clientWidth || 0`, both harmless in a browser; the test connects the
  server markup before importing the element. The browser behaviour
  itself is Task 6's Playwright suite's to prove
  (`packages/score/src/element.ts`, `packages/score/tests/element.test.ts`).

### The package gate failed for six tasks without anyone running it (2026-11-08, @barmark/midi)

- **The symptom.** At Task 15, `bun run verify:package midi` failed:
  the Node smoke test wanted the main entry to export exactly
  `exportMidi` and `VERSION`, and it had gained `importMidi` and
  `readSmf` in Tasks 9 to 13.
- **The cause.** `scripts/smoke-midi.mjs` pins the entry's exports, which
  is its point, but the plan runs the package gate only at the end of
  each phase, and `bun test` doesn't run it.
- **The fix.** The smoke test now expects the four exports and imports
  the file it exported. A task that adds a public export runs
  `verify:package` for its package.

### Reporting each code once a track hid distinct problems (2026-11-08, @barmark/midi)

- **The symptom.** A track with a tempo of 0, a time signature of 7/32
  and a key of 9 sharps reported only the tempo: the dropped key, which
  changes every chord's spelling, went unmentioned.
- **The cause.** The SMF reader kept one diagnostic per (code, track)
  and its first message, so three different `meta-invalid` problems
  collapsed into one.
- **The fix.** One counted report for the whole import,
  `packages/midi/src/import/report.ts`, which the reader reports into:
  each problem is a (code, track, message), repeats counted with their
  first five bars. A message never carries a per-event value read from
  the file (the time signature's message no longer prints its numbers),
  or a hostile file could raise one diagnostic per value; a message
  raised once per track or per import may name tracks, eight at most.

### A malformed-file test can fail for an earlier reason than the rule it names (2026-11-08, @barmark/midi)

- **The symptom.** The SMF reader's `not-midi` tests passed with the
  `MThd` id check deleted, and with a header length of 4 accepted; the
  truncated-file test passed with a `bad-event` wrongly reported for an
  event cut by the end of the file.
- **The cause.** The hand-built bytes were shorter than 14, so the
  reader refused them for being too short before it ever looked at the
  id or the length; and the "100 bytes short" file was cut exactly on an
  event boundary, so no event was ever half read.
- **The fix.** Mutation runs over every rule of `packages/midi/src/smf/read.ts`
  (deleting or bending each check and seeing a test fail) found all
  three; the tests now use files that are otherwise good (a whole header
  after a `MTrk` id, a short header in a long enough file, a cut inside
  an event). For hostile-input tests, make the input fail only the rule
  under test, and mutate the rule to prove it.

### A plan's charts don't parse until something parses them; barmark's syllable times are floats (2026-11-08, @barmark/midi)

- **The symptom.** Task 4 of the MIDI plan wrote `| @B C |` and
  `| @A C |` for rehearsal-mark markers: both are errors ("a rehearsal
  mark is a cell of its own", grammar 2.5). And lyric onsets came back
  as `0.3333333333333333`, not a third.
- **The cause.** The plan's charts were written from memory of the
  grammar, never run. `PlayedSyllable.at` is a float in whole notes
  (barmark's `slotTimes`, `chart/shares.ts`), where the performance needs
  exact quarters.
- **The fix.** The tests write `| C | @B | C |`. `nearest` in
  `packages/midi/src/perform/quarters.ts` turns four times the float back
  into the fraction it came from (the first continued-fraction
  convergent within 1e-9), and `perform-map.test.ts` checks thirds come
  back exact. Parse every chart a plan or brief quotes before relying on
  it.

### A repeat mark on a bar line with no bar had no measure to go on (2026-11-07, @barmark/musicxml)

- **The symptom.** `| Gm |`, `|: % |`, `| ... :|` plays Gm Gm Gm; the
  export played two bars. `|: Segno |` then `| C :|` went back to the
  chart's start.
- **The cause.** `lineMarks` in `packages/musicxml/src/measures.ts` puts
  `|:` on a line's first measure and `:|` on its last, and returned when
  the line wrote none: a line of directions or `...` alone.
- **The fix.** `barlessMarks`: such a line's `:|` closes the repeat on
  the measure before it, its `|:` waits (`Pending.opens`) for the next
  measure. Found by the round trip's property test.

### Hand-picked jump charts all round-tripped; random ones didn't (2026-11-07, @barmark/musicxml)

- **The symptom.** A review of PR #174 reported that "a D.C. chart's
  round trip drops its last bar", with no example. Nine hand-written
  jump charts (D.C., D.S., al Fine, al Coda, after repeats, mid-line,
  with replays) all came back playing the same.
- **The cause.** The bugs were in combinations nobody writes by hand: a
  jump back through a replay that repeats or holds the Fine, a jump on
  its own bar line after a `:|`, a `:|` on a bar line with no bar, text
  among bars that never play, a text line written twice. The dropped
  last bar itself never turned up in about 5,800 random charts (seeds 1
  to 9000). Two shapes still failed. A replay with `->` that the Fine or
  To Coda ends after the jump (seeds 1827, 3674): barmark cut the bar
  before the Fine and played none of it, a grammar question (does the cut
  take the replay's last written bar or its last played one?). Kevin
  decided (2026-11-08, grammar 6): the last written bar, which a stop
  before it never reaches; `reachesEnd` in
  `packages/barmark/src/chart/expand.ts`, and the `test.todo` is now a
  test. (Those seed numbers no longer make that chart: the generator has
  changed since. A sweep of seeds 1 to 9000 on 2026-11-08 fails on 2479,
  3839 and 4318, on main too, none with an elision.) And seed 6404:
  the import, falling back to played order (it can't hold an unplayed
  `## Chorus x2` after a To Coda), writes the D.S.'s return into the
  section before it, losing its heading; the same happens on main.
  (Fixed 2026-12-02: in played order a jump into the middle of a
  section takes that section's heading again, `renamed` in
  `packages/musicxml/src/import/structure.ts`; seed 4318 had the same
  shape and now passes; seed 2479 now plays the same and still fails
  on a text line that comes back twice, as 3839 does.)
  A known limit of any chart written in play order: bars before the
  first heading (the unnamed section) that a jump plays again can't be
  named again, since barmark writes no heading for it mid-chart, so
  `| C | G |`, `## Verse`, `|: Am | F :|`, `| D.C. |` comes back with
  the return's C G under `## Verse`. The generator starts one chart in
  five with such bars, and those are compared without their sections
  (a `test.todo` keeps the case).
- **The fix.** `packages/musicxml/tests/import/jumps-property.test.ts`
  round-trips 300 seeded charts from `jump-charts.ts` (one jump with its
  signs, repeats, endings, `x N` on lines and headings, replays,
  elisions, `%`, a closing `...`, text lines, two parts) and asks that
  each plays the same, keeps every text line in order and prints
  canonically, and that the tests' player (`tests/play.ts`) plays the
  export as barmark plays the chart: two readers. The player missed
  self-closing `<measure/>`s (a bar no pass plays, with nothing in it)
  until this check met one. Where a text line lands among bars written out isn't
  asked: writing passes out puts more bars before it. Shrink a failure
  by deleting lines and cells while it still fails.

### Reading a mark once per score also reads a repeated line once (2026-11-07, MusicXML import)

- **The symptom.** `| C |` then `hi` twice imported with one `hi`.
- **The cause.** The export writes text lines in every part, so the
  import read each text once (`once` in
  `packages/musicxml/src/import/structure.ts`), which also collapsed a
  line one part writes twice.
- **The fix.** `shared` keeps each line as many times as one part writes
  it. Found by the round trip's property test, whose generator wrote the
  same line twice by chance. Dedupe across sources, not within one.

### Writing bars out in play order drops the text of bars that never play (2026-11-07, @barmark/musicxml)

- **The symptom.** `| E | Fine |`, `| F | D.C. al Fine |`, then `mid`,
  `| G |` and `watch`, in a chart the export writes in play order: both
  text lines were gone after the round trip.
- **The cause.** Play order has no place for a bar no pass plays (here
  G, after the Fine), and the text lines went with their bar: in the
  export's `inPlayOrder` and `rewrite`, and in the import's written-out
  fallback (`readStructure`). And `bracketPlays` ran past its repeat when
  a jump inside it sent play elsewhere, taking a replay's bars and their
  text with it.
- **The fix.** Both sides hang the text of unplayed bars on the foot of
  the played bar written last before them, at its first play
  (`hangUnplayed` in `packages/musicxml/src/measures.ts` and
  `packages/musicxml/src/import/structure.ts`). Putting it after the
  chart's last bar, the first try, moved it past text written later (a
  Coda's): the property test's codas now carry a text line. And
  `bracketPlays` stops at its own bars and its section's occurrence.
  Found by the round trip's property test, which asks that every text
  line come back, in order.

### A jump on a repeat's last measure is taken on its first pass (2026-11-07, @barmark/musicxml)

- **The symptom.** `|: A | B :|` then `| D.C. |` and `|: A | B | D.C. :|`
  exported to the same file: the D.C. on measure 2, beside its backward
  repeat. barmark plays the first A B A B A B, the second A B A B.
- **The cause.** MusicXML has one place for both. MuseScore 4.7 takes
  the jump on the first pass (checked by exporting each chart to MIDI
  with `mscore -o` and counting the notes: the first played four bars,
  the second, with a C after it, five), as the import's `playedOrder`
  and the tests' player already did.
- **The fix.** A jump cell after a measure that already closes a repeat
  (on a later bar line) makes `directionCell` in
  `packages/musicxml/src/measures.ts` send the chart out in play order;
  a jump inside the repeat keeps its marks, which mean what barmark
  means. Found by the round trip's property test.

### A replay written out carries neither its repeats nor its directions (2026-11-07, @barmark/musicxml)

- **The symptom.** `## A` then `| Am | x3`, a replay `## A`, then a
  D.C.: barmark plays the replay's `x3` once after the jump (grammar
  5.2), but the exported file played it three times. A replay holding
  the Fine (`D.S. al Fine` back through it) played on past the Fine.
- **The cause.** The export writes a replay as the bars it plays, with
  no repeat marks or directions: right the first time through, but a
  jump back through it plays the written-out passes again, and never
  meets the Fine or To Coda its section holds.
- **The fix.** `playedOut` in `packages/musicxml/src/measures.ts` marks
  a replay that repeats (its heading's `x N`, or a repeat in the section
  it replays: after the jump it plays one pass, and an elision cuts from
  that pass), or whose bars (the one its elision cuts included) are
  followed by a Fine or To Coda, and a chart with a jump then goes out in
  play order (`inPlayOrder`). Found by the round
  trip's property test (`tests/import/jumps-property.test.ts`).

### Spelling by a chord's start picked the old key (2026-11-07, @barmark/sync)

- **The symptom.** The round trip of `| G | D |` then `key: Db` then `| Gb | Db |`
  passed exactly, but with a little timing jitter it came back `F#`
  for `Gb`.
- **The cause.** Chord edges jitter. The builder spelled a run in the key in
  force where the run starts; an edge a few tens of milliseconds early
  started the run in the old key, and that spelling covered the whole run.
- **The fix.** `symbolRuns` (`packages/sync/src/build/runs.ts`) cuts a run at
  every key change inside it and spells each piece in the key at its own
  start, so the sliver before the bar loses its vote and the rest is
  spelled in the new key. Found because the yardstick's key-change chart
  was spelling-sensitive and its jitter variant ran.

### A path import never reads `exports` (2026-11-07, @barmark/sync)

- **The symptom.** `verify:package` imports a package's built
  `dist/index.js` by path, so it passes even when the `exports` map is
  wrong. `@barmark/sync` has a second entry, `./timing`; a typo in its
  map would ship, and `import "@barmark/sync/timing"` would fail for every
  reader.
- **The cause.** Node applies `exports` only to bare specifiers
  (`@barmark/sync/timing`), never to a file path.
- **The fix.** `scripts/smoke-sync.mjs` reads `exports["./timing"].import`
  from the package.json beside `dist/` and imports that file, so a wrong
  map fails locally; the release's `confirm` job runs it against the
  copy installed from npm, where the bare `@barmark/sync/timing` goes
  through Node's own resolution.

### A round trip that compares only what plays can't see text move (2026-11-07, @barmark/musicxml)

- **The symptom.** Issue #173: a `title:` line before the first heading
  came back inside the first section, a section's closing text came back
  in the next section, and text after the last bar split the last bar
  line, all with the corpus round-trip test green.
- **The cause.** `tests/import/roundtrip.test.ts` compared `played()`:
  bars, meters, sections and timelines. Text lines play nothing, so
  where they landed was invisible to it. Underneath, the export gave
  every text line to the next measure, before its notes, and wrote the
  heading first, so text before and after a heading made the same XML.
- **The fix.** The round trip also compares `texts()`
  (`tests/import/played.ts`): each text line with its section and the
  bars written before it. It caught one more, in the examples:
  Shenandoah's opening line. The export now writes text before a
  heading ahead of it and closing text after a bar's notes
  (`closeText` in `packages/musicxml/src/measures.ts`); the import reads
  them back by their order and position (`textPlace` in
  `src/import/marks.ts`).

### A hold worked out in file order is wrong in played order (2026-11-06, @barmark/musicxml)

- **The symptom.** Random lyric scores (the Task 8 reviewer's lyric
  fuzzers) gave "importer bug: measure N sings nothing, not V 2 0 /":
  the import meant a later verse to hold a syllable where barmark sang
  nothing.
- **The cause.** The import decides a verse's `/` holds measure by
  measure in the file's order. A repeat barmark can't hold is written out
  in played order, so a held bar can follow a bar where that verse
  breathes; barmark's row `/` holds only from the row's start or its last
  syllable, and a breath ends it.
- **The fix.** `settled` in `packages/musicxml/src/import/verses.ts`
  reads each row as barmark does and writes a `/` with nothing to hold as
  `--`; the self-check drops those holds for the written bar whose row
  says so (`holdKey`, keyed by written bar, as one measure can be written
  in two contexts). Tests in `tests/import/lyrics.test.ts`.

### Onsets must be compared as a share of the bar, not in whole notes (2026-11-06, @barmark/musicxml)

- **The symptom.** The import's verse self-check (property tests,
  `packages/musicxml/tests/import/property.test.ts`) reported every
  syllable of some random scores as misplaced, though the chart read
  right.
- **The cause.** barmark's parse places a syllable (`PlayedSyllable.at`)
  in whole notes from the bar's meter, while the importer measures a
  bar by the notes it holds: a pickup or an over-full measure has a
  length its meter doesn't give, so the same syllable sat at two
  different numbers.
- **The fix.** `verseMismatches` (`src/import/selfcheck.ts`) compares an
  onset as a share of its bar on both sides: the parse's `at / (n/d)`,
  the importer's onset over the measure's length (`Words.lengths`).

### The MusicXML corpus misses the grammar's examples after section 6 (2026-11-06, @barmark/musicxml)

- **The symptom.** Grammar 7.7's two new examples parse cleanly, yet the
  sounding corpus (`packages/musicxml/tests/charts.ts`) still had 15
  charts and `sounding.json` needed no new entry.
- **The cause.** `grammarCharts()` finds blocks with
  ``/```[a-z]*\n([\s\S]*?)\n```/g``, which needs a closing fence at the
  start of a line. An indented fence inside a list item (section 6's
  `## Chorus ->` example) opens a match that its own indented closing
  fence can't end, so every later pair is read inside out: prose between
  fences, with errors, which the corpus filter drops. Nothing past
  section 6 has been in the corpus since that example was indented.
- **The fix.** Not made here (a corpus change re-keys `sounding.json`):
  the regex should allow leading spaces on both fences
  (``/^ *```[a-z]*\n([\s\S]*?)\n *```/gm``) and the fixture be
  regenerated for the blocks that join.

### A test player that reads a missing default wrongly hides the bug it should catch (2026-11-05, @barmark/musicxml)

- **The symptom.** `x ...` (an open repeat, played once by barmark) was
  exported as a backward repeat with no `times`, and the play-order tests
  passed. MuseScore and other players play it twice.
- **The cause.** The tests' MusicXML player (`tests/play.ts`) read a
  missing `times` as 1, matching barmark, not MusicXML, whose default is
  2. The player agreed with the exporter's mistake.
- **The fix.** The player takes MusicXML's default, and the export writes
  `times="1"`. A test helper that stands in for another program follows
  that program's rules, defaults included, not ours.

### A site bump updates the site's own version test (2026-11-04, release chain)

Symptom: the credits release chain stopped after `@barmark/cli` 0.3.0
with the site bump applied but never committed; the script's exit code
was 0. Cause: `site/tests/build.test.ts` pins the exact `barmark` and
`@barmark/render` versions the site installs, the bump didn't change it,
and `set -e` killed the script inside a pipeline whose last command
(`grep`) succeeded. Fix: a site bump edits that test with
`package.json`; a chain script runs with `set -o pipefail` or prints a
last line to look for.

### A round-trip yardstick must not use the function it is checking (2026-10-31, printer)

The printer's round-trip test compared bars before and after printing as
`reduceSlots(slots)` on both sides, so when `reduceSlots` itself was wrong
(`| D_E_F / |` printed as `| D_E_F |`, turning quarter-note triplets on
beats 1–2 into half-note triplets) the test called the two charts equal.
The final review caught it. The fix was an independent oracle: a timeline
of when each attack lands, as exact fractions of the bar
(`tests/chart/fixtures.ts`, `timeline`). When a test asserts "same
meaning", compute the meaning without the code under test.

### Character fuzz rarely builds the inputs that matter; add grammar-driven fuzz (2026-10-31, printer)

2,000 random strings from the grammar's alphabet never assembled a valid
cell with a hold after a group, so the bug above survived them. 2,000
random charts built from grammar pieces (slots, groups, `%`, `[3/4]`,
`time:` lines, headings, repeats) found it in 45 ms
(`tests/chart/printChart.test.ts`, "grammar-driven fuzz"). Keep both: the
character fuzz proves the parser never throws, and the grammar fuzz
exercises meaning.

### Read the spec's examples into the tests (2026-10-31, chart parser and printer)

`tests/chart/fixtures.ts` reads the "At a glance" chart out of
`docs/grammar-v0.1-draft.md` instead of copying it, so the tests track
the spec. It paid off twice. A plan arithmetic slip (the verse is 12 bars,
not 8) showed up at once. And the printer's literal "one blank line
before each `##`" made neither the spec's example nor Peaceful Dreams
canonical, because both write a run of replay headings together, which
showed the rule needed refining.

## Performance and robustness

### A bar in many meters timed all its slots again in each, and a verse was kept in each (2026-12-16, `barmark`)

- **The symptom.** One bar of 48,500 chords, then 128 `time:` lines each
  with a `| % |` (99 KB), took 3.4 to 4.5 s and 210 MB in `parseChart`;
  the same bar replayed by its heading under each meter took 3.4 s.
- **The cause.** Measured with `bun --cpu-prof`: about half in the
  pushes (`pushesIn`) and half in the words on notes (`writtenBar`'s
  `onNotes`), each calling `slotTimes` once per meter, which built a
  timed object and a group's shares for every slot. The caches were
  right to key on the slots and the meter (a slot's length is a different
  float in each), but nothing in the walk except the final multiply
  depends on the meter. The pedal's cache keys on the slots alone.
- **The fix.** `sharesOf` (`shares.ts`) reads a bar's simple slots and
  their shares once; `slotTimes` is that and `timesIn`, with the same
  arithmetic in the same order, so every onset and length is the same
  float. The pushes keep only each pushed slot's neighbour's share and
  the last slot's (`pushPlan`, `expand.ts`), so a meter costs its pushes;
  the words keep the shares and the notes' syllables (`carriedBy`,
  `verses.ts`) and time them in one plain pass (`onsetsIn`). The chart
  now takes about 0.6 s and 140 MB. Test:
  `tests/chart/meter-replays-scale.test.ts` counts reads of the bar's
  slots through a `Proxy` (64 meters: 136,001 reads before, 10,001 after,
  as many as for one meter).
- **What is left.** A melody's onsets and the syllables on its notes are
  still timed once per meter: their values differ in each, and the
  syllables are kept in the parse.
- **And the reading itself was kept once for every singer.** Found by
  Vercel's Security Review on the pull request, after two rounds of our
  own review had not looked there: `sharesOf` made a record for every
  slot, each voice kept its own reading of every bar it played
  (`carriedOf`), and the voices of a parse all live until its last stream
  has played. 1,000 singing parts over one tutti bar of 8,000 chords
  (65 KB) held eight million records: 744 MB at its peak where main took
  124 MB, since main kept only what the bar's notes gave, which was
  nothing. Three changes: a bar's shares are its slots in one array, with
  a second array of shares only when it has a group (`Shared`); a bar
  with no note and no syllable keeps nothing for its words
  (`carriedBy`), so each singer's own copy of a `%` costs nothing either;
  and the voices of one parse share what a bar gives them (`voicesFor`).
  The same chart now peaks at 102 MB and parses in 0.6 s (main: 5.1 s);
  400 singers over 5,000 notes and a `%` peak at 189 MB (main 179 MB,
  300 MB before the change). The lesson is the one the renderer's kept
  text taught the same day: a cache made to save time is memory held for
  as long as its owner lives, so count the owners. Test:
  `tests/chart/singers-shared-bar.test.ts`: what a reading keeps, looked
  at (`carriedBy`, `sharesOf`), and twenty voices' readings of one bar
  counted through a `Proxy` (once, not twenty times). Its first version
  counted the heap's live objects after a collection (`bun:jsc`), which
  showed the fault clearly (39,805 more objects for 2,000 more chords)
  and then failed 12 runs of 30 in review with nothing wrong: what a
  collection leaves depends on what ran before it. Measure memory to
  find a fault; hold the fix with something that counts.
- **The verses, the same family, refused.** A sung verse is placed again
  for every meter and hold state its bar plays in, and the parse keeps
  every placing: a 100,000-syllable verse replayed in 128 meters (202 KB)
  kept 12.9 million syllables, 1.3 GB; opening with `/`, 25.7 million and
  2.3 GB. Plays that place a verse alike already shared one array (a
  `x 2000` repeat holds 200 million played syllables in 19 MB), and a
  syllable's own `syllable` object is already the written one; what
  differs between meters is each `PlayedSyllable`'s `at`, so the parse
  really holds plays times syllables distinct values. Expansion now stops
  at `MAX_PLACED_SYLLABLES` (1,000,000, shared between streams like the bar
  cap), charged where a placing is made: `writtenIn` charges a bar's
  notes' syllables before it places them in a new meter, and `choose`
  charges a row's cells not yet read in this meter and hold, a syllable
  for each lyric slot, before it reads any; a refusal leaves the bar
  unsung and unplayed (`Sing` places first and returns the singing). A
  first version asked a dry run (`Sing.placing`) what a bar would place
  and charged only what that play sang: review found the notes placed
  under a replay with its own row (which they do not sing under) made
  uncounted, and a bare replay in the same meter then sang them for
  nothing (5.2 million kept from 250 KB, 1.44 s, 491 MB, no diagnostic).
  What is charged is now at least what is made, by construction: the
  notes exactly, a cell at most one syllable per slot (`onBeats` returns
  at most one per slot). The tests hold it: `PLACED` counts every
  placing as it is made, and at the stop it is at most the budget.
  Surprise: a hold state is part of the key, so the budget sees a `/` row
  twice per meter, as the memory did. Test:
  `tests/chart/placed-syllables.test.ts` (the exact error, the bypasses,
  shared placings counted once, parts sharing the budget, nothing made
  past it).
- **And a melody under a row searched every onset for every syllable.**
  `onBeats` asked `onsets.some(near)` for each syllable: 12,500 notes
  under 25,000 syllables cost 0.8 s per meter (97 s for 124 meters, a
  verse no pass sings; three verses, 20 s in five). Both lists only grow,
  so `startsNote` walks them together: an onset at least the tolerance
  below one syllable is below every later one, and the first that is not
  is the only candidate. Its answers were compared with the search over
  24.6 million syllables from `slotTimes` in all 128 meters (7,242 of
  them near an onset without equalling it): no difference. Test:
  `tests/chart/onsets-scale.test.ts` (onset reads through a `Proxy`:
  6,001,000 searched, under 12,000 walked). Why a verse no pass sings is
  read in every meter at all: its warning names the first syllable that
  misses a note, and the tolerance is absolute, so a gap under it in
  1/16 is 256 times as wide in 32/2: 8,000 syllables over 8,001
  notes warn of "s1" in 32/2 and also of "s2" in 1/16. Reading it once
  would drop a warning, so it is read in each meter, now in linear time,
  and kept in none (the same test holds the two warnings). Left: each
  cell's walk starts at its bar's first onset, so many verses under one
  long bar still cost verses times notes in each meter: 2,400 verses
  `/ a` under 12,500 notes in 124 meters (101 KB) take about 3 s (7.3 s
  before), 6,000 under 31,000 (251 KB) 16 s. Starting each cell's walk
  by a binary search would remove it.

### A tutti bar's parts were compared as text on every play (2026-12-16, `@barmark/render`)

- **The symptom.** A chart of two parts whose long bar is repeated many
  times, `Gtr |: +C×n :| xR` with `Pno.RH` and `Pno.LH` alike, drew
  slowly with no refusal: n = 1,500, R = 3,333 (21 KB) took 4.4 to 9.7 s
  in `renderChartUnwrapped` beyond the parse (an idle machine and a busy
  one); n = 4,000, R = 2,500 (56 KB) 15 to 25 s; n = 15,000 (210 KB)
  through `renderScoreHtml` was still running at 120 s. Both budgets
  (`MAX_LAID`, `MAX_DRAWN`) count what is laid out and drawn, and the cost
  was before either: the HTML was small.
- **The cause.** `playedApart` in `model.ts`, run by `barsByLine` for
  each line of each played bar before the layout, ran `JSON.stringify`
  over the slots of every part sharing that line, to see whether a tutti
  bar's parts play it differently (`%` or `/` on a tutti line, grammar
  7.4). A CPU profile put 96% of the call in it (95% in `stringify`
  itself): slots × plays × lines, although the parser gives a bar played
  again the same `slots` arrays each time, and a part on its own line has
  nothing to compare.
- **The fix.** Each part's array is compared with the line's first
  (`alike`): slot by slot by identity first, then, only if that differs,
  as text, as before, so arrays with equal content stay alike and every
  drawing is byte-identical. Each pair's answer is kept, a boolean, for
  the one `barsByLine` call, so a bar played again is not read again.
  A tutti `%` gives each part its own array holding the same slot
  objects, so it is settled with no text at all.
- **What surprised us.** The first version kept each array's text for
  the whole call. A tutti `%` after a tutti bar makes one array per part
  per copied bar, so the kept text was parts × copied bars × slots, about
  320 bytes a `C`: 100 parts and 50 `| D×2,480 | % |` systems (250 KB) went
  past 4 GB, where main, which freed each bar's text, peaked at 1 GB. Now
  nothing but booleans is kept, one per pair of arrays compared, at most
  one per part share the parse holds; text is written only for a pair
  whose slots are different objects with equal content (parts that wrote
  the same chords separately, then a tutti `%`), two arrays at a time and
  once per pair, since successive `%` and every replay share their arrays.
- **Figures on the final commit** (two runs each, a busy machine). The
  three charts above: 0.1 to 0.2 s, 0.3 s and 0.7 s (96 to 225 MB). The
  100-part `%` chart: at 102 KB 2.8 to 3.3 s and 244 to 252 MB (main
  9.0 s, 431 MB), at 250 KB 6.4 to 8.3 s and 478 to 505 MB (main 23.8 s,
  1.0 GB). 8,000 parts on their own lines, one bar each (300 KB): 5.0 to
  5.3 s and about 200 MB, main 5.2 s and 205 MB.
- **Tests and checks.** `packages/render/tests/played-apart.test.ts`
  counts the characters `JSON.stringify` writes in the layout: none for
  parts on their own lines (10.4 million on main) or for tutti `%` copies
  in 40 parts (64,402 with the slot-by-slot walk undone), and the same for
  50 and 100 plays of a tutti bar played apart (3.3 and 6.6 million on
  main). No public entry takes a parse, so the slots' own reads are not
  counted. Byte-identical to main over the fixtures, `examples/` and
  6,000 generated charts under four to six option sets each (1,135 with a
  tutti bar played apart, 237 with arrays of equal content that are
  different objects on one line); the old and new decision agree on
  2,000,000 hand-built bars (null and missing parts and slots, holes,
  `NaN`, key order, `toJSON`). The element grew 105 bytes gzipped.
- **What remained.** The 100-part `%` chart is still parts × slots, in
  the parse: about 71% of the call is barmark's `expand`
  (`checkPushes`, `slotTimes`, `memberShares`, once per part and slot of
  each bar), the rest drawing. The renderer itself reads each part's copy
  once, slot by slot, as the parser made it. Every other neighbour (one
  part, three lines a part, tutti `%` and `/`, a heading replay, `%`
  bars, lyric rows, diagrams, `renderScoreHtml`) ran 4,000 slots × 2,500
  plays in under 0.4 s.

### Helpers still read every played bar's slots after the parse shared them (2026-12-16, `barmark`, `@barmark/score`)

- **The symptom.** Once every `%` after one written bar shared one
  `slots` array, one bar of 30,000 chords then 10,000 `%` (100 KB)
  parsed in 0.4 s, but `pedalStates(parse.bars)` then took 6.5 to 8 s and
  3.4 GB, and `scoreCost(parse)` 7 to 18 s.
- **The cause.** Both walked every played bar's every slot: 300 million
  reads for 10,000 bars sharing one array. In `pedalStates` that walk is
  the whole call, and its 300 million booleans (one new row per bar) the
  memory. The parser's own pedal walk (`pedalWarnings`) was already
  cached per slots array; the exported one was not.
- **The fix.** `pedalStates` (`packages/barmark/src/chart/pedal.ts`)
  keeps, per slots array (a `WeakMap`), the row and the state at its end
  for each way in: from up, from down, and tacet. A bar's row depends on
  nothing else (its parts and words are not read). So a row is read once
  per array and way in, and bars that share both share the row: under
  10 ms on the same chart. Test: `tests/chart/pedal-shared.test.ts`
  counts reads of a shared array through a `Proxy` (7,992 undone, at
  most 16 fixed) and checks the rows' identities. `costUpTo`
  (`packages/score/src/engrave.ts`) sums each slots array, each bar's
  words and each lyric line's syllables once (`summedOnce`, a `WeakMap`
  per kind): a played bar shares all three with its written bar, and each
  sum depends only on the array and on `esc`, which is pure. 7 to 18 s
  became 32 ms; the same bar under a repeated lyric row, about 10 s to 34 ms.
  Test: `packages/score/tests/cost-shared.test.ts`, the same counting
  (8,000 reads undone, 16 fixed; each of the three caches undone alone
  fails its own case).
- **What surprised us.** The written bar and the `%` bars after it do
  not share one array (each `%` shares the first `%`'s copy), so a test
  that assumed bar 1's array was everyone's failed for the wrong reason
  first. And a tacet bar needs its own key even though no parse gives a
  tacet bar and a playing bar one array: `@barmark/midi`'s part view
  gives every tacet bar one stand-in array, and a caller could do the
  same with a playing bar's.

### Passes written out copied, and replays searched, everything written before them (2026-12-16, `@barmark/musicxml`)

- **The symptom.** A 1.3 MB chart of 6,000 sections `## Bi x2` holding
  `| C | x2`, after a D.C. al Coda over 300,000 bars no pass plays, spent
  about 4 s of the export's own time (beside a 4 s parse) on main, now
  under 1 s; a 405 KB chart replaying one section 9,000 times after
  60,000 one-bar lines no pass plays took 46 to 69 s, now under 6 s.
- **The cause.** Measured with `bun --cpu-prof-md`. Written-out passes
  (`rewrite` in `measures.ts`): `w.out.slice(from)` and
  `w.out.slice(0, from)` per section or bracket, the second only so
  `hangUnplayed` could `findLast` in it: about 80% of the export's own
  time; `occurrenceAt`'s `sections.find` per heading, about 7%. A bracket
  also sliced its section's played bars to the section's end
  (`occurrenceFrom`) before taking its own few. Replays: `needsPlayOrder`
  ran `w.out.some` over every measure written (about 59% of that export's
  own time), and `replayRepeats` ran `find` and two `findIndex` over
  every line (about 22%).
- **The fix.** `hangUnplayed` walks `w.out` by index, back from `from` only
  to the last played measure (bars no pass plays since it, which the next
  pass written out stops, so each is crossed at most twice); occurrences
  are indexed by heading line once; brackets slice only the bars they
  play; the walk counts, by written number, the measures in `out` with a
  Fine or To Coda (`endMark`; `rewrite` takes cut measures back out,
  which keeps the count true but changes no output today), and a
  replay asks only about its own bars; each heading's index in the lines
  and each replayed section's repeats are read once. Test:
  `tests/written-out-walk-scale.test.ts`: the walks over the parse's
  bars, sections and lines are counted read by read through a `Proxy`
  (exact, and quick); the two over the measures being written are timed.
  Timing alone held the cheap walks loosely: a copy costs about 1.4 ns a
  measure against about 1.6 µs to write one, and the play limit keeps
  their product small. Output byte-identical to main
  over the corpus, every package's `.chart.md` and 3,000 generated charts.
- **Not changed.** A chart of 300,000 bars no pass plays with no written-out
  pass writes all of them: 232 MB of MusicXML in about 22 s and 3 GB. That
  is linear, and the bars a chart writes once are not counted by
  `MAX_WRITTEN_OUT` by design; `maxLength` is the bound for it.
- **What surprised us.** The brief's shape was the milder one: the
  replay's search, two lines from the one it named, cost ten times as
  much on a third of the file.

### A `%` copied its bar, and every cache keyed on the copy missed (2026-12-16, `barmark`)

- **The symptom.** One bar of 20,000 chords then 5,000 `%` bars (60 KB)
  parsed in about 20 s with a 2 GB peak; with 2,000 `%` after a bar of
  20,000 groups or melody notes with syllables, 45 to 53 s and 4 GB.
- **The cause.** `simile` in `expand.ts` made each `%` its own
  `slots.map(unsung)`. The copying was the small part (about 3% of the
  time in a profile). The rest came from three per-written-bar caches,
  each keyed on the slots array's identity so that a bar a repeat plays
  again is read once: the pushes (`perWritten(pushesIn)`, 44%), the words
  (`writtenBar` in `verses.ts`, which times every slot for its
  syllables, 40%) and the pedal (`effects` in `pedal.ts`, 10%). A new
  array per `%` missed all three, so each `%` bar read every slot again.
- **The fix.** The bar a `%` copies keeps its copy (`previous.copy`),
  made the first time a `%` follows it: every `%` after one written bar
  shares one array, so the caches hit as they do for repeated bars. The
  60 KB chart takes 0.3 to 0.5 s and about 110 MB; the parse is
  deep-equal to before (a differential against main over the examples,
  the packages' chart fixtures, 2,242 chart strings from the tests and
  1,800 generated charts). The `%` bars' `slots` are now shared, as
  repeated bars' already were: no package changes a played bar's slots
  in place.
- **What surprised us.** The line the report pointed at was 3% of the
  cost: an identity-keyed cache is only as good as the identities it is
  given, and a copy made for correctness silently opted out of three of
  them. Where it lives: `packages/barmark/src/chart/expand.ts`,
  `packages/barmark/tests/chart/simile-scale.test.ts`. The render bundle's
  size limit grew 11 bytes (`packages/render/tests/size.test.ts`).

### The renderer drew every replay in full, with no bound on what it wrote (2026-12-12, `@barmark/render`)

- **The symptom.** The rest of findings 34/33. Text a chart holds once
  (words, syllables, marks, text lines, part names, error lines, plain
  chords) was laid out and drawn again on every replay, repeat and `%`:
  5,000 chords replayed 2,000 times (20 KB) wrote 471 million characters
  in 22 s; 5,000 text lines replayed 5,000 times (35 KB) took 4 GB, and
  10,000 × 9,999 (70 KB) had not finished after two minutes. Separately,
  `layoutChart` threw a stack `RangeError` on a chart of 800,000 lines.
- **The cause.** What the renderer writes is what the chart plays times
  what each bar draws, and the model is built the same way: a replay lays
  its section's lines out again (`layoutReplay`), so lines times replays
  is built before anything could count it. The overflow was a section's
  every item spread into `Math.max` (`blockOf`; also `fitOf`, `gutterOf`,
  `systemCells` and the element's `inlineChartText`).
- **A first fix predicted the markup from the model, and was wrong.** It
  counted an upper bound per kind of thing before drawing (a charge per
  row, cell, slot, chord and verse, six per character of text), loose by
  three times, about 670 bytes of the bundle, and run on a model already
  built in full: review found the 70 KB chart above still ran out of 4 GB
  inside `layoutChart`. Two measured budgets replaced it.
- **The fix.** `layoutChart` weighs each section as it is laid out
  (`weightOf`: items, cells, slots, a cell's verse lines and the
  characters of text they hold, no constant per kind) and stops past
  `MAX_LAID`, 4,000,000, with `tooLarge: true` and no blocks or diagrams.
  The renderer counts each section's, line's, bar's, slot's and chord
  notes' markup as it draws it (`drawn` in `html.ts`: a piece's length is
  counted, then replaced by the whole it is part of; a sentinel thrown and
  caught in `drawnWithin`), and
  stops past `MAX_DRAWN`, 60,000,000; the whole string is checked once
  more, so the header, diagram strip and diagnostics count too. Past
  either, the title and one message are drawn. The spreads are `most`
  (a `reduce`).
- **Review found two more, both a count the chart sets that nothing
  counted.** A row's filler beside a wider row (`<span class="bm-empty">`,
  `.repeat(columns - cells)`): 8,400 bars on one line then 5,600 lines of
  one bar (67 KB) threw "Out of memory" out of `renderChart`, as on main;
  4,000 × 8,000 was refused only by the final check, after 1.2 s and
  1.7 GB. The room is now checked before the copies are made: 0.7 s and
  190 MB, refused. And syllables: a replay placed its section's syllables
  again (`onBeats` and `underSlots` in `verses.ts`: a step array per beat
  holding every syllable, about 100 arrays and N references a replay, by
  `heapStats`), which the weight, counting verse lines, did not see:
  16,000 syllables replayed 9,999 times (96 KB) took 4.0 s and 2.4 GB in
  `layoutChart`. A replay now shares the placing (`placedOnce`, keyed on
  the slots and the parser's syllables, as replays share slots): 0.2 s and
  110 MB, the same at 40,000. The other counts the chart sets are bounded:
  an accidental's `.repeat` by the chord's written flats, the beat steps
  by 96, every `join` by items the weight counts.
- **A third review, and Vercel's review of the pull request, found a line
  built whole before it was counted.** Counted per line, one line of a
  note set of 1,000 notes then 5,000 `%` (23 KB) was refused after 4.0 s
  and 839 MB, 3,000 and 9,000 (45 KB) after 17.5 s and 4.0 GB. Each bar,
  each slot and each chord's notes is now counted as it is made: 0.8 s and
  160 MB, 0.95 s and 170 MB. What is still built before it is counted is
  one slot (a note set's notes, as long as the token written) and one
  bar's spoken text (its label and its chord notes said, about ten
  characters a slot). One bar of 450,000 slots (879 KB) is refused in
  8.4 s and 1.05 GB, 9,999 bars of 45 slots (918 KB) in 6.5 s and 905 MB,
  most of it the parse and layout of the input (3.9 s, 740 MB).
- **Two key parts of the shared placing were found untested.** The bar's
  length must be in it: a section replayed in 6/8 and then 2/4 places its
  syllables apart (the reviewer's generator, 114 differences without it);
  now pinned by a test. Whether a singer's melody is left out was in it
  and could not matter: a verse's syllables are one singer's on one written
  bar, left out the same way on every replay in one layout. It is gone.
- **The values, measured.** The parser's bar limit comes before the
  model's: at it 15 parts weigh 1.0 million, 25 parts 1.2 million, a part
  with words and two verses 72,000. Each kind of line replayed to about
  95 KB (rows, systems, lyric rows and syllables, sung rows, words, text,
  errors, directives, tempo changes, headings, repeats, endings, `%`) lays
  out in at most 0.34 s and 260 MB. With every option on, the costliest
  found under 100 KB, each as on main: 1,000 lines of `中` replayed 1,600
  times (12 KB), drawn just under `MAX_DRAWN` in 0.7 s and 630 MB, since
  text outside Latin-1 makes the whole string two bytes a character
  (120 MB for 60 million characters, before the pieces it was joined
  from); `key: C`, `x`, `key: D`, `x` 300 times replayed 600 times
  (8 KB), 0.6 s and 530 MB; 1,000 lines of `x` replayed 1,600 times
  (10 KB), 0.6 s and 470 MB (Node 22: 0.9 s, 300 MB); 5,000 `key:` lines
  replayed 9,999 times (83 KB), refused in 0.7 s and 360 MB. A
  `MAX_DRAWN` of 50,000,000 would bring the first to about 530 MB
  (estimated in proportion); it would refuse 15 parts past about 1,870
  bars with every option on (2,240 now, scaled). Proposed, not made. Larger, as on main: 8,400 written rows of four bars (599 KB) in
  3.6 s and 630 MB (Node 22: 2.9 s, 460 MB). The largest
  ordinary charts that draw: 10,000 bars of four chords with words and
  two verses (26 million characters with every option); 15 parts of about
  7,500 bars (2,200 with every option on). That 15-part chart takes
  8.6 s and 1.1 GB, as on main, of which the parse of its 2.15 MB is
  6.3 s and 0.8 GB: lowering `MAX_DRAWN` would refuse it after the same
  parse, so 60,000,000 stays. So do 665,000 empty replays (3.3 MB, 1.3 GB
  in the parse and layout, as on main): linear in the input, which these
  budgets do not bound.
- **What surprised us.** That a budget counted "before anything is
  drawn" still let the model be built: the costly part of lines times
  replays was the layout, not the markup. And that the exact count is
  smaller in the bundle than the prediction (645 bytes gzipped over
  60,841 with every count, the filler check and shared syllables,
  against 892) and
  needs no proof that it bounds anything.
- **The message was invisible.** Drawn as an error line with an empty
  source, it showed an empty box, with the text only in a tooltip and
  spoken; `<barmark-chart>`'s "Could not load" message had the same box.
  It is now the line's text, spoken once. `@barmark/score`'s own copy
  (`gridError` in `shell.ts`, for a chart it could not load) still draws
  the empty box: queued.

### MusicXML: text over unplayed bars, verses times bars, and spreads (2026-12-12, `@barmark/musicxml`)

- **The symptoms.** Export: a chart whose jump puts it in play order,
  with 100,000 text lines over bars no pass plays (1.5 MB), took 14 s
  in `exportMusicXml` and 1.5 GB. Import: 2,000 verses each sung once
  in a 2,000-bar replay (1 MB) ran past 120 s; the same in a 1,200-bar
  first ending (330 KB), 15 s and 3.3 GB. A row of 700 endings each
  `1-999`, one syllable of 700,000 elided parts (1.4 MB) and a note with
  700,000 lyrics (20 MB) each gave "importer bug: Maximum call stack
  size exceeded".
- **The causes and fixes.** (1) `hangUnplayed` (`src/measures.ts`)
  copied everything hung on an anchor for each unplayed bar; `hang` adds
  to one array: 2.8 s and 790 MB, writing the text once. (2) A system's
  or replay's rows give every verse a cell in every bar, so the chart
  itself is verses times bars: it can't be sparse without changing
  ordinary charts. The rows now share one budget, `lyricCellsFor` in
  `import/write.ts`, charged before a row is built (`fitting` in
  `import/verses.ts`); past it the lowest verses that fit are kept and
  the self-check is told which were left out (one number a bar,
  `keptTo`). The shapes above now take at most 1.2 s and 290 MB, the
  costliest file found under the bound 1.1 s and 260 MB at 1 MB, 3.0 s
  and 532 MB at 3.5 MB (in step with its size). (3) `Math.max(...)` and
  `push(...)` of file-sized lists: `pushAll` and `most` (`src/arrays.ts`).
- **A bound above the parser's is not one.** The first bound was the
  parser's work for one part, 100,000. But the parser gives each stream
  (a part, or each line of one) `workFor(streams)`, and a singer with
  chords and a melody is two; bars and passes are charged from the same
  budget. A file under that bound (250 verses over 400 bars) still ended
  in "expansion stopped". The bound is now six of each bar's ten units
  for the streams the chart writes, four left for the bar and its
  passes, and a test holds it to the parser's own `workFor`. The
  at-bound test had hidden this: `expect(x).not.toContain(
  expect.stringContaining(…))` passes in Bun even when the string is
  there. Assert the whole `diagnostics` instead.
- **The parser charges plays, not cells.** The second bound still let a
  replay followed by a D.C. through: the return sings the replay again,
  and the singer's notes once more, so barmark charged twice what the
  import had. Each system's rows are now charged for every later play of
  their bars and each replay's for every play, read from the file's own
  play order (`playCounts`, `import/order.ts`): exact for the shapes
  tried, but for the four units a bar the bound keeps for bars and
  passes. One undercount is known and queued: `playCounts` follows a
  jump the import then leaves out (a D.S. before its segno), so the
  counted repeats after it are charged one pass where barmark plays
  them all (charged 48, barmark 72, in 1 of the reviewer's 6,600
  files); the reserve absorbed it at scale. Count the plays from the
  measures without the dropped marks. The counts first rode on each `BarInfo`, which made a
  section's bars differ from its replay's, so a chart with a D.C. wrote
  the replay out in full: the reviewer's differential caught it, ours
  never generated a lyric staff with a D.C. and a replay. They now live
  beside the bars (`Structure.plays`). And a measure written twice (bars
  written out in played order) needs its rows' cut keyed by the written
  bar, not the measure.
- **A fallback that cost more than what it replaced.** A replay that sings
  other words and found the budget spent fell back to its section's rows,
  and was charged the section's verses for it: reread from the section
  for every such replay (a 6 MB file, 50,000 verses replayed 4,000 times,
  went from 3.9 s to 11.1 s), and charged after the section's rows were
  written, so it could only overdraw: 20,000 verses replayed 100 times
  (1.5 MB), which main imported clean, ended in "expansion stopped". The
  fallback was meant to cost nothing and cost the most of anything on
  the page. Now a first pass over the sections settles every replay
  before a row is written (`settleReplays`, `import/write.ts`): one that
  sings its section's words adds its plays to the section's bars, so
  the section is cut to pay for it; one that sings other words sets
  aside its lowest verse and always keeps it. That file now takes 0.9 s,
  its 100 replays keep their rows and the section is cut with a warning.
  A test counts the members of every Set and Map an import iterates, so
  a per-replay reread of a Set or Map fails it whatever its speed; a
  second counts the characters `JSON.stringify` writes, which holds the
  kept words key (`singsOther`'s `known`: without it, 2.1 s became 10 s).
  The guarantee is three units a bar for bars and passes, not four: a
  system's notes are charged as written, not set aside, so 30,000
  verses then a fermata bar replayed 4,000 times still ends in an
  importer bug (as on main; the fourth review's finding).
- **Our own fix was quadratic.** The first `fitting` marked each left-out
  verse in each bar, verses times bars again (2.5 of 4 s in the
  profile); a bar now keeps the highest verse kept.
- **Still open.** The export's `rewrite` slices `w.out` per written-out
  section; `withLines` memory is voices times measures; the parser's
  expansion cap surfaces as "importer bug: expansion stopped".

### A rehearsal mark's suggestion searched its words per token, and an unsung verse was kept per meter (2026-12-12, `barmark`)

- **The symptom.** Two denial-of-service findings. A cell of a mark,
  100,000 chords and their words (`| @A C "w" C "w" … |`, 600 KB) took
  15.6 s to report that words don't go on a mark. A repeated bar with a
  200,000-syllable verse 3 no pass sings, its section replayed in 128
  meters (402 KB), took 3.4 s and 2.4 GB.
- **The cause.** `withWords` (`src/chart/barLine.ts`), which writes the
  error's suggestion, filtered all the cell's words for each token. And
  `checkRows` (`src/chart/verses.ts`) read every row over a bar the
  first time it played in a meter, for its warnings, and kept each read
  in the bar's per-meter cache, sung or not: the unsung verse's
  syllables were kept once per meter, 25.6 million of them.
- **The fix.** The words are grouped by place once (0.15 s for the same
  cell). `checkRows` now runs after the pass has read the verses it
  sings, which are kept; it reads the other rows only when a voice's
  notes can make one warn (a syllable where no note starts), and keeps
  none of them: 0.05 s and 87 MB. With a voice part singing that bar the
  check still runs in each meter, as the warnings need: 2.9 s and 265 MB.
  Diagnostics are sorted by line, so moving the check after the reads
  moves no warning. Tests: `rehearsal-scale.test.ts` and
  `unsung-scale.test.ts`; a differential of the whole parse and the
  printed text over the repository's 61 charts and 800 generated ones
  (words, marks, several verses, replays in other meters, `%`, voice
  parts) was identical to main, and so was the reviewer's over 49,119.
- **A regression the review caught.** The first version checked before
  the pass sang and kept nothing it checked, so a verse a voice sings
  was read twice in each meter: verse 1 of 200,000 syllables under
  `V | {C4} |` in 128 meters went from 3.4 s on main to 6.6 s. Checking
  after the pass reads its verses brings it to 3.2 s (main 3.3 s in the same run). A test
  holds the voiced read to the plain one's time.
- **The size budget.** `@barmark/render`'s element bundles the parser
  and was exactly at its gzipped budget (60,632 bytes) on main. The
  first version of these fixes added 128 bytes and failed
  `packages/render/tests/size.test.ts`; written more tightly (the check
  after the pass's reads, words and tokens pushed into one array per
  place) the element is 60,628 bytes. A parser fix can fail the renderer's size test: run it.
- **What is left, and was not a defect.** A verse that passes do sing
  is the parse's output, and it costs its syllables once for every meter
  it is played in and, for a row that opens with `/`, once more for each
  thing it can begin holding (a syllable, a breath): up to 128 meters (n
  1 to 32 over 2, 4, 8, 16) times two, 256 times its length, not 128.
  The same 200,000 syllables sung as verse 1 in 128 meters take 3.3 s
  and 2.5 GB; `lyrics: | / a_a_… |` replayed after a `--` row and after
  itself in each meter gives 25.7 million syllables from 205 KB (2.5 GB,
  3.4 s), and 405 KB takes 10 s and peaks at 4.1 GB, on main as here. Nothing bounds
  it; a budget on played syllables would be a new refusal, Kevin's to
  decide. And one bar of 500,000 `C`
  slots (1 MB) parses in 4.6 s, peak 773 MB: linear (8.5 to 10.5 µs a
  slot from 50,000 to 500,000), about 670 bytes a slot kept in the
  result. A profile puts 72% of the time in parsing each slot's chord
  afresh (`parseChord`: symbol, intervals, Harte label, canonical text),
  5% in playing it; what is kept is each slot's `ChordRecord`, which the
  result returns. Bounding slots in a bar would be a grammar question.

### The renderer redrew an unreadable token or an error line in full, and reread a replay's line once a replay (2026-12-12, `@barmark/render`)

- **The symptom.** Three denial-of-service findings. An unreadable token of
  100,000 characters followed by 5,000 `| % |` bars (130 KB) rendered a
  billion characters of HTML in 1.1 s and 2.5 GB. With guitar diagrams, a
  bar of 100,000 chords replayed 2,000 times took 118 s. With played
  numbers, 10,000 sections over 80,000 rows took 4.7 s in `layoutChart`,
  and any section replayed laid out in time that grew with the square of
  its replays (4,000 replays with words: 1.4 s).
- **The cause.** A `%` or a replay draws its slots again, and the slot of
  an unreadable token carries the author's whole text: the bar, its
  tooltip and its spoken name each wrote it out once a copy; a line with
  an error, drawn as written, was written out whole on every replay. The
  diagram strip built a candidate for every chord of every replayed bar
  before it looked at the chords it had seen. `heardOn` filtered every
  section for every row, and `playedOn`, `cellBars` and `layoutGroup`
  read every bar of a line (or every section) once a replay.
- **The fix.** `shorten` (`src/speech.ts`) cuts a text past a fixed length
  and adds "…", never inside a surrogate pair or between a letter and its
  marks. An unreadable slot's text is cut at 64, its message at 256, a
  line drawn as written and its messages together at 1,024 (the longest
  bar line in the repository is 287 characters). Each cut is a slice of
  the start, so what a copy adds to the output is bounded by construction,
  whatever the text holds. A first version recognised the token inside
  the message to keep the message's reason; a note set with a syllable, a
  voicing or a push mark slipped past it (a billion characters again), and
  its memo of the last message missed a bar of two tokens (12 s), so it
  went. The model keeps every text whole. `chartDiagrams` skips a bar
  whose slots array it has read on a line of the same kind: a replay or a
  repeat hands it the same array, a written `%` a new one, so a `%` is
  still read each time (20,000 chords then 5,000 `| % |`: over 30 s, as on
  main; its root is the parser copying the bar per `%`). In
  `src/model.ts` sections are indexed by heading line once, a line's bars
  (in play order, so sorted by index) are found by binary search, and a
  line's first bar per written number is worked out once. The 130 KB
  chart now writes 2.7 MB in 0.2 s; an error line of 125,000 characters
  replayed 5,000 times, which ran out of 4 GB, writes 19 MB in 0.3 s; the
  diagram chart takes 1.1 s, the sections chart 2.1 s, the replays 0.1 s,
  most of each the parse (`layoutChart` reads the chart itself). Two of
  the repairs cost a timing test nothing it could see beside the parse,
  so a test counts the elements `find` and `filter` read instead.
- **Not fixed: 34/33 is only partly closed.** Words on a bar, lyric
  syllables, rehearsal marks, text lines, `###` notes and part names are
  music or the writer's own text, drawn whole on every played bar or
  system, so a 125 KB chart can still ask for a gigabyte of HTML through
  them (4,000 to 8,000 times its size). Shortening them is not the fix; a
  budget for the renderer's whole output is, in a round of its own. The
  same budget is what bounds the number of copies, which this round does
  not: 100 error lines of 1,100 characters replayed 5,000 times (136 KB)
  still run out of 4 GB, 2,000 short error lines replayed 2,000 times
  (34 KB) write 726 million characters, 1,900 unreadable tokens of 65
  then 2,000 `| % |` (137 KB) 670 million, and 5,000 plain chords
  replayed 2,000 times (20 KB) 471 million in 22 s, each as on main.
- **The bundle.** The element's had no headroom: this round re-anchors it
  once, from 60,632 to 60,841 bytes gzipped (209 more).

### Lyric rows padded to a wide cell or a wide bar line printed a hundred times the file's text (2026-12-12, `@barmark/midi`)

- **The symptom.** Findings 23 and 24. A 4.1 MB MIDI file, 100 verses
  at tick 0 of one bar and then 20,000 lyric events of 200 characters in
  verse 1, imported as a chart of 404,000,000 characters in 1.3 s and
  1.4 GB; 75,000 events (15 MB) ran past 120 s. The review of the first
  fix found the same padding from the other side: 100 one-letter verses
  under 200 bar lines of busy 32/2 bars (1.8 MB) printed 111,000,000
  characters (12 s, 1.5 GB), and with chords on every slot (4.1 MB)
  197,000,000. And 400,000 to 700,000 syllables in one bar overflowed
  the stack (`not-midi: internal error`).
- **The cause.** Two factors multiplied. Syllables of one verse on one
  slot are joined as an elision, with no bound on how many (an event's
  text is cut at 200, so a cell is wide by count, not length); and
  `printChart` pads every row under a bar line, and the bar line, to the
  wider of the bar line's cells and the rows' cells. The existing bounds
  (100 verses at a tick, 20,000 rows) count rows, not their width. The
  first fix's estimate counted the lyric cells only, so wide bar lines
  under one-letter rows went past it untouched: an estimate that is not
  an upper bound is no bound. On a plain chart, `printChart` of one
  4,000,000-character cell beside 99 short rows writes 404,000,000
  characters (0.38 s, 980 MB), parsing that again takes 1.0 s (1.3 GB),
  and `parseChart` of the input alone 0.01 s. The stack overflow was
  `Math.max(0, ...offsets)` in `slotsFor`.
- **The fix.** `withinChars` in `packages/midi/src/import/lyrics.ts`
  counts an upper bound on what the kept rows and their bar lines will
  print: per line, the widest label (`lyrics 100:`), a space and a
  newline, the bar line as printed alone, and each bar's widest kept
  cell (the printer widens a column only as far as a row's cell needs,
  and a row is never longer than its bar line). Any verse that would
  take the total past 10,000,000 is left out (`lyrics-dropped`). Over
  400 generated files (143 line reading, 257 chord reading, wide and
  narrow bars, verses skipping lines) the printed length never passed
  the estimate: estimate over actual 1.002 to 1.84, median 1.25. A
  300-bar song of 100 verses with 200 characters a bar counts 6,270,000
  against 6,230,000 printed and keeps everything. The spreads became
  loops (`src/import/extremes.ts` for `Math.max`/`Math.min` in the chord
  reading, plain loops for `push`).
- **What it does not bound.** Bar lines with no rows under them: the
  note and event limits do (the busiest measured, 1,950,000 characters
  in 7 s and 1.3 GB, on main too). Nor the time to read a busy note
  line: with lyrics such a file still takes 9.6 to 14.7 s, about twice
  its time without, because the lyric pass parses the chart again.
- **The surprise.** The first fix's tests all used narrow bar lines,
  so they could not see the factor it left out. Also, when the chart
  under the rows has an error of its own, the self-check drops a verse
  and prints again, up to 100 times: a test chart with an invalid chord
  took 63 s that way.

### The score's size check read shared text once a bar (2026-12-12, `@barmark/score`)

- **The symptom.** Three denial-of-service findings (Vercel's 29, 30 and
  32). A one-bar chart with a 100 KB heading of `&`, or 100 KB of words,
  replayed past the parser's 10,000-bar stop took 20 s in `scoreCost`
  (104 to 131 MB) before `engraveChart` refused it; a 1 MB heading passed 120 s.
  The check meant to make a refusal cheap was the expensive part, and it
  runs before the export, so the export's own work budget never came into
  it. Our own probe found a third shape the findings did not name: a sung
  syllable of two long parts (`aaa~bbb`), 21.7 s at 100 KB.
- **The cause.** `escaped` matched a global regular expression over the
  text each time it was asked, and every played bar of a replay shares its
  heading, words and syllables with the others, so a text of L characters
  played to N bars was read L times N (and the match built an array of
  every `&`). A syllable's parts were joined first, a new string each bar,
  so even a cache keyed by the string would have read it again to hash it.
- **The fix** (`packages/score/src/engrave.ts`). The escaped length is
  counted with a loop (no match array), and text of 64 characters or more
  is remembered for the rest of the count, keyed by the string; a
  syllable is the sum of its parts, never joined. `engraveChart` counts
  with `costUpTo(parse, maxCost)`, which stops at the first bar past the
  limit: every bar adds at least the characters it reads, so a refusal
  reads about `maxCost` characters at most. `scoreCost` itself still
  counts to the end. A differential against main over the repository's 75
  charts, 30 generator shapes at sizes under and over the limit, and 600
  generated charts (two seeds; long headings, words, `~` syllables,
  lyrics, replays, repeats, parts) found every cost, every gate decision
  at four limits and every `engraveChart` result equal. After: each
  finding's chart at 100 KB and 1 MB is refused in under 0.2 s and
  130 MB, parsing included.
- **What surprised us.** The order the triage suggested (refuse a chart
  with parser errors first) would have changed the answer: a chart that
  is both too large and in error is refused as too large today. Making the
  count cheap kept the answer and removed the need.

### A lyric sheet writes every replay and every stacked verse in full, so its length had no bound (2026-12-11, `@barmark/lyricsheet`)

- **The symptom.** Two denial-of-service findings. With `diagrams:
  "guitar"`, one sung bar of 2,000 chords replayed by 3,000 headings (a
  22 KB chart) took 5 s and 906 MB; at 20,000,000 chords written, 25 to
  43 s and 3.4 GB. 32,000 verses stacked on one bar of a 1,000-bar section
  (633 KB) took 28 s and 1.1 GB, writing 129 MB; at 10,000 bars it ran
  past 120 s.
- **The cause.** Three things. The define block kept a record for every
  chord written and grouped them at the end (`out.uses`). The planner
  gave every stacked verse its own copy of the section's bars and searched
  all of it, words or not. And underneath both, the sheet itself: ChordPro
  has no repeat and no stacking, so a section is written in full each time
  it is played and each stacked verse over its whole section. That output
  is what the chart says, and nothing bounded it: the parser's 10,000
  played bars bound neither the chords in a bar nor the verses stacked on
  it, and past a gigabyte the joined text would pass what a JavaScript
  string holds (a `RangeError`, from a call documented never to throw).
- **The fix.** `ChordUses` (`src/export/uses.ts`) keeps each name once
  as chords arrive, with its voicings and, only where `report` reads
  them (a voiced use; every use of a gap chord), the played bars a loss
  can name: 6,000,000 chords written went from 906 to 172 MB. Stacked
  verses share one array of the bars without their words, each verse's
  words found once by position (`versesOf`, `versed` in `plan.ts`):
  planning 32,000 verses on 1,000 bars went from 464 ms and 372 MB to
  48 ms and 167 MB. Then a work budget (`src/export/budget.ts`): an
  upper bound on the sheet's characters, counted from the plan before
  any of the body is written, refused with `tooLarge: true` past
  `MAX_WRITTEN` (2,000,000) plus the chart's own length (`limitFor`), as
  the MusicXML and MIDI exports refuse. The costliest chart found just
  under it (810 verses stacked over 810 one-bar lines that only hold,
  17 KB: each line of each verse is charged 3 and writes nothing) took
  1.1 s in `exportLyricsheet`, and 1.6 s and 3.3 s padded to 1 MB and
  5 MB; every chart found took at most 170 MB peak for the whole Bun
  process; the two findings' charts are refused in 0.15 s and 0.64 s,
  parsing included.
- **A bound that was not one, twice.** The count is meant to be at least
  the characters written, and a test held it there over 2,000 seeded
  charts. Vercel's review of the pull request and our own reviewer each
  found the same hole the generator never drew: a grid joins the chords
  of one beat with `~`, which the count left out, so a bar of 2,000
  one-letter chords wrote nearly twice its count. Each grid chord is now
  charged its `~`, and a test draws the dense bars. The first write-up
  also said "at most 0.49 s" from the shapes the implementer had tried;
  the reviewer's stacked verses over hold lines took twice that. A bound
  claimed from a generator is a claim about the generator.
- **What surprised us.** Only the memory of the define block was a
  defect of the code; the time was the output's. A sparse planner alone
  would have fixed nothing a user could measure (the writer then pays
  the verses times the bars), and deduplicating uses alone left the
  20,000,000-chord chart at 12 s. Both needed the budget, and the budget
  needed the planner sparse first, or counting would have cost what
  writing did. The first budget was then wrong both ways, as an
  independent review showed: it charged a chord 1 whatever its name's
  length, an occurrence 1 for the 40-odd characters of its start and end
  lines, and nothing for the key, time and tempo lines before a line, so
  charts under the limit still took 2 to 3 s and up to 900 MB (and
  `ChordUses` keeping a bar per name and bar number brought the define
  block's memory back through `%` bars); and it charged a run's text
  once per written line where the writer writes it once per run, which
  refused a real 64-line hymn with a 2 KB note. The second budget, in
  "units close to characters", was still below the sheet for some
  charts (an open repeat's `{comment: repeat ad lib.}`, a fermata's
  `[*…]`, `N.C.` and `--` charged 1 and written as 8, the header and the
  define block not charged at all), so a chart under the limit could
  write several times the limit; and a limit of four times the chart's
  length let padding buy four characters of sheet for each one. The
  count is now an upper bound, each thing charged at its written length
  or a fixed bound above it, and a property test
  (`tests/budget-bound.test.ts`, with `tests/seeded.ts`) holds
  `text.length <= count` over the fixtures, the examples and 2,000 seeded
  charts, each with and without diagrams and for each part; it failed on
  the second budget (a sheet 6.1 times its count). The limit is
  additive. Exact counts on small charts (`tests/budget.test.ts`) keep
  each charge from drifting upward unseen, and the change lines' carry
  from one section to the next has its own test.

### Numbers in a MusicXML file sized the import's work (2026-12-11, `@barmark/musicxml`)

- **The symptom.** Files of a few hundred bytes took seconds and
  gigabytes to import: `<root-alter>100000000</root-alter>` 9 s and
  3.8 GB.
- **The causes and fixes.** A number read from the file became a
  repeat count. (1) Every alteration was spelled with `"#".repeat(alter)`:
  a chord's root, bass and degrees, a note's pitch, a key's tonic, and a
  root moved by a `<transpose>` whose `<diatonic>` disagrees with its
  `<chromatic>` (that one was not in the review). `import/spell.ts` now
  spells at most three sharps or flats (at concert pitch) and says when
  it can't; the callers read such a chord as `?` and spell such a note by
  its sound. A key's tonic takes one accidental (`key:`), so `tonicName`
  has its own bound; a key past it is marked on its measure (`keyLost`)
  and `reportKeys` warns only where the chart would have written it (the
  first part with a key there, imported). A note outside octaves 0 to 8
  is a loss too (`LEFT_OUT.octaves`), and is dropped only where notes are
  written (`writtenPitches` in `cells.ts` and `voice.ts`), so the part's
  reading (melody or not) is main's: turning it into a rest while reading
  added a `--` to bars main wrote as chords alone. Spelling a huge
  alteration by its sound first turned a clean, if absurd, chart into an
  importer bug (`{C9}`), and a plain `<octave>9</octave>` already was one
  on main.
  (2) A line's index was `voice rank × staves + staff − 1`, and every
  measure made that many lines, so `<staff>10000000</staff>` made ten
  million empty lines per measure. Past `MAX_LINES` a part keeps only its
  first line or the one that sings, so `lineLayout` (`import/read.ts`)
  closes up the empty lines there, keeping their order and a count past
  `MAX_LINES`; at four lines or fewer the layout is as before (the empty
  line in a part on staves 1 and 3 still names the other one `3`).
  (3) `endingNumbers` expanded `1-100000000` into an array, which
  `order.ts` then spread into `Math.max`. It now keeps each number once,
  up to 999 (`MOST_PASS`, the chart grammar's three digits), and reports
  the rest as a loss (`LEFT_OUT.passes`). Still open, in `order.ts`
  (another change was in it): a row of a thousand endings each `1-999`
  spreads a million numbers into `Math.max`, a stack overflow reported as
  an importer bug, 1.4 s at 400 KB.
  (4) `verseOf` searched for a named verse's number from 1 every time;
  the lowest free number only rises, so `PartState.free` remembers it.
  (5) Not a number but the same review: `textLine` (`import/text.ts`)
  probed each text line with a `parseChart` of the whole part header, so
  parts × text lines was quadratic (1,900 parts, 1 MB, 46 s). A line
  looks at the parts only for the word before its bar line, and finds at
  most the one part that word names, so `headerFor` probes it after that
  part's line alone (a plain line, after none); the parts' lines by label
  are read once per header. The first version kept the whole header for a
  line led by a label, which is the shape an attacker would choose
  (`P7 | hello`: 63 s at 1 MB); now 1.4 s. Output-identical to main over
  8,000 generated files, apart from one class it fixes: a line that reads
  as `part: …` with an error is now escaped (`textLine` escapes on an
  error, not only on another kind), where main wrote it and gave an
  importer bug.
- **What surprised us.** The review named `<root-alter>`; the same
  `repeat` was in five more places, one reached only through a
  transposition. Grep for `.repeat(` over anything a file sizes. And a
  read-level test passed while the import gave an importer bug: test a
  bound through `importMusicXml`, at the bound and one past it, and pin a
  fixed expected chart, not the branch against itself (a review's mutants
  of `MOST_ACCIDENTALS` and of `lineLayout`'s count passed every test).

### `@barmark/listen` built per frame and per slot before it checked a length (2026-12-11)

- **The symptom.** Two denial-of-service findings. `findGrid` and
  `chartFromRecording` with `chords.frameSec: 1e-9` over 10 seconds of
  features took 1.6 s and 830 MB, a run ending at frame 1e9 ran out of
  4 GB, and 30,000 overlapping runs over 10 minutes at 1 ms frames took
  7 s. `alignChart` with one bar of 1,000 chords played 10,000 times
  took 2.4 s and 1.4 GB only to refuse `chart-too-long`; 50,000 chords a
  bar ran out of memory.
- **The causes.** `beatChords` kept a label for every chord frame the
  beats read, about `duration / frameSec` of them, and wrote each run's
  frames one by one (runs × frames when they overlap). `alignChart` built every pad (an object per
  slot of every played bar) before `alignPath` checked the bars' seconds.
- **The fix.** `alignChart` asks `pathRefusal` (`align/path.ts`) from each
  bar's seconds (`chartBarTimes`, `align/bars.ts`) before any pad: the
  same refusals in the same order, no new limit. A chart within the
  recording's length can still be dense in slots (900,000 slots in 18 s of
  chart: 2.7 s, 700 MB), so `chart-too-dense` refuses past 100,000 slots
  played (the option `MAX_CHART_SLOTS`, `align/align.ts`), a row of the listen
  design's §11.3. `beatChords` keeps no label per frame: each run is the
  interval of whole frames the dense loop would have written, the
  overlaps are settled into disjoint pieces (the later run winning, a
  disjoint-set walk over the runs' ends, `grid/labels.ts`), and each beat
  counts its vote from the pieces in its frames: the same results at
  about runs × log(runs) + beats + pieces, whatever `frameSec` is. A first
  round refused a `frameSec` finer than a hundredth of a feature frame
  instead; review showed it refused real input (a recording shorter than
  one chroma window has no feature frame, and 1 ms runs at 8 kHz), so it
  is gone. The dense function is kept as the tests' oracle
  (`tests/helpers/dense-beat-chords.ts`, 4,000 seeded inputs in
  `beats-intervals.test.ts`).
- **What surprised us.** The dense function's odd corners are part of
  what it returns, so the intervals have to reproduce them: in frame mode
  a run's start need not be whole, and the loop's `f++` from a fractional
  start writes keys no beat reads until float rounding makes `f` whole
  (from `1e-20` the first step gives exactly 1; from `2 + 2⁻⁵¹`, the step
  to 4), which `firstWhole` replays in at most about 55 steps; a frame
  below 0, or past a fractional last frame, that no run wrote held no
  label at all, and a beat can vote for that.
- **What is left.** Every refusal here comes before any pad is built, not
  before any slot is read: `alignChart` parses the whole chart first, and
  neither limit bounds the parse. One bar of 500,000 slots (a 1 MB chart)
  took 4.5 s and 826 MB, nearly all of it `parseChart`, before
  `chart-too-dense` refused it; 2.5 million slots (5 MB) took 24 s and
  3.7 GB. The fix belongs to barmark's parser, not to listen; the README's
  limits section says so.

### Each part of an export read the chart again, and two table lookups were most of a read (2026-12-10, barmark and `@barmark/musicxml`)

- **The symptom.** A 15-part, 500-bar big-band chart (100 KB) took 8 to 9
  seconds to export as MusicXML, 4 MB of output. Four times the parts took
  twelve to fifteen times as long. 1,500 parts and one bar of 4,000 notes
  took 30 to 40 seconds; 2,000 parts that each sing a bar took nearly four
  minutes. Every scale test passed: they grow bars, syllables and
  repeats, and the parts tests time `parseChart`, which reads once.
- **The causes.** Three, found with a CPU profile (`bun --cpu-prof`), not
  by reading the export.
  (1) `exportMusicXml` called `extractPart(text, label)` for every part
  and every named line, and each call began with `readDocument(text)`:
  sixteen reads of the whole text where one would do.
  (2) Two thirds of one read was two lookups. `readDirection` compared a
  cell with the ten directions by normalizing each constant spelling
  again (two regular expressions each, twice), for every cell of every
  bar; `toHarte` built a `Set` for each of the 24 Harte shorthands for
  every chord.
  (3) Each extract made a voice (`singing`) for every singer of the
  chart and kept its own, and looked its part up by scanning the parts.
- **The fix.** `readChart(text)` (`parse.ts`) reads once and gives
  `parse()` and `part(label, line)`; `parseChart` and `extractPart` are
  that with a reading of their own. What a reading keeps (`Singers`,
  `verses.ts`) holds nothing of a performance: each parse makes its own
  voices, since a voice remembers what it sang. The two tables are built
  once (`EXACT` and `LOOSE` in `direction.ts`, `SHORTHANDS` in
  `harte.ts`). The export asks one reading for every part, and with
  `part` extracts only that one. The big-band chart exports in 0.6 to
  0.9 seconds, the 1,500 parts in 0.2 to 1.5, the choir in 0.4.
- **How it was checked.** Every parse, every extract and every export of
  53 repository charts and 1,500 generated ones is byte for byte what
  `main` gives, and of the review's own 49 charts and 1,200 generated
  ones. With everything a reading shares frozen, five packages' tests
  found no code that writes to it.
- **What the review found.** The equivalence test could not see a voice
  shared between two parses of a reading: no chart in it had output that
  depends on what a voice remembers, and nor did the generators. A lyric
  row that opens on a hold (`lyrics: | / la |`) does, and is in the test
  now. A differential test proves only what its inputs can show: before
  trusting one, break the thing it guards and watch it fail. Tests:
  `packages/barmark/tests/chart/read-chart.test.ts`,
  `read-speed.test.ts`, `packages/musicxml/tests/parts-scale.test.ts`.
- **The lesson.** A function that takes the text is a function that reads
  the text: calling it in a loop multiplies the most expensive step, and
  nothing in its signature says so. When a caller needs several views of
  one input, give it the read as a value. And profile before fixing: the
  queued note said "extract lazily and charge as you go", which would
  have left all three causes in place.

### A per-heading scan of every section made empty headings quadratic (2026-11-29, barmark)

- **The symptom.** `parseChart` on N headings that play no bars (`## E1`,
  `## E2`, …, each an error) took 61 ms at 1,000, 612 ms at 4,000 and
  about 2.3 s at 8,000; 8,000 of them followed by 8,000 one-row sections
  took 10 to 13 s (two machines). A chart is user input, so a few hundred
  kilobytes could hold a server. Every scale test passed: they time valid
  charts, and this is an error path.
- **The cause.** For each such heading, `unmatchedReplay` ran
  `sections.find(...)` over every section of the chart, normalizing each
  name again, only to choose between two wordings of the message (whether
  a section of that name is written later). A CPU profile put 86% of the
  time in `normalize`.
- **The fix.** Each section's name is normalized once, as the sections are
  built (`Section.key`), and every `expand` call builds, in one pass from
  the end, each section's nearest later written section of its name
  (`writtenLater`); a message looks it up. 4,000 empty headings now parse
  about 4 times as long as 1,000 (13 to 19 times before). The review's
  differential fuzz (70,000 charts) and ours found no output changed.
- **Two more of the kind, found in review.** (1) `isReplay`
  (`direction.ts`) ran a `findIndex` from the top of the chart for each
  heading after an `al Coda`'s Coda; it now looks ahead from the heading.
  (2) Every pass and every replay walked each line of what it played, and
  a line that plays nothing costs no work, so N replays of N text lines,
  lyric rows, credits or breaks, or `|: … :| x N` around N of them, were
  quadratic (1 MB of either: 31 to 34 s). Such lines are now left out of
  what a section plays at every depth: its top-level lines and the lines
  inside each `|: … :|` (an ending holds only bar lines). 1 MB now parses
  in under a second. Both are fixed with no output change.
- **Repetition over directive lines, bounded with a budget (2026-11-29).**
  Any repetition of a run of directive lines (`key:`, `tempo: rit. to 60`,
  …) applied each line every time, with no work charged: N replays of N
  `key: D` lines took 0.10 s at 2,000, 1.6 to 2.2 s at 8,000 and 4.3 to
  4.5 s at 16,000, and `## A x N` over N lines as long. 100 kB (10,000
  replays of 7,100 directives) took 1.3 to 2.0 s; 1 MB 62 to 108 s when
  the section plays one bar and 309 to 507 s when its only bar line is
  `| |` (two machines); and since a pass of an open repeat charged no
  work (work was charged only by a counted pass, a bar and a fermata),
  `## A x ...` replays of a section that plays none of those met no limit
  at all (150,000 of them over 20,000 lines, 1.8 MB: 98 s). The lines cannot simply be skipped: a directive
  changes what is in force and can warn (`a tempo` with nothing in
  force, a `rit. to` not slower) depending on what is in force when the
  repetition starts. Of the options considered (charge work per
  directive applied; a separate, much larger budget; remember each
  section's outcome per incoming state; summarise each run of directive
  lines once), we took the separate budget: it is a few lines, follows the
  parser's own stops (the bar cap, the work budget, the verses sung
  again), and sits far above any real chart, where the others either
  stopped long real charts earlier, were defeated by a `tempo:` written
  between replays, or were a redesign. It does not stop only slow charts:
  a chart applying just over a million took main under 0.1 s (2,000
  replays of 2,000 `key: D` lines, 24 kB, now stops after 501 bars). The
  margin is the point: real charts apply at most 10. Play applies at
  most `directivesFor(share)`, ten times the work budget (1,000,000 for
  one part; an application costs about 30 ns, so tens of milliseconds),
  and a chart past it stops at the directive line it reached ("expansion
  stopped after N bars: its directive lines are applied too many times
  (1,000,000)"). The examples and fixtures apply at most 10, the
  owner's songs (`kevinpeckham/songs`) at most 2. After it,
  100 kB parses in 0.08 s and each 1 MB shape in 0.35 s (1.8 MB of `x ...`
  replays: 0.3 s), and a differential fuzz of directives under every kind
  of repetition found no chart under the budget changed.
  The sweep that followed (15 repetition shapes times 33 line kinds and
  directive forms, at 500 and 2,000) found one more of the kind: whether
  `->` cuts a bar walked the replayed section's lines on every replay
  (`reachesEnd`), quadratic for lines of any kind; the section's last
  written bar is now found once (`lastIn`), with no output change, and
  every shape then grew at most 4.8 times for four times the size.
  The review then found what that sweep had not tried: a bar line with
  its own `x ...` that plays no bar and no fermata (`| @A | x ...`,
  `| Segno | x ...`) charged nothing for its pass, so N replays of N of
  them were quadratic in time and in `open` events (72 kB: 16 million
  events, 6.8 GB). Each open pass now charges one unit of work, as a
  counted pass does (`times`); those shapes take under 0.3 s and 200 MB.
  The charge is made only while play has not stopped: the items of a line
  are still walked after a stop (`playItems` does not ask `stopped()`
  before a bracket, as `playLine` does before a line), so a charge there
  reported the stop again on each `|: … :| x ...` left in the section
  (one error became four) and dropped their empty `open` events. A new
  charge on a path that runs after the stop must ask `capped` first.
  The sweep re-run with them and with direction cells as line kinds in
  every repetition form (15 shapes times 41 kinds, at 500 and 2,000)
  grew at most 5.2 times for four times N (runs of milliseconds), and the
  review's own 30 shapes at most 4.2, but for two kinds: one whose input
  itself grows sixteen times (N replays each with N directive lines of
  its own: 17.9, linear in the file) and the direction cells below.
- **Direction cells are linear and bounded, and left so.** A bar line of
  many cells that play nothing (`| C | Fine | Fine | …`, `To Coda`,
  `Segno`) is read cell by cell on every play but charged one unit of
  work a play, whatever its length, so N plays of a line of 10N cells
  grow 9 to 12 times for four times N. It is bounded nonetheless: the
  line's length is the file's, the plays are the work budget's, and the
  bar cap stops it; 340 kB takes 2.4 s and 990 kB (100,000 replays of
  70,000 `Fine` cells) 10 to 11 s, against 7 to 8 s for 1 MB of plain
  `| C | G |`, the reading every chart pays. Charging per cell would stop
  nothing a real chart writes and was not worth the change.
- **A stop can name one bar more than the parse holds.** When the
  budget runs out just after the last bar of a `->` replay, the stop says
  "after 1003 bars" while 1,002 are output, since `->` removes the bar it
  cuts after the count is taken; the work stop does the same when it
  lands on a fermata there.
- **Where it lives.** `packages/barmark/src/chart/expand.ts`
  (`writtenLater`, `unmatchedReplay`, `plays`, `playing`, `directivesFor`,
  `applyLine`, `lastIn`), `packages/barmark/src/chart/direction.ts`
  (`isReplay`), `packages/barmark/tests/chart/headings-scale.test.ts`,
  `packages/barmark/tests/chart/directives-scale.test.ts`.
- **What the sweep covered, and what it missed.** We timed about 100
  shapes at N and 4N: errors of most kinds in section 9 of the grammar,
  directives, marks, jumps, parts, lyrics, repeats and the 10,000-bar cap.
  Four error kinds were not triggered (a push too long, a push first, a
  lyric row too many under a replay, `%` with nothing before); the review
  has since timed them, and they are linear. The sweep varied one
  quantity at a time, so it missed every shape the reviews found, each the
  product of two quantities (sections after a Coda times the chart; the
  replays or a repeat's passes times the lines they walk). Its own
  generated charts also wrote endings (`|1.`) and `Segno` cells invalidly,
  so they never played an ending or a D.S. jump; the fuzzers now write
  them validly.
- **The rule for next time.** A scan of the whole document inside a loop
  over the document is quadratic, however rare the case it serves (here
  only an error message's wording): build the lookup once per parse. The
  scale tests must time erroring input, not only valid charts: a hostile
  file is mostly errors. And a sweep must grow two quantities together
  where one loops over the other.

### A queue drained with `Array.shift` was quadratic under Node and linear under Bun (2026-11-20, @barmark/midi)

- **The symptom.** The final review of the note-line import timed a
  5.9 MB file (1,200,000 note-ons of one pitch at tick 0, then 750,000
  note-offs, inside every bound) under Node 22: `importMidi` took 87 s
  (the review measured 98 s), where `notes: false` took 2.3 s. Every
  test passed: they run under Bun, and the scale tests time Bun.
- **The cause.** A line's notes are paired first in, first out, each
  pitch a queue of starts, and a note-off took the oldest with
  `queue.shift()`. V8 moves every element on `shift` of a large array, so
  draining a queue of n costs n²/2; Bun's `shift` is constant time.
- **The fix.** Each queue keeps a head index; a note-off reads
  `starts[head++]`, and whatever walks a queue starts from the head. The
  file now imports in 2.7 s under Node. `tests/notes-node.test.ts`
  transpiles `notes.ts` alone (it imports nothing at run time, so no
  build) and times n and 4n note-ons then note-offs under `node`: about
  4x after the fix, 13x before; the test holds it under 8x. A timing that
  only runs under Bun cannot see a V8 cost.
- **Where it lives.** `packages/midi/src/import/notes.ts` (`Queue`,
  `release`), `packages/midi/tests/notes-node.test.ts`.

### A spread of a large array into a call threw under Node and not under Bun (2026-11-19, @barmark/lyricsheet)

- **The symptom.** `exportLyricsheet` threw `RangeError: Maximum call stack
  size exceeded` under Node 22 on a chart with some 190,000 distinct chord
  names and `diagrams: "guitar"` (`out.lines.splice(at, 0, "", ...defines)`),
  and on 200,000 text lines before the first section (`push(...w.pending)`),
  though every test passed: they run under Bun.
- **The cause.** A spread into a call passes every item as an argument, and
  V8's stack allows about 120,000 of them; Bun's limit is far higher. The
  same shape was in `Math.max(...x)`, `push(...pass)` for a bar of 200,000
  slots, and `refused(...diagnostics)` for 200,000 diagnostics.
- **The fix.** `src/export/lists.ts` (`pushAll`, `maxOf`) and array literals
  replace every spread of a list a chart can make long (the small ones, at
  most six strings, say so). `packages/lyricsheet/tests/node.test.ts` builds
  the package and runs the three shapes in a Node child with the chart piped
  in; the define case runs with `--stack-size=400`, since only about
  100,000 names have a shape and the default limit is machine-dependent.
  "Never throws" needs a test that runs under Node.

### A scan step bounds no work, and an "ms overshoot" can be a whole bar (2026-11-11, @barmark/listen 0.1.1)

- **The symptom.** Two things the 0.1.0 review found. `COMB_PHASE_STEP_SEC`
  and the other three scan steps had a lower bound of "> 0": at 1e-12 the
  comb ran about 1e11 iterations (and `REPHASE_FENCE_BEATS` had no upper
  one: 2,000,000 beats took 21.6 s). And `alignChart`'s map, described as
  sitting "a few milliseconds" outside the recording, could hold a whole
  bar past its end: a recording cut a bar short of its chart gave an `ok`
  map whose last bar started at the recording's end.
- **The cause.** A step is a divisor: a range check on it says nothing
  about the work. The re-phase extrapolates the lattice past the
  recording, so "a few ms" held only for recordings as long as their
  charts, which is what every self-render is.
- **The fix.** Each step has a floor holding its scan to 100 times the
  default's steps, and the fence a 16-beat ceiling
  (`packages/listen/src/options.ts`; the ladders' floors are shares of
  the range they span, so their length is bounded whatever the range).
  The map is clamped to [0, duration] in `alignedTimingMap`, and a bar
  the clamp would leave no length is dropped with a `bars-cut` warning
  (`keptBars`, `packages/listen/src/align/timing.ts`). A first pass
  refused the whole map instead; Kevin chose to keep the bars the
  recording holds, since a timing map may name fewer bars than the chart. Size an
  option by the work it causes, and test an edge by the input that makes
  it large, not only by the inputs at hand.

### A destructuring swap made the pad render eight times slower (2026-11-10, @barmark/listen render)

- **The symptom.** The streamed-render equality test (40 charts, three
  rates, four chunk sizes) took over three minutes. The whole render of
  a 26 s chart took 490 ms at 44.1 kHz.
- **The cause.** The app's `addPad` advances its phasor with
  `[c, s] = [c * dc - s * ds, s * dc + c * ds]`, and the peak scan is
  `for (const v of samples)`. Under Bun (JavaScriptCore) the swap
  allocates an array a sample: 40 ns a tone-sample against 5 ns for two
  plain assignments. `for...of` over a typed array was similarly slow.
- **The fix.** `render.ts` advances the phasor with a temporary and scans
  with an index. Each right-hand side is still computed from the old
  values, so the arithmetic is the app's; Task 11's bit-identity check
  (517 M samples against the app's verbatim `renderChartPads`, 0
  differences) confirms it. The test file still takes about a minute,
  most of it chunk size 1, where the per-chunk calls dominate.

### Tests that render whole songs time out in the full suite on a loaded machine (2026-11-14, @barmark/listen)

**Symptom:** `bun test` at the root failed, three times in two days, on the
same two tests in `packages/listen/tests/pipeline.test.ts` ("Review Focus 5:
a truncated grid…", "build options reach the builder…"), each "timed out
after 5000ms" at 5 to 13 s. Alone the whole file runs in under 6 s and both
pass, on the branch and on `main` alike; CI never failed on them.

**Cause:** the tests render synthetic songs and read them, a second or two
of CPU each. In a full-suite run on the VM, with other sessions' servers
running beside it, that work stretched past Bun's default 5 s per test.
Nothing was slower: there was less CPU.

**Fix:** `setDefaultTimeout(30_000)` at the top of that file, with the
reason. A timeout is not a timing assertion: the scale tests still compare
relative times.

**Where it lives:** `packages/listen/tests/pipeline.test.ts`.

### A best-of-three ratio of millisecond runs fails under load; alternate the runs (2026-11-10, @barmark/listen)

- **The symptom.** `comb-scale.test.ts` timed three combs of a 60 s
  envelope, then three of a 240 s one, and failed one full-suite run in
  three on the VM (load average 13 to 16) with ratios of 6.2 and 12.7,
  where the comb measures 3.5 to 4.1 alone.
- **The cause.** A comb of 60 s takes about 2 ms, shorter than a burst of
  load, and timing all of one length before the other lets a burst land on
  one side only.
- **The fix.** Each run combs its envelope ten times, both lengths warm up
  first, and the three runs of each alternate, so a burst falls on both
  alike; best of three of each, as before. Eight full suites in a row then
  passed under the same load.

### The app's beat chords sized their frames from the runs, so one bad run could throw or blank the song (2026-11-10, @barmark/listen)

- **The symptom.** Porting the app's `chordminiBarChords` as `beatChords`
  for Review Focus 3: a run whose `end` is `Infinity`, or finite but
  huge (`1e15` s), made it ask for a frame array that long and throw a
  `RangeError`; one whose `end` is `NaN` made the frame count `NaN`, so
  every beat read "N.C." and the harmonic witness silently abstained on
  a song full of chords (seen running the app's own code on each). And
  `Math.max(0, ...runs.map(…))` spreads every run onto the stack.
- **The cause.** The frame array is as long as the runs (or `frames`)
  say, not as long as the beats read, and nothing checks a run is finite.
- **The fix.** `beatChords` skips a run whose `start` or `end` is not
  finite, keeps only the frames some beat reads (`framesRead`), and
  folds the last end in a loop. A vote never changes: the scratchpad
  comparison with the app's own code found 0 differences over 400 run
  sets. In `packages/listen/src/grid/beats.ts`, tested in
  `tests/beats.test.ts` ("degenerate runs never throw and abstain").

### A "not inside a parenthesis" lookahead made the chord reader quadratic (2026-11-10, barmark)

- **The symptom.** Writing the linear-time test for stacked spellings,
  `D6(` followed by 20,000 run-together `add9b13` items and `)` took 1.4
  seconds to read: ninety times the 2,000-item one, for ten times the
  text.
- **The cause.** The bare-`add9` rule found an `add` outside any group
  with `/add(2|4|9|11)(?![^(]*\))/g`: at every `add` the lookahead scans
  ahead to the next `)` to learn that it is inside one, so a long group
  costs its length for each of its items.
- **The fix.** One scan that matches a whole group, `\([^()]*\)`, or a
  bare item, and keeps or takes each (`pullBare` in
  `packages/barmark/src/chords/stacked.ts`); the bare `omit`/`no` of a
  stacked spelling uses the same scan. A regex asking "am I inside
  brackets?" by looking ahead is quadratic on long input; consume the
  brackets instead (`packages/barmark/tests/chords/stacked.test.ts`).

### A download's Content-Length is not the size of what you read (2026-11-10, @barmark/score)

- **The symptom.** Measuring `<barmark-score>`'s Verovio download as
  bytes read over `Content-Length` would end the bar at 367% from
  jsDelivr (brotli, 2,014,350 bytes; 312% gzipped, 2,373,768), while
  Verovio is 7,400,749 bytes.
- **The cause.** With `Content-Encoding`, `Content-Length` is the
  compressed size, but `response.body`'s reader yields decoded bytes.
  Worse, a cross-origin response hides `Content-Encoding` unless the
  server sends `Access-Control-Expose-Headers` (jsDelivr sends `*`; many
  servers don't), while `Content-Length` is safelisted and always shown:
  the response looks uncompressed. Measured through a pass-through
  without the expose header, the bar read "30% (0.7 of 2.4 MB)" and then
  jumped back to 32% once the body outgrew the length (the bytes read
  over Verovio's size).
- **The fix.** `downloadMeter` measures against `Content-Length` only
  when the response is not encoded; otherwise against Verovio's known
  decoded size (`VEROVIO_MODULE_BYTES`, test-checked against the
  installed file), else not at all. Cross-origin, a length short of that
  size is taken as compressed; a body that outgrows its length falls to
  the next rule. Measured in Chromium: same-origin unencoded, 0 to 100%
  with "of 7.4 MB"; jsDelivr brotli, gzip and gzip with the header
  hidden, 0 to 100%, monotone, never "MB"
  (`packages/score/src/download.ts`, `packages/score/tests/download.test.ts`,
  `packages/score/browser/score.pw.ts`).

### A bundled 7 MB module is parsed at every start of a compiled binary (2026-11-08, cli)

- **The symptom.** Adding `render --score` put Verovio (`verovio/wasm`, a
  7.4 MB single-file module with the wasm inlined) into the CLI's binary,
  and every command got slower, not just `--score`. linux-x64, this VM
  (timings noisy, three runs each): `--version` 0.12 s / 67 MB RSS before
  Verovio, 0.17–0.29 s / 92–95 MB with it; `check` on Morning Song
  0.17 s / 72 MB before, 0.18–0.21 s / 100 MB with it.
- **The cause.** Under Node the CLI imports Verovio with a dynamic
  `import()` on the first score, so nothing else loads it. `bun build
  --compile` follows that literal `import()` into the one start bundle, and
  the binary parses all of it at launch (`bun build src/binary.ts` emitted a
  14.5 MB `binary.js`).
- **The fix.** The binary embeds the module as a file (`import … from
  "verovio/wasm" with { type: "file" }`, as it embeds Edwin) and imports it
  by that path only when a score is drawn; the command gets the module
  through `Io.verovio` (`packages/cli/src/binary.ts`, `node-io.ts`,
  `score.ts`). After: `--version` 0.12–0.15 s / 68 MB, `check` 0.15–0.18 s /
  73 MB, back to before; `render --score` 0.8–1.1 s / 240 MB, as with the
  module bundled (0.8 s); binary 102.5 MB (95.1 MB before Verovio,
  109.2 MB bundled in). `packages/cli/tests/binary.test.ts` ("the binary's
  start bundle") keeps the start bundle under 2 MB with Verovio emitted
  beside it.

### Node refuses a spread Bun allows, so `bun test` couldn't see the limit (2026-11-08, @barmark/midi)

- **The symptom.** The SMF writer appended each event with
  `bytes.push(...eventBytes(event))`. Under `bun test` a 200,000-byte
  text meta wrote; the built package under Node 22 threw `RangeError:
  Maximum call stack size exceeded` from about 130,000 bytes (found in
  review, not by a test).
- **The cause.** Spread call arguments go on the stack, and the limit is
  the engine's: about 130,000 in Node (V8), about 1,000,000 in Bun (JSC).
  `midi-file` has the same limit reading text (`String.fromCharCode.apply`),
  so it can't read back a megabyte meta event either.
- **The fix.** `src/smf/write.ts` never spreads a payload into a call: it
  pushes byte by byte and assembles chunks with `Uint8Array.set`. The test
  writes a megabyte meta event, which fails under Bun too if anything
  spreads, and checks its bytes directly rather than through `midi-file`.
  Size a limit test past both engines' limits.

### Two DoS shapes the review's probes didn't build (2026-11-07, @barmark/sync)

- **The symptom.** Vercel's review found two: 300 sections named
  `Verse x9999 (x2)` took 5.7 s (1,000 took 16 s), and a 14 KB input of one
  2,000-note run with short overlays over 200 bars built a 1.2 MB chart
  (about 83 times the input) in 3.5 s.
- **The cause.** (1) `sectionName` checked each repaired name with
  `parseChart`, which expands a hidden `x9999` into thousands of bars, and
  dropping a typo like `(x2)` exposed a repeat the one-time mark strip had
  missed. (2) A symbol had no size limit, so a long note set resumed after
  every overlay was written in full at each attack.
- **The fix.** `readsPlain` reads the document only (`readDocument`, no
  expansion) and marks are stripped again after each dropped word;
  names of plain letters skip the parse, and a build parses names at most
  2,000 times, then drops (never renames) any name that still needs one (`packages/sync/src/build/marks.ts`). Symbols over 64 characters or 16
  notes are `?` (`packages/sync/src/build/spell.ts`), which bounds the chart
  at a fixed factor of the slots with no extra budget. The counts and
  sizes are pinned in `scale.test.ts`; a timing ratio alone would not have
  seen the first.

### fast-xml-parser counts `&amp;` against the entity cap, and leaves `&#233;` alone (2026-11-06, MusicXML import)

- **The symptom.** A score with more than 1,000 `&amp;`, `&apos;` or
  `&lt;` (a long lyric sheet, a part named "Bass & Drums" in every
  measure's words) was refused as "not well-formed XML"; and `&#233;`
  came through as the literal text `&#233;` in titles, lyrics and part
  names.
- **The cause.** `processEntities.maxTotalExpansions`, set to 1,000 as a
  billion-laughs bound, counts every replacement, the five predefined
  entities included, not only the DOCTYPE's own. Numeric character
  references are decoded only with `htmlEntities: true`.
- **The fix.** `tree.ts` raises `maxTotalExpansions` to 10,000,000 and
  keeps the bounds that stop billion laughs (expanded length 100,000,
  depth 10, 100 entities); it sets `htmlEntities: true`, and the control
  characters are still stripped after decoding, so `&#27;` can't reach
  a terminal. Tested with 5,000 `&apos;` beside the billion-laughs test.

### A search inside a loop over measures turns a hostile file into a slow one (2026-11-06, MusicXML import)

- **The symptom.** 5,000 measures each with an unwritable time signature
  took 2.2 s to import; one measure of 3,000 notes on two staves with 200
  chord symbols at odd offsets took 8.9 s.
- **The cause.** Lookups written as `findIndex`, `find`, `filter` or
  `includes` inside loops and sort comparators: the meter losses sorted
  by finding each measure's index twice per comparison, snapping chords
  searched the kept onsets for each chord and then tried every count of
  snapped chords, and merging staves searched the upper staff for each
  low note. Each is fine on a real score and quadratic (or worse) on a
  file built to be large.
- **The fix.** Each such lookup is a `Map` or `Set` keyed by index or by
  onset (fractions are in lowest terms, so `n/d` is a key), or a binary
  search over a sorted list; at most 16 snap counts are tried before
  every chord snaps (`grid.ts`). `tests/import/scale.test.ts` holds the
  large files, timed as the best of two warmed-up runs, and checks that
  ten times the measures doesn't take a hundred times as long.

### Don't parse your own rendered messages; the file's text is in them (2026-11-06, CLI import)

- **The symptom.** `barmark import` took 13 s on a file whose one
  measure number was 100,000 digits long, and printed a 100,000-character
  line.
- **The cause.** To avoid printing "measure N" twice, the CLI searched
  each message with `/\d+ measures: /`. Measure numbers and part names
  come from the file and are copied into messages, so a long run of
  digits without the suffix made that search quadratic. The reader also
  kept those names at whatever length the file gave.
- **The fix.** `ImportDiagnostic` carries `measures` (every measure its
  message names), and the CLI prints "measure N" only when it is absent,
  never reading the message. The reader cuts measure numbers to 64
  characters and part names to 200 (`read.ts`). Tested in
  `packages/cli/tests/import.test.ts` and `tests/import/scale.test.ts`.

### A repeat inside a repeat exports as two backward repeats, which no program plays as barmark does (2026-11-05, MusicXML import)

- **The symptom.** `|: D | x2` then `| A :|` plays six bars in barmark
  (D D A, twice). Exported and imported again, it plays four (D D A A);
  MuseScore 4.7 plays the exported file as five (D D A D A).
- **The cause.** An export bug, found by the import: `@barmark/musicxml`
  writes the line's `x2` as a backward repeat on bar 1 and the outer
  `:|` as another on bar 2, with the one forward repeat on bar 1. MusicXML
  repeats don't nest, so the second backward repeat is ambiguous: the
  importer (`packages/musicxml/src/import/order.ts`, as notation
  programs commonly do) sends it back to the bar after the last finished
  repeat, MuseScore to bar 1 for one more pass.
- **The fix.** The export writes a `|: … :|` that holds a bar line's
  `x N` (endings included) in play order, with no repeat marks, as it
  already did for a repeated section holding repeats (`bracketLine` and
  `rewrite` in `packages/musicxml/src/measures.ts`), as many bars as its
  lines play (`countLine`: each body line times its own `x N`, each
  ending once per pass it takes), not counted by plays of its last bar,
  which a `| ... :|` makes the inner line's; a `## X x2` around
  it keeps its repeat bar lines, and a jump through it writes the whole
  chart in play order (`inPlayOrder`). Every nesting the grammar allows
  is covered by `NESTED` in `packages/musicxml/tests/charts.ts`, played
  by the export's test player (`order.test.ts`) and round-tripped
  (`roundtrip.test.ts`). Repeats with none inside keep their marks.

### An unanchored `\s*x\s*…$` regex is quadratic on long whitespace (2026-10-31, chart parser)

`/\s*x\s*(\d+|\.\.\.|…)\s*$/` found repeat tails, and on a line of 100 KB
of spaces with no `x` it took 9 s (200 KB, 34 s): the engine retries
every start position and backtracks across the whole run each time. The
fix scans from the right with `lastIndexOf` and tests only the remainder
with an anchored pattern (`repeatTail` in `src/chart/barLine.ts`). Watch
for `\s*` or `.*` at the start of an unanchored pattern that ends in `$`.

### Cap the work, not just the output (2026-10-31, chart parser)

Expansion stopped at 10,000 bars, but a repeat whose body emits no bars
(a fermata-only bar, a bar line with no cells) never reached the cap:
`## A x 99999` holding `| ... | x 99999` looped about 10^10 times. The
automated security review found it. `expand` now counts every pass and
every cell against `MAX_WORK` as well as bars against `MAX_EXPANDED_BARS`.
Any loop driven by user-supplied counts needs a budget on iterations.

### A plain object used as a lookup table answers for `constructor` (2026-10-31, chord module)

`INTENDED[shorthand]` read a Harte shorthand from user input, so
`C:constructor`, `C:toString` and `C:__proto__` found
`Object.prototype` members and then threw instead of returning null.
`Object.hasOwn` guards it (`intendedShape` in `src/chords/harte.ts`).
Random fuzzing never produces those words, so test them by name.

### A written bar sounds the same on every pass, so MusicXML can't hold some charts as written (2026-11-03, musicxml)

The MusicXML export's play-order test (a small MusicXML player,
`packages/musicxml/tests/play.ts`, checked against `parseChart().bars`)
found two shapes that look fine and play wrong. A push at the start or
end of a repeat puts its early note in a bar that every pass plays, so it
sounds on the wrong pass. And a repeated section holding repeats of its
own (written out, since MusicXML repeats don't nest) replays all its
passes after a D.S., where barmark plays each repeat once. The fixes are
in `src/events.ts` (such a push stays on the beat, marked "push") and
`src/measures.ts` (`inPlayOrder`: such a chart is written in play order).
When converting to a format that keeps written order, test the played
order, not just the written marks.

## Design

### A fit test built on the width estimates switches early, and Firefox needs it to (2026-12-17, `@barmark/render`)

**Symptom:** the test that puts a narrow system's labels above its bars
(`--bm-f`, the plain row's: room in whole em less the label column, against
the widest bar's estimate) switched on 472 of 23,574 layouts that main drew
without scrolling, Shenandoah from 360 up to 390 px among them (it keeps
its label column from 391 px). Main scrolls there only up to between 340
and 360 px in Chromium.

**Cause:** the widest-bar estimate (`--bm-w`, from `html.ts`'s glyph widths)
runs about a tenth high in Chromium (Shenandoah's `Vox.Mel` bar: 14.3 em
estimated, 13.06 drawn), and the room is floored to a whole em. Both push
the test toward switching. Firefox draws the same bars wider: asking for
less (counting 95 % of the estimate, or 90, 85, 80) removed most early
switches in Chromium but left Shenandoah scrolling at 375 px (and at 360
from 85 %) in Firefox. A room measured in quarter em instead would have
cost about 940 bytes gzipped; in half em (304) it does not reach 390 px.

**Fix:** none for now: the test keeps the plain row's arithmetic, and
the README says it can switch where the label column would just have
fitted. With the room it gains, the cells after the last bar and the count
keep a tenth to spare (`--bm-xb`, `--bm-q`), since there an estimate that
runs short ran them past the box. Measured by a side-by-side harness of
main's and the branch's stylesheet over 26,500 layouts (scratch, not
committed).

### Main drew a system's labels off the chart's left edge (2026-12-17, `@barmark/render`)

**Symptom:** on 0.28, a four-part system with `columns: "row"`, played bar
numbers and an unreadable part row (a line of bars the others lack), at
360 px, drew every later line's labels to the left of the chart's padding,
cut off ("em" for "Afem"), and the chart did not scroll, so nothing
reported it.

**Cause:** not fully found. The label column's track was drawn 144 px
wide, while a later line's generated label is as wide as the label
column's estimate (`--bm-gw`, 186 px) and ends at the line's first bar, so
it starts 42 px left of the column. The track is narrower than its own
minimum (`minmax(var(--bm-gw),auto)`); the unreadable row, which spans the
system's columns and stretches them, is the suspect. Overflow to the left
is not scrollable overflow, so `scrollWidth` stays equal to `clientWidth`.

**Fix:** at that width the system now takes its labels above its bars,
where the unreadable row spans every column but the emptied label column,
the cells after the last bar included (`SYS>.bm-error` in `styles.ts`; the
browser test "with an unreadable part row, the labels are above…"). Where
the label column stays, main's drawing is unchanged and the cause is open; a sideways-scroll check alone
would not have found it, which is why the comparison harness also compares
every box.

### Two layouts still scroll sideways where a system's labels could go above (2026-12-17, `@barmark/render`, known, queued)

**Symptom:** the review of the labels-above change found two layouts that
scrolled on 0.28 and still do, in Chromium and Firefox, with neither the
label column nor the labels above drawn inside the box:

- a tutti row beside a long label column. Smallest case: `part:
  Guitar12 = Guitar`, `part: Bs = Bass`, a tutti row `| C | F | G | C |`,
  then `Guitar12 | C | F | G | Am |` and `Bs | {C2} | {F1} | {G1} | {A1} |`
  scrolls at 430 to 450 px (with `Guitar12Str`, 430 to 480 px);
- a system just above its own fit step. Smallest case: `part: Keys = Keys`,
  `part: Trumpet2BbLow = Trumpet`, then `Keys | Cmaj9 Fmaj9 Dm11 G13 |` and
  `Trumpet2BbLow | C |` scrolls at 360 to 380 px.

**Cause:** not investigated; these cases, and the review's side-by-side
harness, are where to start.

**Fix:** none yet; the README names both as still scrolling. Queued.

### A grid track's fixed maximum is reached in full when its grid is sized for its max-content (2026-12-18, `@barmark/render`)

**Symptom:** review found a new sideways scroll: a system with numbered
verses and an unreadable part row scrolled 13 px at 370 to 400 px in
Chromium, where main did not. Then, giving the verse numbers room "up to 2em,
as far as the bars leave it free" (`minmax(estimate, 2em)` for the emptied
label column), the same chart at 240 px scrolled 29 px where the chart
without lyrics did not; and a fixed maximum there made a played chart that
keeps its labels draw its label column narrower than main's `auto` did.

**Cause:** two. The unreadable row keeps main's `max-width:100cqi` but
starts at the second column, so with the verse room in the first it ran
past the box by that room. And a section's grid is `width:max-content`: a
system in it is sized for its max-content first, where there is no free
space to share out, so a `minmax(…, 2em)` track simply takes its 2em, and
the grid then widens to hold it. "As far as the bars leave it free" holds
only where the track is sized in a definite width.

**Fix:** a system with its labels above is never wider than the box
(`max-width:calc(100cqi + (1 - var(--bm-a)) * 999vw)`, so as before at
`--bm-a` 0); its tracks are then sized in the box. The column keeps its
`auto` maximum and holds an empty grid item (the system's `::before`),
`VERSE_ROOM` wide with the labels above and no width otherwise, so it grows
only into what is really free, and is as on main where the labels stay. The unreadable row's limit is the box
less the verse room. Tests: "the room for verse numbers widens nothing past
the box, whatever rows the system holds" (an unreadable row, a tutti row, a
count, cells after the last bar) and "a voice line's and a lyric row's verse
numbers are inside the box where there is room".

### A label line placed by `left` and `right` scrolled on a right-to-left page (2026-12-18, `@barmark/render`)

**Symptom:** on a page with `dir="rtl"`, Shenandoah's labels-above chart
scrolled 42 px (Firefox 78) at 240 to 390 px; the first version of the
change had not, at 320 px.

**Cause:** the number's slot and the label's box were placed by `right`
and `left`, from the bar's physical left edge, which on a right-to-left
line is its end: the label's box, as wide as the box less the slot, ran off
the line's end, the side a right-to-left box scrolls to.

**Fix:** the label line is placed by logical insets (`inset-inline-start`,
`inset-inline-end`, `padding-inline-start`), and the bars' nudge off the
padding too, so on a right-to-left page the number and label start at the
line's right. Test: "on a right-to-left page, the labels above stay inside
the box" (320 px). Known and left: on the narrowest phones a right-to-left
Shenandoah still scrolls a little (when measured: Chromium at 240 px only,
Firefox up to 280 px), where the verse numbers, placed by main's physical
`right:100%`, fall off the left; main scrolls far more there. The change also reaches what keeps
the gutter (a system with its label column, a plain row): on a
right-to-left page a later line's label and number, placed by
`inset-inline-end` now, sit at the line's start too (test: "on a
right-to-left page, a wrapped plain row's later number sits at its line's
start").

Known and queued, not fixed: on a right-to-left page a later line's number
now touches its bar line, and overlaps a final double bar line by about
2 px (Morning Song at 260 px, bar 16): the gap beside the number is still a
physical `margin-right`. And a WebKit risk: the verse room relies on the
capped system's first column growing only into free space; if WebKit sizes
that column for its max-content, a system with numbered verses could
newly scroll, by up to the room (about 13 px when measured). Not run in
WebKit here.

### A label drawn as the number's `::marker` could not ship: Safari draws no marker `content` (2026-12-17, `@barmark/render`)

**Symptom:** the labels-above change first put each part's label on its
label line as the bar number's list marker (`display:list-item` on the
number's `::after`, the label in `::after::marker`), so the label and
number sat one after the other at any length. It passed in Chromium and
Firefox, but review stopped it: Safari honours only colour and font on
`::marker`, not `content`, so an iPhone at 375 or 390 px would draw the
number and lose the label, worse than the label column it replaced.

**Cause:** we tested only in the browsers this VM can launch. WebKit does
not start here, so a feature that only WebKit lacks passed every gate; and
a nested pseudo-element was newer than anything the stylesheet relied on.

**Fix:** the label line is built from what main's `SYSTEM_WRAP_CSS`
already needs: the number's `::after` becomes a slot as wide as the number
gutter (`--bm-ns`, right-aligned, 0 with numbers off) and the label's
`::before` starts at its end, cut at the box's edge (`overflow:hidden`),
both placed by widths the stylesheet already computes. The rule we keep:
in `@barmark/render`'s stylesheet, a feature main's stylesheet does not
already use needs a check of its WebKit support, written down, before it
ships, since no gate here runs WebKit.

### A text event that starts with `@` turns a MIDI file into a karaoke file (2026-12-08, `@barmark/midi`)

**Symptom:** writing a chart's text lines as text events, a replay's text
line `@home` made the import write the description and every other text
line as lyric rows.

**Cause:** the import, as karaoke players do, reads a file with no lyric
events but a track whose text events include an `@` header (`@T` the title)
as a `.kar` file, its text events the lyrics (`src/import/lyrics.ts`,
`lyricSource`).

**Fix:** a text line that a reader would see start with `@` is written with
a space before it (`src/smf/text.ts`, `notHeader`, used where the event is
written). "Would see" matters: the import drops hidden characters
(`HIDDEN`: controls, bidi marks, the zero-width space) before it looks for
the `@`, so a first guard that tested the raw line was bypassed by a U+200B
before it (found in review). `tests/roundtrip.test.ts` holds that text
lines change nothing the import writes, with all three kinds of hidden
character. A third way in, found by Vercel's review of the pull request: a
UTF-8 decoder drops one leading byte order mark, which is not in `HIDDEN`,
and an escaped text line (`\` then U+FEFF then `@home`) keeps its mark as
far as the event. The guard drops a leading mark before it looks, as the
decoder will. A guard that predicts a reader has to copy every step of the
reader, the decoder's included, not only the one that looks like it.

### A Segno or Coda waits for the next measure and a To Coda goes on the last, so with no bar between them the file swapped them (2026-12-08, `@barmark/musicxml`)

**Symptom:** `| Segno | To Coda |` on a line of its own (or `| C | Segno |
To Coda |`) came back from export and import without its jumps, and a bar
barmark never plays played.

**Cause:** the export hangs Segno and Coda on the start of the next measure
and To Coda, Fine and the jumps on the end of the last (`measures.ts`,
`directionCell`), so a sign written before a To Coda with no bar between
them lands after it in the file, and a To Coda before the first bar had no
measure at all. The D.S. then jumped forward, and the import, finding a
structure it could not place, dropped all four with "can't place" warnings.

**Fix:** such a chart is exported in play order, the existing fallback for
jumps MusicXML can't hold, but only where the swap plays wrongly
(`measures.ts`, `swapsWrongly`): a To Coda or Fine after a waiting sign; a
D.S. straight after its waiting Segno when a Fine, To Coda (with a bar after
it), repeat or replay of such a section follows, since the jump changes
nothing else and the import drops a D.S. it finds before its Segno. A first
version flattened every jump after a waiting sign; review's differential
fuzz against main found 13 charts that had played and round-tripped with
their signs and lost them, and one (a D.C. al Coda right after a Coda, then
a heading) that no longer round-tripped. A jump is taken on the forward
pass, before anything lands on a sign waiting before it, so only a stop
after the sign, or what the jump arms, can play wrongly
(`tests/review-fixes.test.ts`, "keeps its signs").

### In forced colours a Highlight fill hid its own HighlightText, and the mask icons vanished (2026-12-07, site, accessibility audit A1/A4)

**Symptom:** marking the chosen Grid / Names option and the pressed Guitar
diagrams button with `background-color: Highlight; color: HighlightText`
painted the Highlight fill, but the label inside it disappeared behind a black
box. The computed styles were right, so a style assertion alone passed; only
a screenshot showed it. Separately, every Phosphor icon (UnoCSS mask icons,
`background-color: currentColor`) was missing, so Previous and Next were
empty boxes.

**Cause:** under forced colours Chromium paints a Canvas "backplate" behind
text that is still being forced, whatever colour the author gave it. The
icons' background was forced to Canvas like any other background. A system
colour the author writes is never forced. That is why `Highlight` survived
as a fill and why the icons can be painted in `ButtonText` / `LinkText`.

**Fix:** `forced-color-adjust: none` on the chosen control, which still uses
system colours only (`Segmented.svelte`, `CategoryChips.svelte`,
`DiagramSwitch.svelte`). Opting out un-forces every colour on the element,
the focus ring included. Review found the site's yellow ring on a white
Canvas, and the navy inset ring on a dark Highlight, both about 1.1:1, in
light palettes only. So the same blocks set `outline-color` too: CanvasText
for a ring outside the control, HighlightText for one inset on the fill. The
tests focus by keyboard under both a light and a dark emulated palette
(`emulateMedia({ forcedColors: "active", colorScheme })`). The base icon rule
(`span[…]`) must outweigh the generated `.i-ph-…` rule, which comes later in
the sheet: an equal-weight attribute selector lost, so an icon outside a link
or button stayed Canvas. Each icon is painted in its control's system text
colour by a forced-colours preflight in `uno.config.ts`. The selector string
there is built in two pieces, because the whole `i-` + `ph-` attribute
selector was read by UnoCSS's extractor as an icon name ("failed to load icon
ph-"). `browser/a11y.pw.ts` asserts both the colours and the opt-out.

### A wrapped section's rules reached into its systems, and a system that fit alone still widened its section (2026-12-02, @barmark/render, system wrap)

**Symptom:** with a system wrapping as a whole, two things went wrong in
the browser. In a section whose plain rows wrap (Mixed at 700px) the
system's tracks fell to each bar's least width and its chords stacked
inside their bars, though the line had room. And in a section of a tutti
row and three systems (the browser suite's `threeParts` at 460px), the
chart scrolled sideways although every system's own estimate fit the box.

**Cause:** the section's wrap rules (one per fit step in `styles.ts`)
select `.bm-bar`, `.bm-bar-body>*` and `:is(.bm-bar-body,…)` as
descendants of the grid, so they reach the bars inside a system too:
`max-width:100%`, `flex-wrap:wrap` and `min-width:auto` let a grid track
size to the bar's least content. Second, a system that does not wrap sits
on the section's column tracks (`subgrid`), so its widest bar in each
column widens the plain rows' columns: the section is as wide as the sum
of each column's widest across rows and systems, which neither the
section's estimate (plain rows only, `fitWidth`) nor a system's own counted.

**Fix:** the system wrap's rules reset those properties inside a system,
with selectors at least as specific (`.bm-system .bm-bar :is(…)`, since a
`:is()` takes its argument's weight). A system's fit step (`data-fit` on
`.bm-system`) is estimated, with shared columns, from its whole section's
lines, systems' rows included, so where the shared columns would overflow
it leaves them for tracks of its own. The first is pinned by the browser
suite's "in a section that wraps, a system's chords stay on one line in
their bar", the second by "a wrapped system keeps every part's bars
together, line by line". The reset alone was not enough: in a wrapped
section, held to its box, the system's `auto` tracks still shrank under
their chords once the label column and one bar were wider than the box;
its bar tracks are `minmax(max-content,auto)`, so the chart scrolls there
instead ("a system's bar is never narrower than its chords").
Checking Firefox: the repository's Playwright wants a Firefox build not
installed on the VM; `playwright-core` 1.64.1 drives the installed
`firefox-1555`, and WebKit lacks system libraries here, so it was not run.

### Every chord in the grid sits inside `aria-hidden`, so a chord cannot be a tab stop (2026-12-02, @barmark/render, chord notes)

**Symptom:** the first design for chord notes made each chord a tab stop
described by its notes. Each bar's markup is a spoken sentence
(`bm-sr`) and then the drawn body, `aria-hidden="true"`, which holds
every slot. A focusable chord would sit inside `aria-hidden` (WCAG 4.1.2,
axe's `aria-hidden-focus`; Chromium also ignores an ancestor's
`aria-hidden` while a descendant has focus), and taking the chords out
would make a screen reader hear each one twice.

**Cause:** the bar, not the chord, is what a screen reader hears; the
chords are drawn for the eye only.

**Fix:** the bar is the stop (`tabindex="0"`, `role="group"`,
`aria-describedby`), described by a `hidden` element after the body:
`hidden` keeps it out of the reading order, and a description is still
computed from it. Two more surprises on the way: `barmark`'s `nameNotes`
names a chord from notes (the inverse), so the notes come from
`ChordRecord.pitches`; and a tap on a `tabindex="0"` div focuses it in
Chromium without matching `:focus-visible`, so showing on tap needs
`:focus`. In `packages/render/src/html.ts` (`barNotes`), the chord notes
block of `styles.ts`, and `tests/chord-notes.test.ts`.

### A bar a pass leaves early drew an earlier bar's chord (2026-11-28, render)

- **The symptom.** On the released renderer (`@barmark/render` 0.21),
  `| Segno | A | To Coda | B | D.S. al Coda | Coda | C |` drew its coda
  bar as A. When one pass left a row early and another played further
  along it, a later bar drew and spoke an earlier bar's chord, hold, `%`,
  syllables and lyrics, and a row whose first bar no pass plays
  (`| E | Coda | F |`) was numbered from the bar after it. Two shapes do
  this: a jump inside the row, and a `->` cut of a section that a jump
  skips where it is written (`## Skip` / `| E | G |` skipped, then
  `## Skip ->` and `## Skip`: the written section drew E twice and the cut
  bar said "E, cut on this pass").
- **The cause.** Each cell took the bar at its position among the bars
  its line plays: cell k got the k-th bar played. When a pass leaves a row
  early (a `To Coda`, a `D.S.` before the row's end, or a `->` cut) and
  another pass goes further, the line's played bars are no longer one per
  cell in order, so the later cells took earlier bars.
- **The fix.** A cell is known by its written number. `parseChart` gave a
  written number only to a bar some pass plays, so render at first worked
  out each line's first written number itself, recounting `parse.lines`
  with a copy of the parser's rules for systems, dropped lines and excluded
  lines (`writtenStarts`). That copy was wrong twice in review (a system
  counted by its longest line, and a one-line system whose only line is
  `dropped`), and two more classes were still wrong when it was removed:
  - a system with no reference line (every line `invalid` or `dropped`),
    counted by the system's first line where the parser counts its first
    stream's own line: two excluded lines with different pipe counts, the
    first declared part's written second, or a dropped bar line first and
    that part's excluded line after it;
  - a part's own view where that part's lines in a system are left out or
    excluded and another part's line is the reference: with `part: "Pno"`,
    `Gtr | C | D |` over `Pno.RH | G |` (Pno.RH's one bar, so `dropped`)
    was counted by main's recount (`writtenCount`) from Pno.RH's line,
    which as a dropped bar line it counted as writing no bars, not by
    Gtr's line, the system's reference, with its two; so the next row, `| E | Coda | F |`, drew `6: F | F` for
    `5: E | 6: F`.

  In both, a later row whose first bar no pass plays was numbered off by
  the difference and its cells drew other bars. Render is not meant to
  derive anything musical, so the recount is gone (2026-11-29): the parse
  gives each bar line its `firstWritten` (barmark's grammar A.7), the
  number its first bar has in the parser's own numbering, played or not,
  and `cellBars` takes each cell's bar by that number plus the cell's
  place among the line's bars. Those charts now draw the parser's numbers.
  A row no pass plays still shows no number in written mode, as before.
  Where an extract and the chart number differently, an extract's
  `firstWritten`s are its own bars' numbers, so a part drawn alone still
  pairs each cell with its bar (the places they differ are the next
  entry's open questions).

### Where an extract numbers its bars apart from the chart (2026-11-29, barmark)

- **The symptom.** Checking every part's and line's extract against the
  whole chart, `firstWritten` by `firstWritten`, four kinds of chart give
  an extract numbers the chart does not have (three of count, one of
  presence). They are recorded here, not
  endorsed: each is an open question for Kevin.
- **The cause.** The chart numbers its bars by its first part's stream
  (its first line, when it writes lines); `extractPart` numbers by the
  extracted part's own stream. Mostly the two agree, because in a system
  every stream counts the same reference line. Where they need not:
  1. **A system with no reference line** (every line excluded or
     dropped): each stream counts its own line there, an excluded line's
     `written` or none for a dropped bar line, so two parts whose lines
     write different numbers of bars number the bars after the system
     apart.
  2. **A `%` straight after a pickup in one part's line.** In
     `Pno.RH | [1/4] Fm |` / `| % | Gm |` / `Pno.RH | Am |` /
     `Pno.LH | {C3} |` (4/4), RH's `%` copies its short first bar, so RH,
     and the chart, have no pickup and count 1, 2, 3, 4;
     `extractPart(text, "Pno", "LH")` reads a short bar then a full one, a
     pickup, and counts 0, 1, 2, 3. The chart and the extract disagree on
     `pickup` itself.
  3. **Lines past a part's share** in a very long chart of many parts
     (`expand`'s limit): the chart's parts stop reading there and those
     lines have no `firstWritten`, while an extract, one part, reads on
     and numbers them.
  4. **A part's dropped line that writes no bar, under a reference that
     writes bars**: a difference of presence, not of count. In
     `part: Gtr = Guitar` / `part: Bs = Bass` / `| A |` / `Gtr | C | D |` /
     `Bs | ... |` / `| B |`, the chart's line 5 has no `firstWritten` (it
     writes no bar), while `extractPart(text, "Bs")` reads a stand-in there
     with the reference's two bars and gives line 5 `firstWritten: 2`. The
     numbers after the system agree (`| B |` is 4 in both).

  A related corner, kept as it is (the rule is "absent on a line that
  writes no bar"): when that dropped line is the first part's, written
  after the reference (`Bs | {C2} | {D2} |` then `Gtr | ... |`), the
  chart's played bars 2 and 3 are tacet bars on line 5, which has no
  `firstWritten`. So a played bar's `line` can name a line with no
  `firstWritten`: a host pairing played bars with lines must take a bar's
  number from `PlayedBar.written`, which is always there, and not assume
  its line carries one.
- **The questions.** Should every stream count a system with no reference
  line the same way (the first part's, say), so an extract always numbers
  as the chart does? Should an extract take the chart's `pickup`, rather
  than decide its own from its own first two bars? No change until Kevin
  decides.
- **Where it lives.** `packages/barmark/tests/chart/first-written.test.ts`
  pins cases 2 and 4 and the related corner as they are today, and its
  generated-chart check skips the chart-to-extract comparison for cases 1
  and 2 and allows case 4's difference of presence and nothing else.
  Case 3 needs a thousand parts: "a line past a part's share of the
  lines" pins both sides, the chart's line with none and the extract's
  numbered.
  Render draws a part's own view from `extractPart`, so there a part's
  bar numbers are the extract's: in these charts a part drawn alone can
  number its bars apart from the full chart, each cell still paired with
  its own bar.

### A D.S. or D.C. return is a second occurrence of the heading it lands in (2026-11-28, render)

- **The symptom.** With played bar numbers, the rows a `D.S. al Coda`
  returns to showed only their first pass, and the coda after the return
  showed no number at all.
- **The cause.** The parser records the return as another
  `SectionOccurrence` with the same `line` as the heading (and `replayOf`
  that line too), not as a replay heading of its own. The grid draws a
  heading once, from the first occurrence with its line, so the return's
  bars were outside the occurrence the rows were drawn for. Written
  numbers never noticed: a row with no bar in its occurrence falls back to
  the bars its line plays anywhere.
- **The fix.** Played numbers read every occurrence sharing the drawn
  heading's line (`heardOn` in `packages/render/src/model.ts`); a replay
  heading has its own line, so its passes stay its own.

### First-in-first-out pairing never heals from one unmatched note-on, so a line is tried on both pairings (2026-11-19, @barmark/midi)

- **The symptom.** After a line's notes were paired first in, first out
  (so a pitch struck again a few ticks before its previous note-off keeps
  both lengths), a line of 64 quarters whose first E2 had no note-off, or
  a doubled note-on with one note-off, imported as chords with
  `harmony-from-melody`, silently; the commit before had read it as the
  line.
- **The cause.** Under first in, first out, the unmatched note-on is
  always the oldest of its pitch: each later note-off of that pitch ends
  the note before, so every later note of the pitch rings to the next
  one's off, under everything between, and the line test fails on
  "struck under a ringing note". MIDI 5.2's pairing (a re-strike ends the
  note before) heals at the next strike.
- **The fix.** The line test runs on the first-in-first-out notes and,
  when they are not one line, on MIDI 5.2's; the line is read from the
  pairing that passed (and its lyric rows get those notes). Only when
  neither is a line does the chord reading run. The second pairing
  reports into a scratch report, so nothing is said twice.
- **Where it lives.** `packages/midi/src/import/index.ts`
  (`lineReading`), `packages/midi/tests/import-line.test.ts` ("a line is
  tried on both pairings").

### A bar cut by a time signature is written in a rounded meter, so a beat keeps two clocks (2026-11-19, @barmark/midi)

- **The symptom.** In review, a line in a file with a time signature off
  the sixteenth grid put the points after the cut where the chart does
  not play them: the self-check's times and the silences measured
  disagreed with `perform`.
- **The cause.** `gridOf` cuts a bar at a time signature inside it and
  writes the cut bar in a meter rounded to sixteenths (`cutMeter`), so
  the bar's span in the file and its length in the chart differ, and
  every later bar starts at a different tick on the two clocks.
- **The fix.** A beat keeps both: `start`, where it begins in the file,
  which places and fits the attacks, and `at`, where it begins in the
  chart (the meters before it summed), which `pointTick` uses and
  `perform` plays. Stretching the bar instead would misread played
  sixteenths.
- **Where it lives.** `packages/midi/src/import/quantize.ts` (`Beat.at`,
  `pointTick`), `packages/midi/tests/import-quantize.test.ts`.

### Silences compared after dividing by 3 came out an ulp under a beat (2026-11-19, @barmark/midi)

- **The symptom.** A one-beat silence between triplet points was
  sometimes held instead of rested: at ppq 1024 (and 100) in 4/4, the
  figure on 0–341, 341–469 and 1707–2048 read `A_A_h h_h_A R r` where the
  rule gives `A_A_R r_r_A R r`; the same figure a beat later read right.
- **The cause.** A point's time is `at + point * length / parts`, and a
  division by 3 or 6 is inexact in floating point, so the difference of
  two third-points could fall an ulp short of one beat, and
  `silence < length` held.
- **The fix.** Silences are measured in twelfths of a tick:
  every division (1, 2, 3, 4, 6) divides 12, so
  `12 * at + point * length * (12 / parts)` is exact, and the test is
  `silence < 12 * length`. Compare without dividing when the divisors are
  known.
- **Where it lives.** `packages/midi/src/import/ends.ts` (`twelfths`),
  `packages/midi/tests/import-ends.test.ts`.

### A shape's `base` is not ChordPro's `base-fret` (2026-11-19, @barmark/lyricsheet)

- **The symptom.** `{define: Cm base-fret 1 frets x 3 5 5 4 3}` made the
  reference `chordpro` print `Fret position 5 exceeds diagram size 4`.
- **The cause.** `@barmark/fretboard`'s `Shape.base` is the first fret of a
  five-fret diagram, and it is 1 for any shape up to the fifth fret; ChordPro's
  diagram has four frets from `base-fret`, so `f - base + 1` can reach 5.
- **The fix.** `frets()` in `packages/lyricsheet/src/export/defines.ts` takes
  its own base: 1 when the highest fret is 4 or less, else the lowest fretted
  fret (a shape spans at most three), so `Cm` is `base-fret 3 frets x 1 3 3 2 1`.
  `tests/defines.test.ts` sweeps over a hundred shapes for it.

### Pulling a bare `add` out of a chord name changed its root (2026-11-14, barmark)

- **The symptom.** `Cadd9b13` read as `Cb13(9)`, a C♭ chord with no C in
  it, and `Cadd9#11` as a C♯ chord; it had done so since bare `add9` was
  accepted. Making `add` an alias before every tone (`Cadd13b9`,
  `Caddb6b9`) multiplied the shape.
- **The cause.** `normalizeSymbol` takes the root off, pulls each bare
  `add` out of the rest, and joins the root back to what is left. With
  `add9` gone, the `b` of `b13` sat straight after the root letter, and
  the tokenizer's root pattern (`[A-G][#b]?`) read it as the root's own
  accidental. Each step was right on its own; the join was not checked.
- **The fix.** When a bare `add` was pulled, the root has no accidental and
  what is left starts with `b` or `#`, the symbol is an error suggesting
  the items in one parenthesis (`C(9,b13)`), offered only when that reads:
  `addThenAlteration` (with `offered` and `eachAdded`) in
  `packages/barmark/src/chords/parse.ts`, tests in
  `tests/chords/flat-sixth.test.ts` ("a bare add never changes the root").
  A bare `omit`/`no` cannot do this: it is taken only at the end of the
  name, so nothing is joined after it. The general lesson: when a
  normaliser removes text and re-reads the join, test what the join
  brings together.

### A cost summed in floating point made equal costs unequal (2026-11-13, @barmark/fretboard)

- **The symptom.** The finder breaks ties between equal-cost shapes by
  their text, so the same chord always gets the same shape. For some chords
  the tie-break did not decide: shapes whose costs should have been equal
  came out in cost order instead (8 of the 660 vocabulary chords' top-ten
  lists).
- **The cause.** The cost was summed in floating point. The expression's
  order is fixed, but two shapes with equal true cost got different
  totals because their terms differed (for example 7.6000000000000005
  against 7.6), so they compared unequal.
- **The fix.** The cost is whole tenths, an integer, so equal costs are
  equal and the tie-break by `shapeText` runs. Compare a rank by integers
  or by an exact rule, never by a float sum. Where it lives:
  `packages/fretboard/src/finder.ts`.

### The bass and the top note are the lowest and highest pitch, not string (2026-11-13, @barmark/fretboard)

- **The symptom.** The design's wording said the bass is "the lowest
  sounding string". Read that way, `x60563` passes as `Ebmaj13`: its lowest
  string played is the Eb, but the open D string above it sounds below it.
  The finder never did this (its bass check used the lowest pitch from its
  first commit). What did slip was the top-note bonus, which first read the
  highest sounding string: it counted the root "on top" when an open B
  sounded below the root on the string beside it (`Db5(7)`).
- **The cause.** Strings are not in pitch order once frets are added: an
  open string can sound below, or above, a fretted neighbour.
- **The fix.** The top note is the highest PITCH, and the bass the lowest
  sounding NOTE, in the finder, in `soundsChord` and in the oracle test.
  The design's wording was corrected to match (§2.3). See
  `packages/fretboard/src/finder.ts`.

### Two packages that each work out the same length will disagree: use one expression (2026-11-13, `@barmark/listen` 0.2)

- **The symptom.** `gridFromBeats` reported a pickup the chart did not
  have, or one of another length. A tracker that counts two beats a bar
  (labelled 4/4) had its one leading beat reported as `beats: 1` and
  written `[2/4]`; twelve beats a bar, and a lone beat more than a bar
  early, were reported as pickups and ignored by the builder
  (`pickup-ignored`).
- **The cause.** The design had listen count the beats before the first
  downbeat, and required bar one to be a usual bar so the count would
  "stay in step" with `@barmark/sync`. But sync's `readPickup` never sees
  the count: it takes only the pickup's start and measures the gap
  against bar one's own length, in the meter's units. A count and a
  measure agree only where the label is the count and the leading beats
  keep bar one's pace. The task review found it by putting seeded
  readings through the builder, not by reading either side.
- **The fix.** Listen measures the pickup with the builder's own
  expression on the same numbers (`k = round(gap / (bar one / units))`,
  `packages/listen/src/beats/grid.ts`), and `pickup.beats` is in the
  chart's beats. `tests/beats-pickup.test.ts` puts a seeded sweep through
  `chartFromDetections` and asserts the two agree. The rule for next
  time: when one package reports what another will write, either pass the
  value across or compute it by the other's expression, and test the pair
  together.

### A copy made so input is read once drops what it does not name (2026-11-13, `@barmark/listen` 0.2)

- **The symptom.** After a fix made `chartFromBeats` read the caller's
  chords once, every slot's confidence in the confidence record was 1.
  The chart's text was unchanged, so no test noticed.
- **The cause.** The fix handed the builder the copy `findGrid`'s reader
  makes of each run, and that reader copied the four fields the grid
  uses (`start`, `end`, `label`, `symbol`). The builder also reads
  `confidence`. `chartFromRecording` did not have the loss only because
  it passes the caller's own object to the builder (and so reads it
  twice).
- **The fix.** `readRun` copies `confidence` as given
  (`packages/listen/src/grid/grid.ts`), with a test on the record. When a
  reader's copy starts feeding a second consumer, check what that
  consumer reads; a field list is a contract with every reader.

### A second copy of the compound-meter rule drifted from the grammar (2026-11-12, @barmark/musicxml)

- **The symptom.** A chart in 15/8, 6/16 or 12/16 exported a dotted
  metronome mark and a `<sound tempo>` three times too fast, and
  round-tripped through MusicXML at three times its tempo.
- **The cause.** `packages/musicxml/src/directions.ts` decided
  compound-ness with its own test (`n > 3 && n % 3 === 0 && d >= 8`),
  wider than grammar 2.1's "6/8, 9/8 and 12/8", while barmark's exported
  `beatsOf`, which the import already used, follows the grammar. The
  export and import of the same package disagreed, and only a round trip
  in an unusual meter showed it.
- **The fix.** `directions.ts` derives the beat from `beatsOf` (a meter
  is compound where `beatsOf(m) !== m.n`). Every other compound test in
  the workspace already reads `beatsOf`, except `@barmark/midi`'s
  `perform/swing.ts`, which spells out the same three meters and so
  agrees. A meter's beat is barmark's question: read `beatsOf`, never a
  local rule.

### The warping's path can skip the reference's first frame (2026-11-10, @barmark/listen dtw)

- **The symptom.** The planned property "the path starts at reference
  frame 0" failed on seeded pairs: many paths start at frame 1.
- **The cause.** The app's `fillRow` lets a cell in row 2 take the (2,1)
  step from row 0 (`older` is row 0 there, all zeros with subsequence and
  0 at column 0 without), so the path's first point is frame 1 and frame
  0 is stepped over. The app does the same: 322 of 816 warpings in Task
  11's bit-identity check start there, on both sides alike. Without
  subsequence the recording's first frame can be skipped the same way by
  a (1,2) step.
- **The fix.** None: v1 is a port. `dtw.test.ts` asserts the start is
  frame 0 or 1 (and, without subsequence, `[0, 0]`, `[0, 1]` or
  `[1, 0]`), and that some seeded paths do start at 1.

### An unreadable chord loses its whole bar line, not one slot (2026-11-10, @barmark/listen chartPadBars)

- **The symptom.** The listen design (§6.3) says a stored chart carrying
  one of the seven spellings barmark 0.22 does not read (`CM7`, `CSus4`,
  `CmMaj7`, `CmM7`, `C69`, `C(7)sus4`, `C−7`) gets a `?` slot that holds.
  It does not: `| F |\n| CM7 |\n| G |` plays two bars, F and G, with an
  error on line 2.
- **The cause.** barmark reads a line with a token that is not a chord as
  not a bar line at all, so every bar on it is gone. The app's adapter
  behaves the same, because it parses with barmark before its `SPELLINGS`
  rewrite ever runs, so the equivalence holds; the rewrite only ever
  helped `chordPitchClasses` on symbols that had already parsed.
- **The fix.** At first none in the port: `bars.test.ts` asserted the
  line's bars were lost. barmark then fixed the cause itself (PR #250,
  the entry below): the bar is kept, the slot reads as unknown harmony
  `{ kind: "unknown", text }` and holds, as §6.3 first said. `bars.test.ts`
  now asserts that. The app's adapter still drops the line, which is a
  §11.3 row for the equivalence (Task 16).

### The MusicXML export reads repeats again from the lines (2026-11-10, @barmark/musicxml)

- **The symptom.** With endings continuing onto further lines (grammar
  5.1), barmark played `|: C |`, `|1 D |`, `| E :|`, `|2 F |`, `| G :|`,
  `|3 A |` in the right order, but the export wrote the first `:|` as
  `times="2"` while the second said 3.
- **The cause.** `measures.ts` doesn't take barmark's pairing of repeats
  and endings (`repeats.ts`, not exported); it walks `parse.lines` again,
  with its own copy of the lines that may sit between endings, and
  `passes` stopped at the first line that wasn't an ending, a
  continuation line.
- **The fix.** The parse tree marks a continuation line (`continues`), and
  the export reads an ending's passes as `ending ?? continues`
  (`endingOf`), in `passes`, `countLine`, `endsBracket` and the ending
  marks (`packages/musicxml/src/measures.ts`). Any change to what a
  repeat or ending spans must touch both walks; the parse-tree field keeps
  them from drifting further.

### One unreadable chord dropped its whole line, so a chart played short (2026-11-10, barmark)

- **The symptom.** Porting the listening tool, a chart with one `CM7`
  played shorter than its recording: every bar on that line was gone, so
  everything after it was early.
- **The cause.** `parseBarLine` treated every error alike: any error, a
  chord symbol it couldn't read included, made `bars` null, and the line
  was excluded. The error was reported, but play order, timing and every
  export silently lost the line's bars.
- **The fix.** Kevin's decision: an unreadable slot (chord symbol, note
  set, voicing, syllable or mark) is still an error but becomes unknown
  harmony with the author's `text`, `{ kind: "unknown", text: "CM7" }`;
  only an error in the bar line's structure, where the bar count itself is
  unknown, drops it. The slot reader is its own function, `slotReader`,
  with two ways to report: `error` breaks the line, `unread` keeps the
  slot (`packages/barmark/src/chart/barLine.ts`; grammar principle 4,
  2.3; `packages/barmark/tests/chart/unreadable-slots.test.ts`). Tests
  that used `Hm` to make a line fail now use a structural error.

### A passing tone at exactly a quarter of the chord named a 9th (2026-11-08, @barmark/midi import)

- **The symptom.** A fill of eighths D5 E5 F5 E5 D5 from beat 2 over a
  held C triad read `C(9)`, and a C chord's pedal ringing one beat into
  an F bar read `Fmaj9` (Task 12 fix round 3's probes); each is a chart
  no one would write.
- **The cause.** Spec 5.5's passing-tone rule dropped a pitch class
  sounding *under* a quarter of the strongest one's weight
  (`w >= PASSING * strongest` kept it). The fill's D sounds 480 of the
  bar's 1,920 ticks, the pedal's C E G one beat of four: exactly a
  quarter, so each was kept. Common figures land on the threshold
  exactly, because they are made of the beat the bar is made of.
- **The fix.** `keptOf` in `packages/midi/src/import/segments.ts` keeps
  a pitch class only when `w > PASSING * strongest`: a tone at a quarter
  or under is passing, so a note must sound more than a quarter of the
  segment to be a chord tone (Claude's ruling, fix round 4, 2026-11-08;
  spec 5.5, "Claude's calls" 17). `import-segments.test.ts` pins both
  sides (481 ticks of A over a C bar is `C6`, 480 is `C`), the fill and
  the pedal. Cost: a real added tone held exactly a quarter of its chord
  is dropped. Spec 5.5 makes a change of either tuned number (the 16th
  attack window, the quarter) a FINDINGS entry; this is that entry.

### Half-length bars skewed a derived tempo (2026-11-07, @barmark/sync)

- **The symptom.** Built from Stem Shovel's ChordMini grids, Letter Lands
  came out `tempo: 141` and Eat All the Clocks `tempo: 130`; the corpus
  charts say 132 and 120. No synthetic test had shown it.
- **The cause.** The reference's bar rendering leaves many half-length
  bars: 24 of 76 bars in Letter Lands and 22 of 86 in Eat, at half the
  main cluster. A share that size, all on one side, pulls the median down
  onto the short end of the main cluster.
- **The fix.** `gridTempo` (`packages/sync/src/build/marks.ts`) folds before
  the median: a bar under 0.6 times the plain median counts as half a bar
  (its beat length doubled), one over 1.6 times as two (halved). It gives
  132 and 120 on the real grids, and `real.test.ts` pins the charts. No
  diagnostic was added for an uneven grid; that would change the spec.

### Syllables drawn as rows of their own drifted off their notes (2026-11-06, @barmark/render)

- **The symptom.** The first draft drew each verse as a row under the
  melody row, its slots built like the melody's. In Chromium, bar 2 of
  Amazing Grace put "ing" 13px right of its B (`render.pw.ts`, "lyrics").
- **The cause.** A bar's slots are `flex: 1 1 0` with `min-width:
  max-content`, so they share a bar equally only when it has room to
  spare. A bar column is exactly as wide as its widest row's content, so
  the row that sets the width has no slack: each slot keeps its own
  content's width, and the pitch row and a verse row, with different
  contents, split the same width differently.
- **The fix.** Each note of a singing line is a column (`.bm-sung`): the
  pitch name, then one line per verse, so a syllable is under its note
  however the bar is laid out or wrapped. The singing bar's body is a
  grid of `1fr` columns, which sizes every column to the widest one:
  slots are spaced by beat, and the chord row above, sharing the bar
  column, gets the slack to space its chords the same way. A lyric row on
  no melody went the same way in review: drawn as a row of its own, it
  wrapped at different bars from its chord row on a phone (words under no
  chord), so its lines now sit inside the bars they cover.

### The spec's lead sheet read as two systems with no diagnostic (2026-11-06, barmark)

- **The symptom.** The voice-and-lyrics spec's Amazing Grace, a bare
  `Vox` chord line over `Vox.Mel`, parsed cleanly into 10 bars: the
  chords played first, then the melody, and `lyrics 2:` covered only
  the melody line.
- **The cause.** Grammar 7.6 said a part writes its lines or its bare
  line in a system, not both, and `systems.ts` started a new system when
  they met. The spec was written and approved against what part lines
  "already" did, and nobody parsed its example until building verses.
  Every line read cleanly, so nothing warned.
- **The fix.** Kevin amended 7.6: named lines written after their
  part's bare line join it, the bare line first, `""` in
  `DeclaredPart.lines` (`claimsOf` in `systems.ts`, `checkLines`). A
  first cut let a bare line join named lines before it too, which
  silently changed `Pno.RH`/`Pno.LH` then `Pno` from one after the other
  to together; only a bare line written first joins now. A spec example
  belongs in a test as soon as the spec is approved.
- **The same gap in the export.** MusicXML's `voicesFor` placed lines by
  index, so the new `""` line took voice 1 on the upper staff: the lead
  sheet came out as a slash voice with the melody as voice 2, stems
  down, and a piano's chord line pushed its right hand onto the lower
  staff, in every system, even those without the bare line. A bare line
  beside named lines is now `<harmony>` over the first named line, or
  the next upper-staff voice when it writes notes (`bare.ts`,
  `bareAlone` in `score.ts`). A new line kind needs checking in every
  place that numbers lines, not just where it is read.

### Timing alone can't tell comping from a melody; pitch motion can (2026-11-06, MusicXML import)

- **The symptom.** The first melody-in-thirds rule (a bar's attacks are
  voicings only on chord changes or beats) dropped ordinary comping: a
  Charleston, stabs on the and of 4, eighth-note rock or 6/8 comping, and
  a push into the next chord all came in as chords alone. One push in
  bar 15 of a 16-bar part cost all 15 bars their voicings, and the
  warning listed bars 2, 3, 4, never 15.
- **The cause.** Syncopated comping and a melody both attack between the
  beats, so timing alone can't separate them. What separates them is
  motion: comping re-strikes the voicing it holds, a melody changes
  pitch. And the rule was applied to the whole part, where the spec
  said per bar.
- **The fix.** An attack off the changes and beats makes its bar a
  melody's only when its pitches differ from the voicing sounding in
  that line (a chord change clears it) and it isn't a push (an eighth
  or sixteenth before a change, holding into it, or tied over the bar
  line into a chord on the next downbeat). The rule is per bar: a
  melody bar writes its chords alone and the warning names it.
  `melodyBars` in `packages/musicxml/src/import/melody.ts`, used by
  `decide` in `parts.ts` and read per bar by `readLine` in `cells.ts`
  (`Reading.melodyBars`). Tests in `tests/import/import.test.ts`,
  "comping off the beat stays voicings".

### Two labelled systems in a row join into one, and still parse cleanly (2026-11-06, MusicXML import)

- **The symptom.** Trading fours (the guitar's four bars, then the
  piano's) imported as `G | A | B | C | D |` over `P | E | F | G | A |`:
  both parts playing bars 1 to 4 together, bars 5 to 8 gone. A part
  entering after four bars came back playing the first four. The chart
  parsed without an error, so the importer's self-check (parse, look for
  errors) passed it.
- **The cause.** Grammar 7.4 joins consecutive labelled lines into one
  system until a label repeats; blank lines don't separate them. A
  system whose first row (in score order) names a part the system before
  didn't write joins that system.
- **The fix.** Where nothing else (a heading, a directive, text, lyrics)
  stands between two labelled systems and the second would join the
  first, the importer writes `---` between them. At first it wrote a cue
  as a text line, naming who stops (`G tacet`) or, when nobody stops,
  who starts (`G enters`), since text lines have no musical meaning
  (grammar 1) and the other options (a resting part's line of `--` or
  `N.C.`, or a restated directive) each change the music or the score's
  marks. The grammar had no silent system separator; Kevin added one
  (2026-11-06): a line of three or more hyphens ends a labelled system
  and means nothing else, and the importer now writes it instead of the
  cue (`separator` in `write.ts`). And the guard: `writeChart` now plays
  the chart back (`selfcheck.ts`) and compares every part's line, bar by
  bar in play order, with the cells it meant to write; any difference is
  an "importer bug" error. A property test (`tests/import/property.test.ts`)
  runs random multi-part scores through it. Its first run found three
  more charts that didn't read back as written: a bar written in played
  order (after a jump) starting with `/`, holding a bar that no longer
  comes before it (now the held chord is written again); `%` copying a
  bar with a one-bar meter, which every line of a system must write; and
  a part whose first system of two lines left out its first line, so the
  reader took another line as the one carrying the harmony (grammar 7.6
  orders lines by that system; now it writes all of them there). The
  reviewer's fuzz then found one more: after a section written as a
  replay, each part's next bar restates the chord it held, but the
  parts had been merged into one tutti line before the writer knew a
  replay came first, so both played the first part's chord. Parts are
  now tutti only if they also agree with every leading hold restated
  (`playingOf` in `rows.ts`).

### Jumps written only as words don't reach the played order (2026-11-05, MusicXML import)

- **The symptom.** A score whose "D.C. al Fine" or "To Coda" is plain
  words, with no `<sound dacapo>` or `<sound tocoda>`, imports with its
  direction cells, but if its repeats can't be paired and the score is
  written out in played order instead, the jump isn't taken: the
  written-out chart plays the bars once, in written order.
- **The cause.** The played order (`playedOrder` in
  `packages/musicxml/src/import/order.ts`) follows what a program plays,
  the `<sound>` attributes; words name a jump only for a reader, and are
  read as direction cells later (`marks.ts`).
- **The fix.** None yet: it only matters for a file that both writes its
  jumps as words and has repeats barmark can't write. The written-out
  chart's warning says it was written out; the jump's cell is still on
  its bar. If such files turn up, `playedOrder` could take the jump the
  words name.

### A chart can't write a directive inside, or between, endings (2026-11-05, MusicXML import)

- **The symptom.** An imported score with a meter or tempo change in a
  second ending had nowhere to put its `time:` or `tempo:` line: an
  ending is one bar line, and only text and credits may come between
  endings (grammar 5.1), so the line made the chart an error.
- **The cause.** The grammar ties directives to whole lines; scores
  change meter and tempo anywhere.
- **The fix.** The importer (`packages/musicxml/src/import/endings.ts`)
  writes a meter change there as one-bar meters (`[3/4]`) and moves any
  other directive to the bar after the endings, with a warning. A grammar
  gap for Kevin, like the next: a text line that would read as something
  else (`| la |`, `key: G`) has no escape, so the importer prefixes a
  backslash, which barmark keeps as text (`text.ts`), only when the line
  would not read as text at all; a text line that merely warns
  (`Chorus:`) stays as written. Whether barmark should have its own text
  escape is a grammar question for Kevin.

### A new grammar section breaks the site before its parser is on npm (2026-11-04, sustain pedal)

Symptom: grammar 2.9 (pedal marks) failed the site's required check: its
coverage test wants a guide row for every grammar section, and a row's
example is parsed by the barmark the site installs from npm, which can't
read `+G` until the release. Cause: the grammar lives at the repo root
and changes with the parser; the site runs the published one. Fix: the
coverage test's `PENDING` lists a section with the release that brings
it, and fails once the site installs that release without its row
(`site/tests/coverage.test.ts`).

### The sounding fixture named grammar examples by position (2026-11-04, sustain pedal)

Symptom: adding grammar 2.9's example failed "grammar block 8/13/14
sounds as it did" though nothing sounded different. Cause: grammar blocks
were named by their index, so a new block renamed every later one. Fix:
blocks are named by a hash of their text (`packages/musicxml/tests/charts.ts`);
the regenerated fixture's twelve old entries were checked identical under
their new names.

### Dorico files a chart's credits under Flow 1, not the project (2026-11-05, musicxml)

Symptom: Dorico showed the title but no composer, lyricist, arranger or
copyright, and Project Info's project fields were empty. Six encodings
through mac-bench changed nothing on the page: `creator`/`rights`
(what the export writes), a `movement-title`, typed page `<credit>`s,
positioned ones, untyped ones. Cause: Dorico does import them, from the
export's own `creator` and `rights`, but into Flow 1's information
(Kevin checked Project Info); the default first page prints project
fields only. A `movement-title` becomes the flow's title. Steinberg's
forum reports the same. No MusicXML route to the project fields turned
up, and none of Dorico's MusicXML import preferences touch it. Fix:
none in the export; the package README's "In Dorico" section says to
copy Flow 1's fields to the project.

### Dorico drops a leading word "a" from direction text (2026-11-05, musicxml)

Symptom: a heading "A" never showed in Dorico while "B" did; "A section"
showed "section". Found by mac-bench's Dorico checks, bisected in a few
runs: transposition, bold and bar 1 made no difference; "A." and "Ab"
showed; plain "a tempo" became Dorico's tempo mark. Cause: Dorico's import
reads a leading word "a" as the article in "a tempo" and strips it. Fix:
chart text written as words holds that "a" to the next word with a
no-break space (`ownText` in `packages/musicxml/src/directions.ts`);
barmark's own "a tempo" stays plain so Dorico still recognises it.

### Dorico ignores `system="only-top"` (2026-11-05, musicxml score marks)

Symptom: with every part writing the headings under MusicXML 4.0's
`system="only-top"`, Dorico still showed "Verse" and "Bridge" over every
staff, where they ran into the piano's Ped. brackets. Cause: Dorico's
import doesn't read the attribute; each part's direction becomes staff
text. Fix: the score's marks are written in the top part only
(`MeasureContext.score` in `packages/musicxml/src/measure-xml.ts`), the
attribute kept for programs that read it; spec section 5 amended.

### Dorico doesn't reliably hide a `print-object="no"` rest (2026-11-04, musicxml two staves)

Symptom: Morning Song's piano, exported with a hidden whole-bar rest on
the lower staff of every slash bar, showed the rest in bars 1–9 and an
empty staff in bars 13–16, with identical XML in both. Cause: Dorico's
import decides for itself; we couldn't find a rule. Fix: the rest is
shown (`measureRestXml` in `packages/musicxml/src/measure-xml.ts`), as a
piano chart would engrave it; spec section 5 amended.

### Dropping a broken line can change what its neighbours mean (2026-10-31, chart parser)

A bar line with an error was simply left out of the document, so a
section whose only bar line failed had no bars and became a *replay* of
an earlier section with the same name, playing those bars with no
warning. Broken lines now stay in the document as `{ kind: "invalid" }`
lines (`src/chart/types.ts`), which count as written content and are
printed back as written. When error recovery removes something, check
whether its absence is itself meaningful.

### An `index.ts` that re-exports can hide an import cycle (2026-10-31, printer)

`print.ts` imported `parseChart` from `./index.js`, which re-exports
`print.ts`, so the two modules imported each other. It worked only
because no top-level code ran first. `parseChart` moved to its own module
(`src/chart/parse.ts`). Import from the defining module, never from the
package index, inside the package.

### Two rules naming "the first line" must name the same one (2026-11-04, grammar 7.6)

The final review of part lines found that `format` could break a valid
piano chart. Score order was the order lines first appear, but the line
allowed chord symbols was the first *written* in each system. A piano
intro for the left hand alone made `Pno.LH` first in score order, so the
canonical form sorted LH above RH in the verse, and the RH's chords then
failed the notes-only rule; MusicXML put the LH on the treble staff.
Each rule's tests passed on its own. Kevin's fix: score order comes from
the part's first system writing two or more lines, and the harmony line
is the first in score order (`lines.ts`, `scoreOrder`). The lesson:
when two rules each define "first", test a chart that tells them apart,
and round-trip it through `format`.

## Tooling

### Some hosted runners start with no Ubuntu package source, and a retry on the same machine cannot help (2026-12-11, CI)

**Symptom.** Three install steps failed in two days and each passed when
the job was run again: Playwright's `install --with-deps` in `site`
(2026-12-10 00:50 UTC) and in `browser` (14:32), and `apt-get install
libxml2-utils` in `test (1)` (16:54), which printed `E: Unable to locate
package libxml2-utils`. The third was on a release's merge commit, so the
release check refused the commit ("ci has not passed on this commit") and
the release stopped until the job was run again.

**Cause.** GitHub's, and open upstream: actions/runner-images#15501. On
some runners hosted in AWS with image ubuntu-26.04 20261207.23.1,
`/etc/apt/sources.list.d/ubuntu.sources` is zero bytes. apt then knows
only Microsoft's repository. `apt-get update` succeeds all the same (it
contacts `packages.microsoft.com` and nothing else), and every Ubuntu
package is "Unable to locate". Over the last 14 `ci` runs, 102 jobs that
install a package: 91 on Azure, none failed; 11 on AWS, 3 failed. The cloud
is in each job log's first lines ("Runner Image Provisioner", `Cloud:`).
The time from the job's start to the step made no difference (8 to 31
seconds, failures at 12, 12 and 31).

**What we nearly did.** The plan was "update the package list before
installing, and try the step again once". Neither would have helped:
Playwright already runs `apt-get update` and it had succeeded, and a
second try runs on the same machine with the same empty file. Running the
job again worked only because it landed on another machine. The failing
step's own output showed it (no line from an Ubuntu mirror), once it was
read beside a passing job's.

**Fix.** `scripts/ci-apt-sources.sh`, run with `sudo` before the first
install step of `test`, `browser` and `site`: when the file is there and
empty it writes the source again (through the runner's own mirror list,
which the failing machines have) and updates apt; otherwise it prints one
line and does nothing. A repair shows as a warning on the run.
`packages/engraver/tests/ci-apt-sources.test.ts` runs the script on
made-up machines and holds the three jobs to running it before they
install. It was tried on real runners by emptying the file first (a
throwaway branch): the install fails as above without the script and
passes with it.

**To remove.** When the upstream issue is closed and no run has shown the
warning for a few weeks: the script, its three steps and its test.

**Lesson.** Read a failed step's output beside a passing run's before
choosing a fix, and ask where the retry would run.

### What a chart keeps through Dorico and back, first full run (2026-12-08, `scripts/dorico-roundtrip.ts`, musicxml)

- **The run.** Dorico Elements 6.2.31 (`mac-bench dorico --health`)
  opened 18 charts exported with `exportMusicXml` (the seven examples,
  Amazing Grace's lead sheet and the ten `rt-` charts in
  `scripts/dorico-roundtrip-charts.ts`) and exported MusicXML again;
  `importMusicXml` read each back and `scripts/dorico-roundtrip-compare.ts`
  compared it with the chart in played order, the two charts' played
  bars aligned first. Ten play the same, chords by meaning (Greensleeves,
  Amazing Grace and its lead sheet, a pickup, first and second endings, a
  key and meter change, two verses with a melisma, altered chords, a
  fermata, a replayed section; Amazing Grace's lyrics differ, below);
  eight differ.
- **Kept everywhere:** every bar's chords by meaning wherever a part's
  chords were its own, keys, meters and changes of either, tempi, a
  pickup, first and second endings, fermatas, replays, melody lines,
  two verses of lyrics and their melismas.
- **Dorico's doing, known:** one part's chord symbols on every part
  (Morning Song's piano gets the guitar's chords, in its tacet bars too;
  `rt-two-parts`; Shenandoah's guitar pickup loses its `C` to the voice's
  none); a chord named from its kind and degrees (`G5(7)` comes back
  `G7(no3)`, 32 bars of Peaceful Dreams; `G7(#5)` comes back `Gaug7`;
  same notes, respelled); a repeat's play count (`x3`, `x5` come back as
  plain repeats: `rt-repeat-x3` loses its third pass, bars 9 to 12, its
  closing `G | D` kept; Peaceful Dreams' outro loses passes three to five,
  bars 141 to 152, its last bar kept; our "×3" words come back as words);
  jump words written again ("D.S. al Coda" as text).
- **Dorico's doing, new:**
  - *Words at one place are merged into one direction.* Blues in F's
    heading "Head" and its "swing", When the Saints' "Solos" and its
    "solos", come back as one `<direction>` with two `<words>`; the import
    then reads neither as a heading (the section is lost, the words stay).
  - *The swing `<sound>` is dropped*: Blues in F comes back straight, its
    word "swing" kept as plain text.
  - *A text line* (our `placement="below"` words) comes back above the
    staff merged with the bar's other words, so it imports as words on
    bar 1 (Shenandoah, When the Saints), not a text line.
  - *Typographic apostrophes*: `'Twas`, `'Tis` come back `‘Twas`, `‘Tis`
    (as in November).
  - *An `<extend>` after a hyphenated syllable is dropped*: Amazing
    Grace's verse 2 `ap-_/` comes back `ap-` (10 extends ours, 9
    Dorico's); the hyphen still carries the syllable on.
  - *Part abbreviations are numbered*: Morning Song's `Gtr` comes back
    `Gtr 1`, so the label is `Gtr1`.
- **Ours, a defect in the import (fixed since, `lead.ts`):** Dorico writes a
  To Coda and a D.S. al Coda that we put at the end of a bar as a
  standalone `<sound tocoda>` / `<sound dalsegno>` at the start of the next
  measure (with a bold "To Coda" or "Coda" beside its own symbol). The
  import makes each jump act one bar late, so the play order changes:
  - `rt-ds-al-coda` (8 written bars, `| C | F |` /
    `| Segno | Am | Dm | To Coda | G7 | C | D.S. al Coda |` /
    `| Coda | F | C |`) plays 12 bars instead of 10: two bars are added,
    back bar 7 (`F`) and back bar 10 (`G7`); To Coda moved from after bar 4
    to after bar 5 and D.S. al Coda from after bar 6 to after the added
    bar 7. The smallest chart that shows it.
  - When the Saints plays 74 bars instead of 72: an `F` added at back bars
    53 and 68; To Coda moved from after bar 18 to after bar 19, D.S. al
    Coda from after bar 52 to after the added bar 53.
  - *The cause is the place of the `<sound>`, not Dorico's words*
    (established in review): moving only our own two directions to the
    start of the next measure reproduces it, and so do bare `<sound>`
    elements there. `order.ts` (`walk`) and `marks.ts` (`addCell`) make a
    jump act at the end of the measure that holds it. Dorico's file
    validates against the XSD and is not ambiguous: offset 0 of the next
    measure is the barline.
  - *For whoever fixes it:* keep the fix narrow (a jump or To Coda
    `<sound>` at offset 0 acts at the end of the previous measure), and run
    it against the MuseScore fixtures.
  - The bold "To Coda" and "Coda" also come back as section headings
    (`## To Coda`, `## Coda` in the returned chart).
  - *Fixed:* in a file Dorico wrote, a jump, To Coda or Fine `<sound>`
    written at offset 0 of a measure, before any note, rest, harmony or
    forward, now acts at the end of the measure before, with the words
    there that spell it, unless the mark is in the first measure or the
    measure before ends in a backward repeat
    (`packages/musicxml/src/import/lead.ts`). Since 2026-12-11 a To Coda
    or Fine moves after a backward repeat too, unless that measure is in
    an ending: it acts only after the jump, when the repeat plays once.
    The rest of them (a D.C. or D.S. after a backward repeat, which moved
    there would be taken on the first pass; a To Coda or Fine after one
    inside an ending) stay on their own measure marked `enter`: play
    (`order.ts`) takes one on entering its measure, when it came through
    the bar line before and not to a sign, and the chart writes it where
    barmark plays it so: on a bar line of its own after the repeat
    (`BarInfo.trail`), or leading a later ending's bar line
    (`BarInfo.enter`). A bar line of cells alone belongs to the section
    above it, which decided three things: under the *next* heading the
    section would begin, play no bar and begin again after the jump;
    under `## Verse x2` it would be played on every pass, so that section
    keeps its `|: :|`; and a section it ends is no replay of one without
    it. Still a bar late: a To Coda or Fine on the segno's own bar. The
    review's random files (4,500, three seeds) found the new chart shape
    `|2 To Coda | F |` does not survive our own export: `exportMusicXml`
    writes a cell that leads a bar line at the end of the bar written
    before it, which for a later ending is the first ending's last bar,
    never reached after the jump (on main too, for a chart written by
    hand; the import had never written one). Fixed the same day: a To
    Coda or Fine that leads an ending's bar line sends the chart out in
    play order (`leadsEnding`, `packages/musicxml/src/measures.ts`), as a
    jump after a repeat's bar line already did. Other
    writers are read as
    before: ireal-musicxml writes a jump at the start of the measure it
    ends. Read
    from the saved files, `rt-ds-al-coda` plays 10 bars and When the
    Saints 72, as written; no other chart changed. The bold "To Coda"
    is no longer a heading and "D.S. al Coda" no longer comes back as
    text; the bold "Coda" still comes back as `## Coda`.
- **Ours, a limit of the import:** a heading in a file barmark didn't
  write is recognised only from the list in `marks.ts`, and Dorico writes
  headings as plain words: Peaceful Dreams' "Verse (Triads)" comes back as
  words, its section lost (`## Verse (Triads)` over one bar would show
  it; not run on its own).
- **Our script:** the first run sent all 18 files in one mac-bench call;
  the CLI's request gave up after about five minutes ("can't reach the
  helper … The operation timed out") while the helper worked on, its
  queue busy for twenty minutes more. The script now sends four files a
  call (`BATCH`) and does not retry a call that got no answer. Two jobs
  failed once at the Export dialog and passed on the second try:
  When the Saints ("the folder picker didn't go to the job's folder") and
  `rt-two-parts` ("MacBenchAX set: no text field 0").
- **The comparison, fixed in review:** the first report matched bars by
  their played index, so one bar inserted or lost mislabelled every later
  bar (`rt-repeat-x3` printed "bar 9: D became G" and the closing bars
  lost; When the Saints, 13 changed chords). The played bars are now
  aligned first (`scripts/dorico-roundtrip-align.ts`: a weighted longest
  common subsequence, the written bar number breaking ties among
  identical bars, paired by index and said so past 2,000 bars a side).
  Its headline compared chord names and called `rt-altered` (only
  `G7(#5)` respelled `Gaug7`) different; it compares meaning now. It
  also missed a later part's melody line, a gradual tempo change and
  WHERE a jump, ending or fermata sits: structure is now compared by the
  bar each mark acts on, and a moved mark is reported as moved. Sections
  are matched by their first bar; the feel is compared (Blues in F comes
  back straight). A test holds the headline and the list to agree.

### A week of "Dorico didn't open the file" was the Mac's screen saver, twice misnamed; and the Dorico page showed one chart twice (2026-12-08, corrected 2026-12-09, `scripts/score-dorico.ts`, mac-bench)

- **The symptom.** From 1 December every `mac-bench dorico` job failed
  with "Dorico didn't open the file within 30000 ms" while `--health`
  said `"dorico": "connected"`. A `--midi` job said "the frontmost app
  isn't one MacBenchAX may type into".
- **The cause (corrected 2026-12-09).** The Mac's screen saver. It starts
  after 20 minutes without input; `loginwindow`, which owns it, is then
  the app in front, and Dorico, still running and still connected, opens
  nothing behind it. It stops the moment anyone connects to the Mac's
  screen, so nobody ever saw it. The Mac's own log has every start
  ("starting screen saver due to user idle", at 1,200 s) and every stop,
  each stop at a moment someone connected; it ran unbroken from
  5 December 03:07 to 8 December 16:41 UTC. mac-bench's FINDINGS
  (2026-12-09) has the commands.
- **Two wrong diagnoses on the way.** First the lock screen: over SSH,
  `lsappinfo front` named `loginwindow` and `ioreg` showed
  `CGSSessionScreenIsLocked` true. The same output showed
  `IOConsoleLocked` false and the screen-lock setting off, which did not
  fit. Then a system dialog: Kevin connected, saw a permission dialog,
  closed it, and the jobs ran at once. But connecting had already stopped
  the screen saver, and the dialog was one window left open since the day
  the permission was granted. Both times the thing in view took the
  blame. What stops when you look cannot be found by looking: read the
  machine's log for the moment it started.
- **The check.** Before a Dorico run: `bin/mac-bench dorico --health`,
  which names the app in front and exits 1 when it is a system window
  (or, read only, over SSH:
  `lsappinfo info -only name "$(lsappinfo front)"`). `loginwindow` in
  front with nobody connected is the screen saver, and connecting to the
  Mac's screen stops it. mac-bench's helper holds the display awake to
  keep it from starting; its FINDINGS says what of that is confirmed.
  Report what the command printed, not a guess at the cause.
- **A second thing the run found: our script.** `score-dorico.ts` named
  its lead sheet `amazing-grace`, and `examples/amazing-grace.chart.md`
  arrived later with the same name. Each chart writes `name.musicxml`, so
  the lead sheet replaced the example: Dorico engraved the lead sheet
  twice (the helper wrote `amazing-grace-2.pdf`) and the example was never
  checked, with eight "ok" lines and exit 0. **Fix:** the lead sheet is
  `amazing-grace-lead-sheet`, and `distinctNames`
  (`scripts/score-dorico-page.ts`, tested in
  `packages/score/tests/score-dorico-page.test.ts`) refuses two charts
  with one name. A list built from a folder plus hand-added rows needs a
  uniqueness check wherever the name becomes a file name.
- **What Dorico Elements 6.2.31 did with `@barmark/musicxml` 0.11.0**
  (the seven examples, the lead sheet and a chart with replayed sections;
  advice, not a gate):
  - *Page bar numbers.* Dorico numbers bars by its own count and ignores
    a measure's `text`, as MuseScore does: a replay written out as
    measures 17 to 20 with `text` 13 to 16 prints 17.
  - *Jump marks are drawn twice* (When the Saints). We write
    `<words>To Coda</words>` with `<sound tocoda>`, and Dorico draws its
    own bold "To Coda" with the sign from the sound and our words as plain
    text beside it. The same for "D.S. al Coda", whose plain copy lands
    over the next bar, at the head of the Coda. Not changed: Verovio and
    MuseScore draw the words, and dropping them would lose the mark there.
  - *`D7(b9)` reads "D7(add♭9)"* (Blues in F): Dorico names a chord from
    its kind and every degree, printed or not, as on 2026-11-09.
  - *Unchanged from November:* one part's chord symbols on every part
    (Morning Song's piano shows the guitar's `G C G D`); slash-region
    counts "(4)", "(8)".
  - *As intended:* Morning Song's piano on one staff; Shenandoah's
    "every note a quarter." whole; first and second endings, the 6/8
    slashes, fermatas and Amazing Grace's two verses of lyrics.
- **MIDI import** (`scripts/dorico-midi.ts`, 13 files): every played
  note exact in every part and every lyric kept; time and key signatures
  kept; section markers dropped and a ritardando's tempo steps dropped
  (2 of 15 kept), both as before. One file needed three tries at the
  Export dialog's folder step ("MacBenchAX set: no text field 0"), the
  known timing failure.

### The dev site ran packages two weeks old: nothing reinstalls `site/node_modules` in the main checkout (2026-12-04, barmark.dev)

- **The symptom.** Turning wrapping on for the site's charts, the site's
  build failed in the main checkout (`marked` could not be resolved), and
  its installed `@barmark/render` was 0.21.1 where `site/package.json`
  pins 0.25.0. barmark.bench.lj.dev had been drawing every chart with
  that older renderer.
- **The cause.** The site is not a workspace member: it has its own
  `node_modules`, filled only by `bun install` in `site/`. Site bumps are
  made in worktrees and merged, and `git pull` in the main checkout
  changes `site/package.json` and `site/bun.lock` but installs nothing.
  The dev server (`barmark-dev`, started 2026-11-20) serves the main
  checkout, so it kept the packages of its last install.
- **The fix.** Before judging anything on the dev site, or running the
  site's tests in the main checkout: `cd site && bun install
  --frozen-lockfile`, then `systemctl --user restart barmark-dev` (Vite
  keeps its pre-bundled copies of the old packages until it restarts).
  A local-only folder there, `site/static/dorico-tests/` (in
  `.git/info/exclude`), also fails the site's `build.test.ts` in the main
  checkout only: it is built as a page the test does not know.

### Verovio prints a measure's `number`, never its `text` (2026-11-28, score)

- **The symptom.** After a replayed section, the Score view's measure
  numbers ran ahead of the grid's bar numbers: in a test chart the grid's
  bar 27 was the score's measure 39. Kevin noticed the two views of one
  chart disagreeing. A repeat inside a repeated section (`## A x2` holding
  `|: C | F :|`) did the same, with no replay in the chart.
- **The cause.** The MusicXML export writes each measure with a `number`
  that counts measures (bars written out again count on) and a `text`
  holding barmark's written bar number, which is what MusicXML says a
  reader should display. Verovio 6.4.1 reads `number` into the measure
  and ignores `text`.
- **The fix.** `forVerovio` (`packages/score/src/engrave.ts`) gives
  Verovio each measure's `text` as its `number`. The export is unchanged,
  so another program still gets unique measure numbers.
- **Why repeated numbers are safe, and when they are not.** Verovio
  matches a later part's measure to the first part's by number, but
  prefers the one at the same place (`iomusxml.cpp`, `AddMeasure`:
  "measure numbers might be non-unique"); endings, repeats and jumps are
  keyed by the measure, not its number. With its id seed fixed
  (`resetXmlIdSeed`), 72 before-and-after engravings differed only in the
  printed numbers. But a part whose measure carries a number the first
  part's does not have there loses its staff in that measure
  ("Mismatching measure number"). The export gives every part the same
  `text`, and a two-part replay test holds it.
- **What a reader sees.** Verovio never prints a system-start number of 0
  or 1 (`view_page.cpp`), so a system that begins on a written-out bar 1
  shows no number where the grid shows 1.
- **Not fixed here.** A program that imports the MusicXML and shows
  `number` (as Verovio does) numbers written-out bars on in the same way.
- **Where.** `packages/score/src/engrave.ts`,
  `packages/score/tests/for-verovio.test.ts`.

### `gh run watch` failed on a GitHub 500 while the run passed (2026-11-26, releases)

- **The symptom.** `gh run watch <id> --exit-status` exited 1 on the
  engraver release's pull request, with every check green. Its last line:
  `failed to get annotations: HTTP 500
  (https://api.github.com/repos/…/check-runs/…/annotations)`.
- **The cause.** The watch fetches each finished job's annotations, and
  one of those requests failed on GitHub's side. The exit status was the
  watch's own failure, not the run's.
- **The fix.** A wait reads the run's own answer: loop on `gh run view
  <id> --json status,conclusion` until `completed` (or `waiting`, for a
  release run that stops at the `npm` approval), then read the
  conclusion. Never take `gh run watch`'s exit status alone as the
  result.
- **Where.** The phase 2 releases (engraver 0.1.2, score 0.9.0, CLI
  0.15.2), 2026-11-26.

### An engraver release's pull request needs score's literals (2026-11-26, releases)

- **The symptom.** RELEASING.md said an engraver patch "needs a
  `@barmark/score` patch (new literal values)" afterwards. Read that way,
  the engraver's pull request would fail CI: bumping the engraver changes
  the banner, so `info.ts`'s module digest and `CDN_URL` change, and
  `packages/score/tests/engraver.test.ts` holds score's `ENGRAVER_*`
  literals to them.
- **The fix.** The engraver's pull request carries score's two literals
  and both READMEs' snippets too, under score's `[Unreleased]`; score is
  released next. RELEASING.md and the release skill say so now.
- **Also learnt.** A Vercel preview is behind Vercel's sign-in; the
  Vercel connector's share link reads it. Checked there before the site
  merged: the lighter build's `.wasm` is served as `application/wasm`,
  compressed, from `/_app/immutable/workers/assets/`, and the home page's
  score drew with it in under half a second, with no request to jsDelivr
  and none for stock's chunk. www.barmark.dev did the same after the
  merge.
- **Where.** `RELEASING.md` ("`@barmark/engraver`"),
  `.claude/skills/release/SKILL.md`.

### tsc could not find `@barmark/engraver` without a build (2026-11-26, score)

- **The symptom.** `bun run check` would have failed in CI's `check`
  job, which installs and checks with no build:
  `packages/score/src/worker.ts: error TS2307: Cannot find module
  '@barmark/engraver'`. `release.yml`'s verify job, which downloads only
  the engraver's `.mjs` and `.wasm`, would have failed the same way
  (TS7016). The branch was never pushed in that state: the whole-branch
  review saw it in a copy with no `dist/`. It passed on the VM.
- **The cause.** The worker's `import("@barmark/engraver")` resolves
  through the package's `exports` to `dist/index.d.mts`, which only a
  build writes. The root `tsconfig.json` mapped `@barmark/engraver/info`
  to its source but not the package root. On the VM
  `packages/engraver/dist/` had been built, so tsc found the types there.
- **The fix.** `paths` maps `@barmark/engraver` to
  `./packages/engraver/src/index.d.mts`, the committed types. A
  committed-state test in `packages/engraver/tests/ci.test.ts` holds the
  mapping and the file. Checked in a `git archive` copy with no `dist/`:
  tsc failed before the mapping and passed after.
- **A consequence.** esbuild reads the nearest `tsconfig.json`'s `paths`
  for every file it bundles, so inside this repository it now sent
  `@barmark/engraver` to that types file: the bundler check's esbuild
  bundle had no lighter build at all ("createVerovioModule is not
  defined"), fell back once, and still passed, because the check counted
  only the warning. The check now asserts that the `.wasm` is requested
  and gives esbuild an empty tsconfig (`tsconfigRaw: {}`), as a reader's
  project has. The lesson: a check that counts only the symptom it
  expects (one warning) can pass for the wrong reason; assert the cause
  too (here, that the `.wasm` was requested).
- **Bun is spared by its version, not by a rule.** Bun 1.4.5 skips a
  `paths` target that is a declaration file and falls through to
  `node_modules`, at run time and in `Bun.build`, so the browser suite's
  worker bundle still holds the lighter build. Bun 1.3.14 took the
  types file, as esbuild does. If a Bun upgrade changes this, the
  browser suite's first loading test fails (no `.wasm` request).
- **The rule.** A "no build" check moves every `dist/` aside, not one,
  or runs in a fresh `git archive` copy.
- **Where.** `tsconfig.json`, `packages/engraver/tests/ci.test.ts`,
  `scripts/score-bundlers.ts`.

### Vite's default worker format inlines stock Verovio (2026-11-26, score)

- **The symptom.** The design said bundlers "keep stock as a chunk", so a
  reader would download only the lighter build. With Vite's default
  worker format, a Vite build of the element writes a worker of 8,577 kB
  (2,536 kB gzipped) with stock Verovio inside, and the lighter build's
  `.wasm`, 2,957 kB (995 kB gzipped), is fetched as well: more than stock
  alone before this change, about 7.4 MB (2.4 MB gzipped).
- **The cause.** Vite builds workers as `iife` by default, and an `iife`
  worker cannot split, so the dynamic `import("verovio/wasm")` is inlined.
  Only `worker: { format: "es" }` keeps stock as a chunk: then the worker
  is 213 kB (73 kB), the lighter glue 29 kB (11 kB), the `.wasm` 2,957 kB
  (995 kB) and stock a chunk of 8,335 kB (2,451 kB), fetched only on a
  fallback (Vite 8.3.5, the real element).
- **The fix.** The README tells every Vite user to set
  `worker: { format: "es" }`. `scripts/score-bundlers.ts` builds with it
  and fails if the worker holds stock or the stock chunk is fetched.
- **Where.** `packages/score/README.md` ("Bundling the worker"),
  `scripts/score-bundlers.ts`.

### esbuild writes each entry at its path below the entries' common ancestor (2026-11-26, score)

- **The symptom.** Bundling the page and score's `dist/worker.js` as two
  plain entry points put the worker in a nested folder, and the page,
  which looks for `worker.js` beside its own module, could not find it.
- **The cause.** With more than one entry point, esbuild writes each
  output at the entry's path relative to the entries' lowest common
  ancestor.
- **The fix.** The `{ in, out }` entry form names each output: `main`
  and `worker`, side by side in `outdir`.
- **Where.** `packages/score/README.md` ("Bundlers and the lighter
  build"), `scripts/score-bundlers.ts`.

### The lighter engraver in a plain esbuild bundle: no `.wasm`, and a Node import in the way (2026-11-24, phase 2 check)

- **The question.** Phase 2 of the engraver design makes `@barmark/score`
  load `@barmark/engraver` as its own copy. One of its five conditions is
  that the site's Vite 8 build and a plain esbuild bundle of the worker
  each emit and find the `.wasm`.
- **What was found.** A worker that imports `@barmark/engraver` and
  `verovio/esm`, as score's `own()` would:
  - **Vite 8.3.5:** emits `verovio-module-<hash>.wasm` beside the worker
    chunk, and Chromium engraves with it (Verovio 6.4.1, no failed
    request, no warning).
  - **esbuild 0.27, `--bundle --format=esm`:** stops on the glue's
    `await import("node:module")` (Emscripten's Node branch) unless
    `--external:node:*` is given; then bundles, but emits no `.wasm`,
    because esbuild does not follow `new URL("…", import.meta.url)`. In
    the browser the module asks for `verovio-module.wasm` beside itself,
    gets a 404, and engraving fails.
- **What it means.** Stock `verovio/wasm` carries its WebAssembly inside
  the JavaScript, so any bundler works. The lighter build's separate file
  is where its size saving comes from, and it needs a bundler that emits
  assets. Phase 2 as written would break a reader who bundles score with
  plain esbuild. Before phase 2: either `own()` falls back to stock when
  the lighter module cannot load, or the README names the copy step and
  the `--external`.
- **The other conditions, on the same day.** The `engraver` checks became
  required 2026-11-10 20:56 UTC, after both engraver releases that day, so
  no release has yet gone through them. Score's browser job runs Chromium
  only. barmark.dev has loaded the lighter build from jsDelivr since
  2026-11-11 (about 7,200 requests on 12 days, and it loads and engraves
  today), but nothing on the site records a load failure, so "none in two
  weeks" cannot be shown.
- **Where.** `docs/superpowers/specs/2026-11-10-engraver-package-design.md`,
  "Phase 2".

### A Bun minor can refuse a lockfile the previous one wrote (2026-11-22, Bun 1.3.14 to 1.4.5)

- **The symptom.** Two Lightning Jar repositories (slx-mockup-generator,
  sk-app-template) had failed every CI run for weeks at `bun install
  --frozen-lockfile`: "lockfile had changes, but lockfile is frozen". The
  same lockfile installed unchanged on the VM.
- **The cause.** Their workflows install `bun-version: latest`, which had
  moved to 1.4.5, while the VM still had 1.3.14. Bun 1.4 settles some
  duplicated versions differently and drops trees nothing uses, so it
  counts a 1.3 lockfile as changed. Nothing warns: a floating `latest` in
  CI and a fixed Bun on the VM drift apart silently.
- **What it means here.** barmark pins its Bun in CI and in the release
  workflow, so it could not drift that way; the pin and the VM's Bun are
  raised together, deliberately. On 2026-11-22 both went to 1.4.5: this
  lockfile installs frozen under it unchanged, and the build, the 6,291
  tests, `check` and Fallow pass. The standalone binaries embed the Bun
  that compiles them, so the pin in `release.yml` decides what the next
  CLI release ships.
- **Not re-checked under 1.4.** The entries below that name Bun 1.3.14
  (the negated `--filter`, the `sideEffects` bundle, the `.js`-to-`.ts`
  rewrite on a subpath import) record what 1.3.14 did. Their workarounds
  still hold under 1.4.5; whether they are still needed was not tested.
- **Where.** `.github/workflows/ci.yml`, `.github/workflows/release.yml`.
  The old binary is kept on the VM as `~/.bun/bin/bun-1.3.14`.

### ChordPro reads `[x]` as a chord in `{comment}`, and escapes only inside a quoted label (2026-11-18, lyricsheet)

- **The symptom.** Writing barmark text lines as `{comment: …}`, a text
  line holding `[x]` drew `Unknown chord: "x"` from the reference
  `chordpro` (6.101.0) and printed `x` as a chord over the comment. A
  heading written `{start_of_verse: label="d\e"}` printed `de`.
- **The cause.** Measured with the reference on the VM: a comment's value
  is read as a lyric line, chords and all, while a `{title}` and a
  `label="…"` keep brackets as text. Inside a quoted label value `\`
  escapes the next character (`\"`, `\\`); everywhere else (lyrics,
  comments, titles) a backslash is literal. A lyric line starting with
  `#` is a comment, and one starting ` #` (a space first) prints as
  lyrics, the space kept.
- **The fix.** `@barmark/lyricsheet` writes `[` `]` `{` `}` as `(` `)` in
  lyrics, words and comments, puts a space before a leading `#`, and
  reports each changed line in one `text-changed` loss
  (`packages/lyricsheet/src/export/text.ts`); a label escapes `\` and
  `"` with a backslash (`src/export/lyrics.ts`, `startLine`).

### ChordPro reads `<` as Pango markup when a `>` follows anywhere after it (2026-11-18, lyricsheet)

- **The symptom.** In lyrics, titles, labels and comments the reference
  `chordpro` (6.101.0) printed `<b>la</b>` as `la`, and `a < b ->` and
  `a <3 b>` gave "Markup error / Unclosed markup" with text lost; yet
  `a < b`, `<3`, `->`, `x>y` and `&amp;` each printed as written.
- **The cause.** Text is Pango markup: a `<` alone is passed through, but
  a `<` with a `>` after it opens a tag, whatever lies between.
- **The fix.** `untagged` in `packages/lyricsheet/src/export/text.ts`
  writes a `<` that has a `>` after it as `(`, and a `>` that has a `<`
  before it as `)`, everywhere text is written (one helper), with a
  `text-changed` loss; a `<` or `>` alone stays. A rule of a `<` followed
  by a letter, `/` or `!` would leave `a < b ->` broken.

### ChordPro's reference `chordpro` warns "Unknown chord" in two forms that mean different things (2026-11-18, lyricsheet)

- **The symptom.** Measuring which chord spellings the reference knows
  (`chordpro --reference --strict`, 6.101.0), everyday chords such as
  `Em/B`, `C/A` and `G7/D` drew "Unknown chord", and a first set of
  spelling rules called them gaps. The tool prints the warning in two
  forms: `Unknown chord: "C(13)"` (quoted) and `Unknown chord: Em/B`
  (bare).
- **The cause.** Read in the installed `ChordPro/Song.pm`: the quoted
  form (`Song.pm:2900`) is the tool's chord parser rejecting the name;
  the bare form (`Song.pm:1013`) is a name that parsed but has no diagram
  in the tool's built-in guitar table. Either way the chord prints and
  transposes. The warning comes once per name per song, plus a summary
  line "No chord diagram defined for …"; a `{define}` before the name's
  first use quiets both, one after it does not. Rules built on both forms
  encode which names that table holds, the part of the tool likeliest to
  change between releases.
- **The fix.** A gap is a name the parser rejects, nothing else.
  `@barmark/lyricsheet`'s `spelled` and `isGap`
  (`packages/lyricsheet/src/export/spell.ts`) follow the parser only,
  checked name for name against it over 171,780 root and suffix names and
  29,547 slash chords; `scripts/chordpro-check.ts` requires the quoted
  warning for each gap, allows the bare one for any chord of the chart,
  and fails when an expected gap does not warn. Spec 4.7 says the rules.

### `C~G~/` in a grid cell crashes ChordPro's PDF writer (2026-11-19, lyricsheet)

- **The symptom.** A grid cell `C~G~/` (two chords sharing a beat, then
  "the same again") made the reference `chordpro` (6.101.0) exit 255
  writing the PDF, with no output file: `Can't locate object method
  "info" via package "/"` at `ChordPro/Output/PDF/Grid.pm` line 193. The
  same sheet to `.txt` (which draws no grid) was fine.
- **The cause.** The parser (`Song.pm`, `decompose_grid`) accepts `/`
  inside a `~` cell, but the PDF writer handles `/` only as a cell of its
  own and treats this one as a chord object.
- **The fix.** `@barmark/lyricsheet` writes `/` only as a cell's only
  attack, and a repeated name inside a shared cell again by name
  (`packages/lyricsheet/src/export/cells.ts`, `cellOf`); grid fixtures are
  checked by rendering the PDF, never only the `.txt`.

### A no-break space splits a ChordPro grid cell (2026-11-19, lyricsheet)

- **The symptom.** A note set written as one annotation cell with a
  no-break space between its notes (`*C E G`) was drawn by the reference
  as several cells, and the line warned "Too few cells for grid content".
- **The cause.** The tool splits a grid line into cells on whitespace,
  and U+00A0 counts as whitespace to it (measured: `| *C\u00A0E . . . |`
  warns, `| *C,E . . . |` does not).
- **The fix.** A grid cell's notes are joined by commas (`*C,E,G`), with
  the `note-sets` loss saying so (`packages/lyricsheet/src/export/cells.ts`,
  `cellText`).

### A line ending in a backslash joins the next in ChordPro, and a label splits at backslash-n (2026-11-19, lyricsheet)

- **The symptom.** A sung word `lo\` exported as `[G]lo\` printed run into
  the next lyric line; a grid line ending in words `a\` swallowed the next
  grid line and warned "Too few cells for grid content"; a heading
  `A\nB` printed as a label of two lines.
- **The cause.** Measured with the reference (6.101.0): any line ending
  in `\` is joined to the next, `\\` there too (one backslash dropped),
  and `\ ` keeps the line but leaves a trailing space. A quoted label
  value is unescaped (`\n` a newline, `\\` a backslash, `\"` a quote, any
  other `\x` an `x`), and the label is then split at a newline and at a
  literal backslash-n left in it (`Output/PDF/Song.pm`).
- **The fix.** `unjoined` writes a final `\` as `/` on every lyric and
  grid line, and `labelValue` puts a word joiner (U+2060, drawn as
  nothing) between a backslash and an `n` in a label, each with a
  `text-changed` loss (`packages/lyricsheet/src/export/text.ts`); the
  tests' reader refuses a line ending in a backslash.

### A section first reached after a jump is not capped by the parser (2026-11-19, lyricsheet)

- **The symptom.** `## Coda` holding `| Coda | F | x 999999999`, reached by
  `D.C. al Coda`, made `exportLyricsheet` run out of memory; `x 30000000`
  aborted the process, and a repeat `x 2000` of lines `x 2000` took 0.7 s.
  The parse itself was quick.
- **The cause.** barmark plays a section reached after a jump once, its
  counts unplayed, so the parse stays small. The lyric sheet's grid code
  expanded the section's written counts again, in full, to ask whether an
  occurrence played them straight through, and did so for every
  occurrence of the section (quadratic for `|: C :| x4000` sung on every
  other pass).
- **The fix.** The written lines' play is a generator, compared bar by
  bar with what the occurrence played, and stopped at the first
  difference or the first bar past its end, so no grid builds more than
  the parse played (`packages/lyricsheet/src/export/written.ts`,
  `fullPlay` and `playsAs`); `tests/grid-bounds.test.ts` holds each such
  chart to a small multiple of `parseChart`'s time. Any second expansion
  of a chart's counts must bound itself by what the parse played.

### The registry lists a version before it serves its tarball (2026-11-14, the midi 0.3.4 release)

**Symptom:** `@barmark/midi` 0.3.4 published, and the release's `confirm`
job failed one second later: `npm error 404 Not Found - GET
https://registry.npmjs.org/@barmark/midi/-/midi-0.3.4.tgz`. The job's
earlier step had already seen `npm view @barmark/midi version` say 0.3.4.
Seven other releases the same afternoon passed.

**Cause:** the registry's metadata and its tarballs are served separately,
and the metadata can be ahead by a few seconds. The job waited for the
version to be listed (FINDINGS 2026-10-31), then installed once.

**Fix:** the package was fine: the same install and smoke script by hand
passed a minute later, and `gh run rerun <id> --failed` turned the job
green. The `confirm` job now tries the install up to six times, ten
seconds apart, before failing.

**Again, and longer (2026-11-30, the lyricsheet 0.1.4 release):** the
tarball was a 404 for about five minutes after the version was listed
(published 20:01:48 UTC, still a 404 at 20:05, served by 20:07), while
three packages published in the same minute were served at once. Six
tries were over in a minute, and a re-run of the job two minutes later
failed the same way. The package was fine; the job passed when re-run
after the tarball appeared (`gh run rerun <id> --job <confirm's id>`,
which publishes nothing). The job now tries for ten minutes, and its
timeout is 25 minutes to hold both waits.

**Where it lives:** `.github/workflows/release.yml`, `confirm`.

### A brief asked for a spelling an earlier decision had refused; another package's test caught it (2026-11-18, barmark, the delta spellings)

**Symptom:** the brief for the delta spellings listed `CmMaj7` among the
new aliases, as "Claude's ruling the same day". With it in,
`packages/listen/tests/bars.test.ts` failed: "the seven spellings barmark
does not read".

**Cause:** Kevin had decided on 2026-11-09 that barmark does not read
`CM7`, `CSus4`, `CmMaj7`, `CmM7`, `C69`, `C(7)sus4` or a Unicode minus
(the listen design, section 13). The decision lives in listen's design,
not in the grammar's decisions log, so writing the brief from the grammar
alone missed it.

**Fix:** the implementer left `mMaj` out and said why; the grammar's log
now cites that decision beside the delta row. When a brief adds a
spelling, search every design under `docs/superpowers/specs/` for it, not
only the grammar.

**Where it lives:** `docs/grammar-v0.1-draft.md` (the decisions log),
`docs/superpowers/specs/2026-11-09-listen-design.md` section 13,
`packages/listen/tests/bars.test.ts`.

### A subagent's "the check is clean" is a claim: read the exit code yourself (2026-11-13, the listen 0.2 build)

- **The symptom.** An implementer reported `bun run check` as showing
  "only the pre-existing infos", twice. The command exited 1: its own new
  test had a TypeScript error (`TS2532`). The Biome notes it printed are
  on main too and do not fail the script, which made the output look the
  same as a clean run.
- **The cause.** `bun run check` is `biome check . && tsc`. Biome's infos
  and one warning print on every run, so the eye learns to skip the
  output, and the one new `error TS…` line sits under them.
- **The fix.** The controller runs each gate itself after every task and
  fix round, as `<command>; echo "exit $?"`, and the implementers' rules
  ask for the exit code beside each gate. Other slips the same build
  caught the same way: code written before the tests were run, and a
  `git checkout` that wiped uncommitted fixes during a mutation check
  (undo by hand, never with git, on a dirty tree).

### Our Bun cannot install or resolve Stem Shovel's checkout (2026-11-10, @barmark/listen equivalence)

- **The symptom.** In the equivalence script's clone of stem-shovel,
  `bun install --frozen-lockfile` failed with `UnknownLockfileVersion`
  ("lockfile had changes, but lockfile is frozen"). Once installed, the
  first import of `audio/chartlessGrid.ts` failed: "Cannot find module
  '#lib/constants/chartAlignment.js'".
- **The cause.** The app pins Bun 1.4.2 (`packageManager`), whose
  `bun.lock` is lockfile version 2; this repo's Bun 1.3.14 cannot read it.
  And the app imports its own modules as `#lib/*` (package.json
  `imports`, mapped to `./src/lib/*`) with `.js` specifiers for `.ts`
  files; Bun 1.3.14 does not apply its `.js`-to-`.ts` rewrite to a
  subpath import.
- **The fix.** The script installs with `bunx bun@<the app's version>`
  from the start (`--frozen-lockfile --ignore-scripts`, in the clone
  only), and a `Bun.plugin` resolves `#lib/*` into the clone's `src/lib/`,
  `.js` to `.ts` when the `.js` file is absent. The app's bare imports
  (`barmark` 0.22, `@barmark/sync` 0.3.0) resolve from the clone's own
  `node_modules`, which the unreadable-chord check confirms (barmark 0.22
  drops the line). In `scripts/listen-equivalence.ts` (`install`, the
  plugin).

### Bun.build empties an entry in a `"sideEffects": false` package (2026-11-10, @barmark/listen)

- **The symptom.** Task 5's check that `@barmark/listen/features`
  bundles with no imports passed, but on inspection the bundle was 119
  bytes: an `export { … }` list and no definitions at all. `Bun.build`
  (Bun 1.3.14) of `packages/sync/src/timing/index.ts` is just as empty.
- **The cause.** When the entry point itself sits in a package whose
  `package.json` says `"sideEffects": false`, Bun drops every module the
  entry only re-exports from, leaving the names unbound. A two-file
  probe with and without that `package.json` reproduces it;
  `ignoreDCEAnnotations` does not help. A consumer's import of the same
  file from outside the package bundles whole, so the published package
  is fine; only a test that bundles the entry directly is fooled, and a
  "contains no X" assertion passes vacuously on an empty bundle.
- **The fix.** The test bundles a one-line `export * from` wrapper
  written to a temporary directory, as a consumer reaches the entry, then
  imports the bundle and runs it, so an empty bundle fails
  (`packages/listen/tests/features-entry.test.ts`). Any check of a
  bundle's content should also check that the bundle works.

### jsDelivr serves the engraver's `.wasm` as `application/wasm`, brotli, CORS open, once it has the version (2026-11-10, @barmark/engraver 0.1.1)

- **The symptom.** Minutes after npm accepted 0.1.1, jsDelivr served
  `dist/verovio-module.mjs` but answered `dist/verovio-module.wasm` with
  a 404 ("Couldn't find the requested release version 0.1.1",
  `cache-control: public, max-age=30, s-maxage=30`). Its data API
  (`data.jsdelivr.com/v1/packages/npm/@barmark/engraver@0.1.1`) said the
  same. The npm tarball held the file all along. 31 seconds later the
  `.wasm` served.
- **The cause.** jsDelivr's view of the package's versions lags npm
  briefly after a publish, and different files can resolve through
  differently aged caches. Its 404 is cached for only 30 seconds, so the
  gap closes by itself.
- **The facts, checked.** Both files downloaded from
  `https://cdn.jsdelivr.net/npm/@barmark/engraver@0.1.1/dist/` match
  `packages/engraver/src/info.ts` (`openssl dgst -sha384 -binary | base64`):
  `.mjs` 29,534 bytes, `sha384-klTppHZB…KJO`; `.wasm` 2,956,941 bytes,
  `sha384-cBBw1xx6…pr5i`. `curl -sI -H 'Accept-Encoding: br, gzip'` on
  the `.wasm` gives `content-type: application/wasm` (so
  `WebAssembly.instantiateStreaming` would accept it, though score
  fetches bytes and checks them first), `content-encoding: br` (941,454
  bytes on the wire, 32% of the file), `access-control-allow-origin: *`,
  `cross-origin-resource-policy: cross-origin`, `vary: Accept-Encoding`
  and `cache-control: public, max-age=31536000, immutable`. The `.mjs` is
  `application/javascript; charset=utf-8`, also brotli and CORS open.
- **What to do.** After an engraver release, check jsDelivr only once
  `npm view` shows the version, and wait for the `.wasm` with a blocking
  check (`until curl -sfo /dev/null <url>; …`), not one request. A
  site's switch to a new engraver version (Task 17) waits until both
  files serve.
- **Where.** `packages/engraver/src/info.ts` (`CDN_URL` and the digests);
  RELEASING step 11.

### The release ran `bun test` before `bun run build`, so engraver 0.1.0 never published (2026-11-10, @barmark/engraver 0.1.0)

- **The symptom.** The `engraver-v0.1.0` release run (42869831886) failed
  in `verify`, before the publish: `packages/engraver/tests/smoke.test.ts`
  could not find `packages/engraver/dist/info.js` (`ERR_MODULE_NOT_FOUND`
  from `scripts/smoke-engraver.mjs`). `main` had been green, and so had
  the local release check. Tags cannot move, so 0.1.0 stays a tag and a
  GitHub pre-release that never reached npm, and 0.1.1 is the first
  published version.
- **The cause.** `verify` downloads `build-engraver`'s artifact into
  `packages/engraver/dist`. That is the `.mjs` and `.wasm` only, and
  `dist/info.js` comes from `bun run build`, which `verify` ran after
  `bun test`. The smoke test runs whenever the `.wasm` is present and was
  skipped otherwise. CI's `check` job never has the dist, so the test
  always skipped there, and nothing in CI runs `release.yml`. Every
  release run downloads that artifact, so every package's release would
  have failed the same way, not only the engraver's.
- **The fix.** `verify` runs `bun run build` before `bun test`. The smoke
  test fails with a clear message when the `.wasm` is there without
  `dist/info.js`. A test in `packages/engraver/tests/ci.test.ts` reads
  `release.yml` and `ci.yml` and fails any job that downloads
  `engraver-dist` and then runs `bun test` with no `bun run build`
  between them. It runs in `check`, the one place that sees every
  workflow change. Copying `verify`'s steps into a CI job would test the
  copy, not the release workflow.
- **Where.** `.github/workflows/release.yml` (`verify`),
  `packages/engraver/tests/smoke.test.ts`,
  `packages/engraver/tests/ci.test.ts`.

### Bun's install cooldown holds back exact pins too (2026-11-10, CI hardening)

- **The symptom.** lj-website found that `minimumReleaseAge` let an exact
  pin through, so barmark's exactly pinned devDependencies would have
  been exempt. On the VM, Bun 1.3.14 refused `bun add --exact
  barmark@0.22.0` (a day old) and a `package.json` edited to `"barmark":
  "0.22.0"` then `bun install`, both with "blocked by
  minimum-release-age". With site/'s lockfile, `bun add --exact` of any
  package re-resolved our day-old releases and failed on all of them.
- **The cause.** Bun's docs say so: "Exact version requests (like
  `package@1.1.1`) still respect the age gate but bypass the stability
  check" (docs/pm/cli/install.mdx, "Minimum release age"). The stability
  check is the extra step that skips a burst of quick bugfix releases just
  outside the gate; lj-website probably saw an exact pin bypass that, not
  the age gate. A lockfile entry is not re-checked: `bun install
  --frozen-lockfile` on an empty cache, and a plain `bun install`, both
  installed the young versions already locked.
- **The fix.** Seven days at the root and in `site/`, so CI's frozen
  installs are unaffected, and `site/bunfig.toml` excludes our own nine
  packages (`minimumReleaseAgeExcludes`), or RELEASING.md step 12's site
  bump would fail for a week after every release. Their third-party
  dependencies still wait: a score release that raises Verovio to a
  version under a week old cannot reach the site until it is a week old.
- **Where.** `bunfig.toml`, `site/bunfig.toml`.

### actionlint rejects GitHub's `$/` self-repository syntax (2026-11-10, CI hardening)

- **The symptom.** zizmor 1.31.1's `self-repository` audit asks for
  `uses: $/.github/actions/engraver-build` (GitHub's syntax since
  2026-07-30, which reads the action from the repository, not the
  workspace). actionlint 1.7.12 fails on it: "ref is missing".
- **The cause.** actionlint has no release since 1.7.12 (March 2026);
  support is open as rhysd/actionlint#711.
- **The fix.** Keep `./` with `# zizmor: ignore[self-repository]` on
  both lines, and switch when actionlint learns the form.
- **Where.** `.github/workflows/ci.yml` and `release.yml`, the
  `engraver-build` steps; the `workflow-lint` job.

### zizmor ignores a comment inside a `run: |` block (2026-11-10, CI hardening)

- **The symptom.** `# zizmor: ignore[adhoc-packages]` at the end of the
  `npm install` line in `confirm`'s script did not suppress the finding.
- **The cause.** Inside a block scalar the `#` is part of the shell
  script, not a YAML comment, and zizmor reads only YAML comments.
- **The fix.** The comment goes after the block indicator, `run: | #
  zizmor: ignore[...]`, which is YAML's.
- **Where.** `.github/workflows/release.yml`, `confirm`.

### `bun run --filter '!pkg'` does not leave a package out (2026-11-10, @barmark/engraver)

- **The symptom.** The root `bun run build` (`bun run --filter '*'
  build`) runs in every CI `package` row and before `test:browser`. Giving
  the engraver a `build` that runs emcc would have compiled Verovio there,
  and `--filter '*' --filter '!@barmark/engraver'` still ran it.
- **The cause.** In Bun 1.3.14 a negated filter does not exclude a
  workspace package from `bun run --filter` (checked on the VM).
- **The fix.** Two scripts: the engraver's `build` never runs emcc (it
  emits `dist/info.js`, the types, and checks a compiled `dist/` against
  `info.ts` when one is there), and the emcc build is `bun run compile`
  (`--update` rewrites `info.ts`).
- **Where.** `packages/engraver/package.json`, `packages/engraver/build/dist.ts`,
  `packages/engraver/build/compile.ts`.

### Emscripten's glue holds `/home/web_user` and `/tmp` (2026-11-10, @barmark/engraver)

- **The symptom.** The first leaked-path scan of the build, a plain search
  for `/home/` and `/tmp/` in both files, failed on a build that leaked
  nothing.
- **The cause.** The glue carries Emscripten's virtual filesystem: the
  user's home `/home/web_user` and the `/tmp` and `/home` directories it
  creates at start. They are paths inside the module, not the builder's.
- **The fix.** The scan matches a home, temp, opt, macOS or runner path
  only with a name after the directory (`/tmp/x`, not `/tmp`), allows
  `/home/web_user`, and also looks for the source, emsdk, build and
  working directories as literals, so a real leak is still caught.
- **Where.** `packages/engraver/build/paths.ts` (tested in
  `packages/engraver/tests/paths.test.ts`).

### The glue ignores `instantiateWasm` unless it is linked to accept it (2026-11-10, @barmark/engraver)

- **The symptom.** The spike's worker passed the factory an
  `instantiateWasm` hook to download and check the `.wasm` itself; the
  build never called it and fetched the `.wasm` on its own.
- **The cause.** With `-s STRICT=1`, the glue reads only the incoming
  `Module` properties `INCOMING_MODULE_JS_API` names, and the default list
  in strict mode leaves `instantiateWasm` out. Once it is named, a second
  trap: a hook that returns `{}` and never calls `receive` (its download
  failed) leaves the factory's promise unsettled for ever.
- **The fix.** The link names it:
  `INCOMING_MODULE_JS_API=onRuntimeInitialized,instantiateWasm`, the one
  flag that makes the build behave differently from stock. `@barmark/score`
  (0.4.0) races the factory against a promise the hook rejects on failure,
  so a failed download fails the load instead of hanging it.
- **Where.** `packages/engraver/build/build.sh`; the spec's Loading section
  (`docs/superpowers/specs/2026-11-10-engraver-package-design.md`).

### Trimming Verovio's `data/` breaks more than the font left out (2026-11-10, @barmark/engraver)

- **The symptom.** The spike's build kept only `Bravura.xml`,
  `Leipzig.xml`, `Leipzig/`, `Leipzig.css` and `text/`. Other music fonts
  failed, as expected (Bravura drew no glyphs; Leland and Gootville drew
  Leipzig), but so did `fontTextLiberation` (no Liberation embedded),
  `footer: "always"` (no footer) and a custom tuning (`tuningFile`: missing
  `tuning-glyphnames.json`), all but the last with nothing logged.
- **The cause.** Those options read files from the `data/` tree that was
  left out; the embedded filesystem holds only what `--embed-file`
  packed, and Verovio falls back quietly when a file is missing.
- **The fix.** None needed for barmark: `@barmark/score` sets no `font*`
  key, no tuning and `footer: "none"` (`packages/score/src/engrave.ts`),
  and the equivalence gate covers what it asks. The engraver README's
  Limits section states what the build does for anyone calling it with
  other options.
- **Where.** `packages/engraver/build/data.txt`, `packages/engraver/README.md`.

### `NO_EDIT_SUPPORT` does not compile at Verovio 6.4.1 (2026-11-10, @barmark/engraver)

- **The symptom.** Building Verovio 6.4.1 with `-DNO_EDIT_SUPPORT=ON`, to
  leave out the editor toolkit barmark never calls, fails to compile.
- **The cause.** Upstream does not keep the option building at this
  version; we did not dig further, since the editor is small beside what
  the importers and `data/` cost.
- **The fix.** The build does not use it; the editor stays in, and the
  size is won elsewhere (importers and `data/` left out, `-Oz`).
- **Where.** `packages/engraver/build/build.sh`, the plan's Global
  Constraints.

### Verovio's CMake builds Release, so `-Oz` in `CMAKE_CXX_FLAGS` alone is overridden (2026-11-10, @barmark/engraver)

- **The symptom.** In the spike, `-Oz` passed only in `CMAKE_CXX_FLAGS`
  did not make the library smaller.
- **The cause.** Verovio's CMake defaults `CMAKE_BUILD_TYPE` to Release,
  and CMake appends `CMAKE_CXX_FLAGS_RELEASE` (`-O3 -DNDEBUG`) after
  `CMAKE_CXX_FLAGS`, so the last `-O` wins.
- **The fix.** The same flags go in both `CMAKE_CXX_FLAGS` and
  `CMAKE_CXX_FLAGS_RELEASE`, and `-Oz` on the link too.
- **Where.** `packages/engraver/build/build.sh`.

### `git archive` of a subdirectory came out empty, then not reproducible (2026-11-10, @barmark/engraver)

- **The symptom.** `source.sh` packs `packages/engraver/build/` for the
  Corresponding Source. Run as `git -C build archive HEAD:packages/engraver/build`,
  the tarball held only its prefix directory. Fixed, two runs a few
  seconds apart gave different digests.
- **The cause.** Run inside a subdirectory, `git archive` limits itself
  to that subdirectory's paths, so a tree named from the root matched
  nothing. And an archive of a tree, unlike one of a commit, stamps every
  entry with the current time.
- **The fix.** Run it from `git rev-parse --show-toplevel`, and pass
  `--mtime` with HEAD's commit time (`git log -1 --format=%cI`; the flag
  needs git 2.41 or later). The same commit now packs to the same bytes.
- **Where.** `packages/engraver/build/source.sh`.

### The Verovio build is reproducible across machines once paths are mapped (2026-11-10, @barmark/engraver)

- **The symptom.** The spike's lighter Verovio build (variant d3) put
  absolute paths of the machine that built it into the `.wasm`:
  `__FILE__` strings from `jsonxx.cc` and clang's resource directory. With
  those mapped, `build.sh`'s first two VM builds (two cache roots) still
  differed (`.wasm` 2,957,006 and 2,957,082 bytes, and the glue), and the
  path scan named the leak:
  `<emsdk>/upstream/emscripten/cache/sysroot/share/verovio`.
- **The cause.** `__FILE__` and the resource directory hold the paths of the
  source, emsdk and the build tree. The last leak is Verovio's CMake:
  `add_compile_definitions(RESOURCE_DIR="${CMAKE_INSTALL_PREFIX}/share/verovio")`
  becomes the `resourcePath` option's default, and emcmake sets the install
  prefix to emsdk's absolute sysroot. Stock npm Verovio 6.4.1 holds its
  builder's path there (`/Users/laurent/tools/emsdk/…/sysroot/share/verovio`).
  A prefix map does not touch it: it is a string literal, not a file name.
- **The fix.** `build.sh` maps the source, emsdk and build roots
  (`-ffile-prefix-map=…=verovio|emsdk|build`, on compile and link), passes
  clang's `-resource-dir` explicitly and sets `-DCMAKE_INSTALL_PREFIX=/usr/local`,
  so the default is Verovio's own fallback, `/usr/local/share/verovio` (the
  JS constructor sets `/data` before every toolkit, so nothing reads it).
  `paths.ts` fails the build on any home, temp, opt, macOS or runner path, or
  on the source, emsdk, build or working directory anywhere in either file;
  it allows `/home/web_user`, which is Emscripten's virtual filesystem.
- **The result.** Two VM builds from different cache roots (one with a
  copied emsdk, one downloaded fresh) and a GitHub `ubuntu-latest` runner
  build agree byte for byte: `verovio-module.mjs` 29,534 bytes, sha256
  `a3021db201e9a2392b5159086d55eb765d06274d4d9d82d162cfb426cf929bd3`;
  `verovio-module.wasm` 2,956,941 bytes, sha256
  `74273b7167510dc2f0bf83c3cd37658e07dedc4261ed99ffcfebc1e02ade0a6c`, on
  both machines.
- **Where.** `packages/engraver/build/build.sh`, `packages/engraver/build/paths.ts`.

### CI's Fallow step could not fail: the annotations format exits 0 (2026-12-01, `ci.yml`)

- **The symptom.** None, which was the trouble. Reviewing the change that
  makes a release take CI's result (the entry below), the reviewer put a
  dead file in a scratch project: `fallow --format github-annotations`
  printed the annotation and exited 0. We reproduced it here with an
  unused export file: plain `bun run fallow` exits 1, CI's command 0.
- **The cause.** Fallow's annotation format reports and does not gate;
  it says so itself ("bare fallow does not enforce it in --format
  github-annotations. To exit 1 on it, pass --fail-on-issues"). CI's
  `lint` job had run that form since Fallow was added, so a pull request
  with dead code, duplication or new complexity showed annotations and
  passed. The release run's own plain `bun run fallow` and the local
  Swamp check were what actually held the line.
- **The fix.** `--fail-on-issues` on CI's command, pinned by a test,
  before the release stopped running Fallow itself.
- **The rule.** A check's exit code is part of the check: when a command
  gets a reporting flag, break something on purpose and watch it fail.
- **Where.** `.github/workflows/ci.yml` (`lint`),
  `packages/engraver/tests/ci-passed.test.ts`.

### A release commit's own CI run ends `failure`, on purpose: a run's conclusion is not the gate (2026-12-01, the release workflow)

- **The symptom.** Making the release run take CI's result in place of
  running the suite again, the plain test was "the `ci` run on this commit
  concluded `success`". The run for `8206b58`, the commit `barmark` 0.27.0
  was tagged on, concluded `failure`, with every test green.
- **The cause.** `site-versions` goes red as soon as a release tag exists
  and the site still pins the older version: the reminder to bump the
  site (RELEASING.md step 12). The tag is pushed seconds after the merge,
  while the merge's CI run is still going, so on a release commit that
  job fails nearly every time. It is not a required check, and one failed
  job makes the whole run's conclusion `failure`.
- **The fix.** `scripts/ci-passed.ts` reads the run's jobs: every job must
  have succeeded but the two `main`'s ruleset does not require
  (`site-versions`, `workflow-lint`), `check`, `engraver` and `browser`
  must be among them, and an unknown job counts. Two more things the
  design had to settle: the run that counts is the push's on `main`, not
  the pull request's (the ruleset does not make a branch be up to date,
  so that run may have tested an older base); and CI's test jobs have no
  compiled engraver, so its one test that needs the build
  (`packages/engraver/tests/smoke.test.ts`) skipped there and is the one
  test the release still runs, with `ENGRAVER_DIST=required` so a
  missing build fails and does not skip.
- **The rule.** "CI passed" is a claim about named jobs on a named run.
  Before taking one run's word for another, list what each actually ran:
  a test that skips in one of them is not covered by it.
- **Where.** `scripts/ci-passed.ts`, `.github/workflows/release.yml`
  (`verify`), `packages/engraver/tests/ci-passed.test.ts`, RELEASING.md
  "Checks".

### Nine releases took 110 minutes: the same suite nine times, one run at a time (2026-11-30, the barmark 0.26.0 chain)

- **The symptom.** `barmark` 0.26.0 and its eight dependants took from
  08:43 to 10:33 UTC to publish, each run 10 to 12.5 minutes.
- **The cause.** Three things, measured from those runs. Each run's
  `verify` ran the whole workspace's `bun test`, 7.5 of its minutes
  whichever package was being released (20 "scale" files are 254 of the
  517 seconds). `release.yml` held every release in one concurrency
  group, so packages that share nothing queued (the entry below). And a
  `barmark` minor made every caret dependant publish a patch.
- **The fix.** `bun test` runs as four parallel jobs by package
  (`scripts/test-shard.ts`), in CI and in the release, and each tag's
  run has its own concurrency group, so independent packages release at
  once. CI's required `check` became a gate over `lint` and the shards:
  it runs with `if: always()` and fails unless both passed, because a
  required check that is skipped counts as passed and a job whose `needs`
  failed is skipped.
- **The rule.** A new package goes into `SHARDS`: every shard fails until
  it is. Order releases by dependency, not one at a time.
- **Where.** `scripts/test-shard.ts`, `.github/workflows/ci.yml` (`lint`,
  `test`, `check`), `.github/workflows/release.yml` (`test`, the
  concurrency group), `packages/engraver/tests/shards.test.ts`,
  RELEASING.md step 9. Since 2026-12-01 the release has no `test` jobs:
  it takes CI's result for the commit (the entry above).

### A batch of releases lost one: a newer waiting run cancels the older (2026-11-09, render, musicxml and sync releases)

- **The symptom.** Three GitHub releases created back to back
  (`render-v0.18.0`, `musicxml-v0.8.0`, `sync-v0.3.0`) started three
  release runs; musicxml's ended `cancelled` without running a job, while
  render's waited for approval and sync's sat pending.
- **The cause.** `release.yml` has `concurrency: { group: release,
  cancel-in-progress: false }`. GitHub keeps one run in progress and one
  pending per group; a newer pending run cancels the older pending one.
  A run waiting for the `npm` approval is still in progress, so the
  queue stays full until it is approved.
- **The fix.** `gh run rerun <id>` on the cancelled run once the run ahead
  of it has started, so it isn't cancelled again. Create one release at a
  time, the next only when the previous run is running or done, not
  while one is pending. Superseded on 2026-11-30: each tag's run has its
  own group (the entry above), so two releases no longer share a queue.
- **Where.** RELEASING.md step 9; `.github/workflows/release.yml`.

### Verovio's npm package carries no licence text (2026-11-08, cli)

**Symptom:** bundling Verovio into the CLI's binaries for `render
--score`, we went to attach its licence as the release attaches Edwin's
(`Edwin-OFL.txt`, copied from `@barmark/render`'s `fonts/`), and there was
nothing to copy: `verovio@6.4.1` publishes only `README.md`,
`package.json` and `dist/`. **Cause:** its `files` is `["dist"]`; the
licence (`COPYING.LESSER`, and the GPL it builds on, `COPYING`) lives only
in the GitHub repository. **Fix:** `packages/cli/licenses/` holds both, as
Verovio's tag `version-6.4.1` has them (they differ from Debian's copies
only in whitespace); the release workflow's binaries job copies them
beside the binaries as `Verovio-LGPL-3.0.txt` and `Verovio-GPL-3.0.txt`,
and `packages/cli/tests/licences.test.ts` keeps both the files and the
copy step. An npm install needs nothing from us: Verovio arrives as its
own package.

### Verovio beside Dorico, first run (2026-11-08, score)

**Symptom:** `scripts/score-dorico.ts` exported four charts (Morning Song, Peaceful Dreams,
Shenandoah and Amazing Grace's lead sheet) to MusicXML, and Verovio 6.4.1 (`@barmark/score`)
and Dorico Elements 6.2 engraved the same file. We compared them by eye, the music only and
not house style, and checked each difference against the MusicXML. Kevin's goal is a chart
that renders "however Dorico renders [the] exported musicxml"; this run is advice, not a gate.
The two agree on measure counts (16, 129, 5, 5), key and time signatures, every repeat
(including `times="5"`), section names, the tempo (145), staves and clefs (treble-8 guitar,
piano grand staff), the pitches and rhythms of both melodies, and both lyric verses with their
hyphens and extender. What differs, most important first:
1. *Dorico draws one part's chord symbols on every part* (Dorico). Morning Song's piano verse
   is `G/B C Em D` in the XML and in Verovio; Dorico shows the guitar's `G C G D`, and puts the
   guitar's `G C D G` over bars 9 to 12, where the piano rests and has no `<harmony>`.
   Shenandoah's guitar pickup is `C`; Dorico shows the voice's `N.C.`. Its import seems to make
   chord symbols global, so a chart whose parts play different changes loses them.
2. *Verovio slashes the piano's left hand* (Verovio). `<measure-style number="1"><slash>` puts
   staff 1 in slashes and staff 2 holds whole-bar rests; Dorico draws the rests, Verovio draws
   slashes on both staves (Morning Song, bars 1 to 8 and 13 to 16).
3. *Chord spelling* (export, then each engraver its own way). `<kind text>` already spells the
   symbol and we also write the `<degree>` that means it: `7sus4` plus add 7, `5(7)` plus
   subtract 3. MusicXML prints a degree unless `print-object="no"`, so Verovio shows
   `D7sus4(7)` and `G5(7)(no3)`. Dorico ignores `text` and names the chord from kind and
   degrees: `D7sus4`, but `C5` as `C(omit3)`, `G5(7)` as `G7(omit3)`, `A5` as `A(omit3)`.
   The same notes, not the chart's spelling.
4. *A pickup is a 1/4 bar* (export). The grammar calls a first bar in a one-bar meter (`[1/4]`)
   a pickup, but the export writes `<time>` 1/4 then 4/4 (or 3/4) and no `implicit="yes"`, so
   both print a 1/4 time signature and count the pickup as bar 1 (Shenandoah, Amazing Grace).
5. *Dorico drops a mid-sentence "a"* (Dorico; our workaround is partial). Shenandoah's
   description reads "every note  quarter." in Dorico. `ownText`'s no-break space covers a
   leading "a" only. Dorico also draws this `placement="below"` text above the staff.
6. *Smaller, both alike.* `×5` is a `<direction>` after the last note of bar 128, so both draw
   it over bar 129, not at the repeat it counts (export). Measure `text` holds the chart's bar
   numbers (Peaceful Dreams' second Verse reads 13 again, bar 129 is "81"); both ignore it and
   number 1 to 129 (export, if those numbers matter). The description is a direction in every
   part, so both show it twice (export). Shenandoah's "Acoustic Guitar" has `instrument-name`
   Electric Guitar and MIDI program 28, which neither score shows (export). House style only:
   Dorico's slash-region counts "(4)", "(8)", its "Gtr 1" for our `Gtr`, and a final barline
   the XML does not write.
**Cause:** 1 and 5 are Dorico's MusicXML import, 2 is Verovio's; 3, 4 and 6 are our export,
where the XML says something an engraver may fairly read another way.
**Fix:** none yet. Candidates, nearest the goal first: `print-object="no"` on a `<degree>` the
kind text already spells (3); a first bar in a one-bar meter written `implicit="yes"` under
the running time signature (4); `ownText` for every lone "a", not only a leading one (5); the
`×5` placed so neither engraver reads it as bar 129's (6). For 1, look for a Dorico import
option or per-part chord symbols by hand before changing the XML. For 2, try leaving
`<measure-style>` out of a two-staff part (its notes already carry slash noteheads and
`stem none`): if Dorico is unchanged and Verovio draws rests, do that; else report it upstream.
Fixed (2026-11-08, `fix/score-export`; Dorico re-run 2026-11-09, 4 of 4 PDFs): 2, 3, 4, 5 and three of 6.
(3) A `<degree>` is `print-object="no"` when the root and kind text, read as a chord symbol,
name exactly the chord (`textSpells` in `harmony.ts`); every barmark chord's text does, so in
practice all its degrees are hidden, and they still mean the chord. Verovio 6.4.1 ignores
`print-object` on a degree (`ConvertDegreeToText` in its `iomusxml.cpp` appends every one), so
`@barmark/score` drops a hidden degree before Verovio reads the file (`forVerovio` in
`packages/score/src/engrave.ts`); Verovio now draws `D7sus4` and `G5(7)`. (2) A two-staff part
writes no slash style, and a part after one that left slash style on writes `<slash
type="stop"/>` in its first measure unless it starts in slashes: Verovio ignores
`measure-style`'s `number` and keeps its slash state from one part to the next (one reader-wide
`m_slash`), so the guitar's slash style alone turned the piano's lower-staff rests into
slashes. Verovio now draws the rests (`engrave.test.ts`). Dorico used the piano's
`<measure-style>` for a slash region on its upper staff (FINDINGS 2026-11-04, "slash
regions"; the "(4)" and "(8)" counts); the piano's slashes are now plain stemless
slash-notehead notes there, which may show as notes, not a region. (4) The pickup is measure 0,
`implicit="yes"`, under the running `<time>`, numbering from 1 after it, as MuseScore writes
one (`opensWithPickup` in `measure-xml.ts`, since 2026-11-09 `sayablePickup`); a first bar whose length would read back as
another meter in the running beat (`[1/4]` in 6/8) or that a one-bar meter follows keeps its own
`<time>`. Verovio draws one 4/4 and a measure 0 (`metcon="false"`). (5) `ownText` holds every
whitespace-delimited "a"/"A" to the next word. (6) `×N` (and "repeat as needed") carries an
`<offset>` back to its bar's last beat (Verovio's tstamp 4, not 5); the description (lead text)
is written in the top part only; a guitar named acoustic is barmark's listed acoustic guitar
(program 26, as `@barmark/midi`'s table). Left: 1 (Dorico), measure `text`, and the
description's `placement="below"` drawn above in Dorico.
*Dorico re-run (2026-11-09):* hidden degrees change nothing there (`D7sus4`, `C(omit3)`,
`G7(omit3)` as before, so Dorico still reads kind and every degree, printed or not); the piano's
upper staff shows stemless slashes and its lower staff whole-bar rests, the "(4)" count now on
the guitar only; `×5` sits over bar 128, the repeat it counts; Shenandoah opens 4/4 with an
uncounted pickup, an "Acoustic Guitar", the description once, and "every note a quarter." whole.
**Where:** `scripts/score-dorico.ts` (`score-dorico-page.ts` draws the page);
`packages/musicxml/src/harmony.ts` (degrees), `measure-xml.ts` (time, slash style),
`directions.ts` (`ownText`).

### Verovio prints hidden chord degrees and carries slash style across parts (2026-11-08, score)

**Symptom:** after the export marked a degree its kind text already spells
`print-object="no"`, Verovio still drew `D7sus4(7)`; and after a two-staff
piano stopped writing `<measure-style number="1"><slash>`, Verovio still drew
its lower staff's whole-bar rests as four slashes. **Cause:** Verovio 6.4.1's
MusicXML reader (`src/iomusxml.cpp`, read at the `version-6.4.1` tag):
`ConvertDegreeToText` appends every `<degree>` and never reads `print-object`;
and slash style is one member, `m_slash`, set by any `measure-style/slash`
whatever its `number`, never reset at a new part, which turns any
`<rest measure="yes"/>` into beat slashes while it is on. So the guitar's slash
style ran on into the piano. **Fix:** `@barmark/score` drops a hidden degree
before Verovio reads the file (`forVerovio`, `packages/score/src/engrave.ts`);
a part's first measure writes `<slash type="stop"/>` when the part before left
slash style on and it doesn't start in slashes itself (a two-staff part never does),
so no part inherits the one before's, and a slash-free chart writes no slash element (`slashStyleXml`, `packages/musicxml/src/measure-xml.ts`). A one-staff part
after a slashed one (`Gtr | G | C |` then a tutti `| D | G |`: the bass's opening
rest drew as four slashes) was caught in review and fixed the same day; it moved
the score round trip's `replay-holds` rests from 71 to 73. Both Verovio behaviours
are still worth reporting upstream.

### Vite 7 pre-bundles `<barmark-score>` out of reach of its worker and font; Vite 8 does not (2026-11-08, @barmark/score)

- **The symptom.** In a scratch Vite app installing the packed
  `@barmark/score` 0.1.0 (with `barmark`, `@barmark/render` and
  `@barmark/musicxml` packed beside it), Vite 7.3.7's `vite dev` drew the
  grid but clicking Score showed "The score couldn't be drawn": the worker
  (`node_modules/.vite/deps/worker.js?worker_file&type=module`) was a 404
  and Edwin failed to decode ("OTS parsing error: invalid sfntVersion").
  `vite build` failed outright: `Invalid value "iife" for option
  "worker.format" - UMD and IIFE output formats are not supported for
  code-splitting builds`. Vite 8.3.5 and `@voidzero-dev/vite-plus-core`
  1.4.0 (what Stem Shovel runs as `vite`) engraved the score, with the font
  loaded, in both `vite dev` and `vite build && vite preview`, with no
  config at all.
- **The cause.** Vite 7's esbuild pre-bundler moves `element.js` into
  `node_modules/.vite/deps/` without rewriting its
  `new URL("../../render/fonts/…", import.meta.url)` or
  `new URL("./worker.js", import.meta.url)`, so they resolve inside the
  deps folder: the worker isn't there, and the font path falls through to
  the dev server's HTML fallback (a 200 of HTML, hence the decode error).
  Vite 8's Rolldown pre-bundler rewrites both URLs to the package's own
  files. Separately, Vite 7 builds workers as `iife` by default, which
  cannot hold the worker's dynamic import of Verovio.
- **The fix.** A README note, not a code change (Vite 8 already works, and
  the font path is `@barmark/render`'s layout):
  `optimizeDeps: { exclude: ["@barmark/score"] }` for dev and
  `worker: { format: "es" }` for the build. Each was needed on its own
  (dev still broke with only the format; the build still failed with only
  the exclude), and both together are harmless on Vite 8 and vite-plus,
  rechecked in dev and preview (`packages/score/README.md`, "Bundling the
  worker"). The scratch app was not kept; to repeat it, `bun pm pack` the
  four packages, install the tarballs with a pinned `vite`, put a
  `<barmark-score>` on the page and click Score in Playwright in both modes.

### A script's own 1Password environment leaked into mac-bench (2026-11-08, scripts/dorico-midi.ts)

- **The symptom.** `bun scripts/dorico-midi.ts` failed every job with
  varlock's "MAC_BENCH_TOKEN is required", though `bin/mac-bench dorico
  --health` worked from mac-bench's own folder.
- **The cause.** Bun loads barmark's `.env.local` into the script, and its
  `OP_ENV_ID` and `OP_TOKEN` name barmark's 1Password environment (the
  one Swamp uses). The spawned `bin/mac-bench` inherited them, so
  mac-bench's varlock read barmark's environment instead of its own and
  found no `MAC_BENCH_TOKEN`. Running the wrapper from mac-bench's folder
  doesn't help: varlock prefers variables already set.
- **The fix.** The script spawns mac-bench without `OP_ENV_ID` and
  `OP_TOKEN` (`scripts/mac-bench.ts`), so mac-bench's `.env.local`
  decides. Any script that calls another varlock repo needs the same.
- **Where.** `scripts/mac-bench.ts`, `scripts/dorico-midi.ts`.

### The release gate failed on main because the checkout's packages were older than main (2026-11-08, barmark 0.21.0)

- **The symptom.** After the barmark 0.21.0 release PR merged on green
  CI, `swamp workflow run release-check --input pkg=barmark` on `main`
  failed: lint failed, four tests failed and `bun run --filter '*' build`
  failed. The same commit was green in CI.
- **The cause.** The local checkout had pulled `main` but not run
  `bun install` since before `@barmark/midi` joined the workspace, so its
  `node_modules` had no link for the new package or its dependencies.
  CI installs fresh on every run; a long-lived checkout does not.
- **The fix.** `bun install` after pulling `main`, then the gate passed
  unchanged. RELEASING.md step 6 now says to run it.
- **Where.** RELEASING.md step 6.

### MuseScore pedals one staff's track, and its slash notes sound only when a file asks (2026-11-08, midi import fixtures)

- **The symptom.** Writing the import's real files
  (`bun scripts/midi-fixtures.ts`), four things weren't as expected. (1)
  The pedalled piano (`packages/midi/tests/fixtures/piano-comping.mscx`)
  came out of MuseScore 4.7.6 as two tracks, one a staff, both on
  channel 1, with controller 64 only in the left hand's track (the staff
  the pedal line is on), pressed two ticks after the downbeat and, at a
  change, lifted a tick after the next note-on. (2) The musicxml
  fixtures' slash notes didn't sound at all, though spec 8 says MuseScore
  plays slashes as B3 or B4. (3) `importMidi(bytes, { tracks: [1] })` on
  the band with bass and drums read `Cmaj7`, `F(#11)`, `Am(9)` for C, F,
  Am. (4) The lead sheet's `FTristan`, a chord symbol MuseScore can't
  parse, sounds as F2 and F4 only, and imports as `{F}`.
- **The cause.** (1) MuseScore writes the pedal where the spanner is;
  a sequencer holds both staves (one channel), but the import held a
  released note only on the pedal's own track (`src/import/notes.ts`),
  so a right-hand arpeggio (bar 8 of the fixture) read as `{F}`, not
  `Fmaj7`. (2) Our hand-written `.mscx`
  slashes carry `<play>0</play>`; a MusicXML file's slashes, as Dorico
  writes them, come into MuseScore as notes that play (`dorico-band`
  sounds B3 and B4 on two parts), which is what spec 8 saw. (3) `tracks` reads every note of the named
  tracks, and a MuseScore part's track holds its slash notes (B3) beside its chord-symbol
  playback. (4) MuseScore plays an unparsed symbol as its root.
- **The fix.** (1) The pedal holds its channel on every track (spec 5.2,
  Claude's ruling): `notesOf` reads the tracks in one pass, merged by
  tick, then track, then file order, with the pedal per channel. (2) `bass-and-chords.mscx` writes
  its slashes without `<play>0</play>`, so one fixture has sounding
  slashes, left out as a melody (`melody-left-out`). (3) The README says
  to leave `tracks` out for MuseScore's files. (4) As intended: one pitch
  class is a note set. To learn `.mscx` syntax for a pedal, a slash
  chord's bass (`<bass>` on the line of fifths), a rehearsal mark or a
  drum kit, write the smallest MusicXML with it and have MuseScore
  convert it (`mscore -o x.mscx x.musicxml`).

### MuseScore's MIDI import keeps one text event a tick, and makes credits a lyric (2026-11-08, midi export)

- **The symptom.** `bun scripts/midi-fixtures.ts --check-export` sent
  Peaceful Dreams, Morning Song and the lead sheet through MuseScore 4.7.6
  (`mscore -o x.musicxml x.mid`). Bars, meters, keys, tempos (the
  fermata's third of the tempo included), programs and track names came
  through, and every part had the chart's played bars. But the lead
  sheet's second verse was gone (`Hap`, not `Whis`, at the first tick),
  the conductor track's `Composer: Kevin Peckham` text event became a
  verse-1 lyric on the first note of one part (the only part in Peaceful
  Dreams; in the lead sheet the chords part, `Voice chords`, not the
  melody), `Lyricist: …` at the same tick was dropped, and neither the markers (section headings), the
  title (track 1's name), the copyright nor the words (`FTristan`, a text
  event on the `Voice chords` track) appeared anywhere.
- **The cause.** MuseScore's importer, not our file: the file holds both
  verses at one tick in verse order, as MuseScore's own export writes
  them (spec 8), and `midi-file` reads every event back. The importer
  seems to take one lyric or text event a tick and to read a text event
  as a lyric; it reads no markers.
- **The fix.** None in the export: the file follows the spec, and other
  programs (GarageBand, Logic, Dorico) are checked before the release.
  The check compares measures only, not lyrics. Phase 2's import must not
  expect MuseScore's round trip to keep a second verse or the markers.

### Raising an exact pin left Bun's nested copies of the old version (2026-11-07, site bump)

- **The symptom.** barmark.dev's bump to `barmark` 0.19.1 left `bun.lock`
  with `@barmark/render/barmark` and `@barmark/sync/barmark` entries at
  0.19.0, so the site would have shipped two barmarks, although render
  and sync both ask for `^0.19.0`.
- **The cause.** `bun install` after editing an exact pin in
  `package.json` resolves the new version for the site and keeps the
  dependents' existing resolution beside it rather than deduplicating.
- **The fix.** Delete the nested `…/barmark` entries from `site/bun.lock`
  and run `bun install` again; check with
  `grep '/barmark": \["barmark@' site/bun.lock` (no lines) after every
  site bump. RELEASING.md step 12.
- **Again with `@barmark/render` (2026-11-19).** Raising the site's
  render pin from 0.21.0 to 0.21.1 left `@barmark/score/@barmark/render`
  at 0.21.0, though score asks for `^0.21.0`. `<barmark-score>` draws its
  grid with its own render, so the home page would have kept the bug the
  patch fixed. The same fix: delete the nested entry, `bun install`, and
  check `grep '/@barmark/render": \[' site/bun.lock` shows only what an
  exact pin (the CLI's) requires.

### Dorico's .mxl has no mimetype entry (2026-11-07, .mxl fixtures)

- **The symptom.** None: `readMxl` read all five of Dorico 6.2's `.mxl`
  exports. They are worth keeping because they differ from MuseScore's
  and from the archives our tests build: no `mimetype` entry at all, and
  in some the score (`<title> - Full score - 01 <flow>.xml`) comes before
  `META-INF/container.xml`.
- **The fix.** None needed; `dorico-*.mxl` and MuseScore's `*.mxl` for
  every fixture are checked in, each tested to read as its `.musicxml`
  (`programs.test.ts`). Made by mac-bench's `dorico --export mxl` and
  `scripts/musescore-fixtures.ts`.


### What Dorico 6.2 changes when it round-trips MusicXML (2026-11-07, MusicXML import)

- **The symptom.** Dorico Elements 6.2.31 opened the five MuseScore
  import fixtures and exported each again (mac-bench, Full score layout);
  all five imported differently from MuseScore's charts. Some of the
  difference is Dorico's data, some was the importer reading Dorico's
  way of writing the same thing.
- **The cause, Dorico's data** (kept in the expected charts as Dorico
  wrote it):
  - Chord symbols are global in Dorico, so the band's piano chords
    (`G/B`, `Em`) became the guitar's (`G`, `G`); with the same chords
    the two parts merge into one bare line.
  - The lead sheet's `Tristan` chord, which MuseScore kept as text and
    the import wrote `"FTristan" ?`, is gone: Dorico dropped it, so the
    bar holds the chord before (`/`).
  - The hymn's `'Twas` came back with a typographic apostrophe
    (`‘Twas`, U+2018).
- **The cause, how Dorico writes things** (fixed in the import):
  - Half-diminished is `<kind text="m7" parentheses-degrees="yes">half-diminished</kind>`
    with no `<degree>`, so the shown `m7` isn't the chord; its meaning
    went through `harteToBarmark("F#:(1,b3,b5,b7)")`, which picked
    `dim(7)` (alphabetical first of the equal names) over `m7(b5)`.
  - Section names are system text with no `font-weight`, so the
    bold-words heading rule missed `Intro` and `Verse`.
  - Empty project info is written as greyed page credits `Project
    Composer`, `Project Lyricist` and `Project Copyright`.
  - A comping bar's slashes are voice 2 and its voicing voice 1, each
    silent (a `<forward>`) where the other plays, so the import gave two
    lines.
- **The fix.** The import names a kind with no `<degree>` by its own
  Harte shorthand where one spells exactly its notes (`kinds.ts`,
  `chords.ts`: half-diminished is `hdim7`, so `m7(b5)`), and
  `harteToBarmark` also prefers a shorthand's name on a tie
  (`packages/barmark/src/chords/harte.ts`). Words that are plain (not
  bold, not italic), above the staff at the bar's start, on the score's
  first part, in a file barmark didn't write, and name a section from the
  list in `packages/musicxml/src/import/marks.ts` (`SECTION`, a trailing
  `:` or `.` left out) are a heading. `Coda` is not in the list (Kevin,
  2026-11-07): plain "Coda" is where a To Coda or al Coda jump lands, and
  reading it as a heading would change the play order; a missed heading
  only leaves the word over the bar. Bold `Coda` is a heading as before.
  Revisit only for a real file that needs it. Dorico's placeholders are dropped
  (`read.ts`). A voice of slashes and rests whose slashes sound only
  where the other voice is silent folds into it (`merge.ts`,
  `foldRhythm`), a rest with the other voice's sound in it read as a gap.
  The files and their charts are
  `packages/musicxml/tests/fixtures/import/dorico-*`, tested in
  `tests/import/programs.test.ts`.

### Dorico's MusicXML export can't be driven without a dialog, so Dorico import fixtures are exported by hand (2026-11-06, MusicXML import)

- **The symptom.** The import plan's Dorico spike wanted mac-bench to open
  a file in Dorico and send `File.Export?FilterID=…` over Remote Control.
  The command list Dorico Elements 6.2 reports (mac-bench's
  `tests/recordings/spike1.log`) gives `File.Export` an optional
  `FilterID` but lists no filter IDs, and no command names a file to
  export to.
- **The cause.** Dorico already ignores the `File` parameter of
  `File.Save` and opens the Save dialog (mac-bench FINDINGS). An export
  that can't be given a path will do the same. A dialog left open on the
  unattended cloud Mac blocks Remote Control, and with it every mac-bench
  job, until someone dismisses it by screen sharing. So the spike was not
  run live.
- **The fix.** Dorico's MusicXML files for the import tests are exported
  by hand, once: open each `packages/musicxml/tests/fixtures/import/*.musicxml`
  in Dorico and choose File > Export > MusicXML. They are checked in as
  `dorico-*.musicxml` with expected charts. Revisit if a Dorico release
  documents export filter IDs and a destination parameter.
- **Superseded (2026-11-07).** mac-bench now answers the dialog itself:
  it opens File > Export > MusicXML… from Dorico's menu and fills in the
  dialog and its folder picker through macOS Accessibility (a small
  helper app, `MacBenchAX`, granted Accessibility for Dorico alone), so
  the export runs unattended (`mac-bench dorico --export musicxml|mxl`;
  mac-bench FINDINGS). The `dorico-*` fixtures were made that way, not
  by hand; see "What Dorico 6.2 changes when it round-trips MusicXML".

### MuseScore keeps a melisma only on its syllable, and writes an elision as a glyph (2026-11-06, voice and lyrics)

- **The symptom.** An exported lead sheet went through MuseScore 4.7
  (`mscore -o`) with its lyric numbers and `syllabic` intact, but the
  `:/` notes' `<lyric number="1"><extend/></lyric>` came back as no
  lyric at all, and `<text>the</text><elision/><text>end</text>` came
  back as three `<text>`s, the middle one SMuFL's lyrics elision glyph
  (U+E551) in Leland Text, with no `<elision/>`.
- **The cause.** MuseScore models a melisma as an extension line on the
  syllable that is held, so it reads `<extend>` only beside a `<text>`
  and drops a `<lyric>` that has none. It stores an elision as a
  character in the lyric's text, and writes it back that way.
- **The fix.** The export also writes `<extend type="start"/>` on the
  syllable a `:/` holds (spec, Claude's call 11), which MuseScore keeps
  (as `<extend/>`). `scripts/musescore-fixtures.ts` checks an exported
  lead sheet's lyrics survive MuseScore, reading U+E551 as an elision.
  The import (Task 8) must read both forms: an extend on a syllable
  holds it over the following unsung notes, and U+E551 between texts is
  `~`.
- **And only on a word's last syllable** (found in review). MuseScore
  keeps `<extend>` only on an end or single syllable. A begin or middle
  syllable held by `:/` (`{G4}:maz-_{A4}:/`) comes back with no extend:
  MuseScore draws the word's hyphens across the unsung notes instead, so
  the import must read a begin or middle syllable followed by unsung
  notes as held over them too.

### MuseScore's AppImage needs `xvfb-run`; it ignores `QT_QPA_PLATFORM=offscreen` (2026-11-05, MusicXML import)

- **The symptom.** `mscore -o out.musicxml in.mscx` on the bench VM, with
  no display, aborted ("no Qt platform plugin could be initialized")
  even with `QT_QPA_PLATFORM=offscreen`, though `offscreen` is among the
  plugins it lists.
- **The cause.** MuseScore 4 picks its Qt platform itself and still
  tries `xcb`, which needs a display (and `libxcb-cursor0`).
- **The fix.** `~/.local/bin/mscore` runs the AppImage under `xvfb-run
  -a`. It still prints Qt warnings, and its exit code isn't trustworthy,
  so `scripts/musescore-fixtures.ts` judges a conversion by the file it
  wrote. The script runs only on the VM; CI reads the checked-in files.
- **Also from writing `.mscx` by hand:** a note is a MIDI `pitch` plus a
  `tpc` (its spelling on the line of fifths: F 13, C 14, … D♯ 23), at
  concert pitch even on a transposing instrument. A wrong `tpc` respells
  the note without complaint (a D♯ written as C♯ came out of MuseScore
  as C♯, and the import rightly dropped the voicing it was in). MuseScore
  4's `.mxl` names its rootfile `score.xml`, so `readMxl` must follow
  `META-INF/container.xml` rather than look for a `.musicxml` name.

### TypeScript 7's `tsc` won't run on Node 20.6, though the CLI it builds does (2026-11-02, @barmark/cli)

- **The symptom.** A CI job testing the CLI on its `engines` floor,
  Node 20.6.0, failed in `verify:package cli` with only "build failed".
  The build's own error: `ERR_UNKNOWN_FILE_EXTENSION` for
  `typescript/bin/tsc`.
- **The cause.** TypeScript 7's `bin/tsc` is an extensionless file in a
  `"type": "module"` package; Node only loads those from 20.10 or so. The
  CLI's own `dist/` runs fine on 20.6 (`--version`, `check`, `render`).
- **The fix.** The floor gets its own job (`cli-node-floor` in ci.yml,
  "package (20.6.0, cli)"): build with Node 24, switch to 20.6, then
  `verify:package cli --no-build` packs, installs and runs the CLI.
  `verify-package.ts`'s build failure also hides the build's output; to
  see it, run `bun run build` with the same Node.

### Node's `parseArgs` message for an unknown option ends on an unbalanced quote (2026-11-02, @barmark/cli)

- **The symptom.** `barmark check --foo` printed `Unknown option
  '--foo'. To specify a positional argument starting with a '-', place it
  at the end of the command after '--', as in '-- "--foo"`: the last
  quote never closes.
- **The cause.** Node's own `ERR_PARSE_ARGS_UNKNOWN_OPTION` message
  (seen on Node 22.23); the CLI passed it through.
- **The fix.** `packages/cli/src/args.ts` recognises that error and
  writes its own: `unknown flag "--foo"; a file name starting with -
  goes after --`. Other `parseArgs` messages still pass through.

### A new package's tags need the `npm` environment's tag rule too (2026-11-02, @barmark/cli 0.1.0)

- **The symptom.** The first `cli-v0.1.0` release run failed its
  `publish` job in two seconds, with no steps run and no approval asked
  for. The log was empty; the only clue was the job's annotation: "Tag
  "cli-v0.1.0" is not allowed to deploy to npm due to environment
  protection rules."
- **The cause.** Besides its required reviewer, the `npm` environment
  allows deployments only from listed tag patterns (`barmark-v*`,
  `render-v*`, `v*`). The first-release checklist covered npm's trusted
  publisher and the repository rulesets, but not this list.
- **The fix.** Kevin added `cli-v*`; the failed jobs were rerun on the
  same tag, so no version was lost. RELEASING.md's "A new package's
  first release" now has the step. When a job fails with no log, read its
  annotations (`gh api repos/<repo>/check-runs/<job id>/annotations`).

### In 0.x a caret range stops at the next minor, so a `barmark` minor leaves the renderer behind (2026-11-02, barmark 0.8.0)

- **The symptom.** Bumping barmark.dev to `barmark` 0.8.0 installed two
  copies: 0.8.0 for the site and 0.7.0 nested under `@barmark/render`
  0.7.0, whose dependency is `^0.7.0`. The renderer would have drawn
  `Am(add9)` as an error while the site's own reader accepted it, and
  `@barmark/cli` (pinning `barmark` 0.8.0 and the renderer exactly) would
  have run two grammars in one command.
- **The cause.** Semver carets treat 0.x minors as breaking: `^0.7.0`
  means `>=0.7.0 <0.8.0`. The design assumed npm would resolve one copy;
  that holds only within a minor.
- **The fix.** A `barmark` minor release is followed by a renderer patch
  that requires it (`@barmark/render` 0.7.1). RELEASING.md, "Versions",
  says so.

### Vercel Analytics' SvelteKit entry breaks every page on SvelteKit 3 (2026-11-02, barmark.dev)

- **The symptom.** With `injectAnalytics` from `@vercel/analytics/sveltekit`
  (2.0.1) the pages stopped hydrating: "`$app/stores` has been removed in
  favour of `$app/state`". svelte-check had already refused
  `$app/environment`, which Kit 3 renamed `$app/env`.
- **The cause.** The package's `/sveltekit` entry still imports
  `$app/environment` and `$app/stores`.
- **The fix.** Stem Shovel's pattern (its FINDINGS and
  `src/lib/observability.ts`): inject the generic entry once from the root
  `+layout.ts` and report each route from `afterNavigate`
  (`site/src/lib/analytics.ts`). The local preview has no
  `/_vercel/insights/script.js`, so the browser tests answer it with an
  empty script.

### A commit pushed after its PR merged never reaches main (2026-11-02, /try)

- **The symptom.** /try's follow-up fixes were on `feat/site-try` and on
  GitHub, yet main and the dev server still showed the old page.
- **The cause.** They were pushed six minutes after #42 had merged. A
  merged PR takes no more commits into main, and nothing says so.
- **The fix.** Cherry-picked into #51. Before pushing more to a PR's
  branch, check it is still open (`gh pr view <n> --json state`).

### The dev server can keep serving the branch it started on (2026-11-02, barmark.dev)

- **The symptom.** After several branch switches, barmark.bench.lj.dev
  served chart markup the working tree no longer produced (no
  `wrap="off"`), while `chartHtml` itself returned the new markup.
- **The fix.** Restart Vite after switching branches before judging the
  dev site.

### A stacked PR merged after its base lands on the base branch, not main (2026-11-01, #33/#34)

- **The symptom.** #34 (numerals) was opened against #33's branch
  `feat/transpose`. Both showed "merged", but `main` had only #33.
- **The cause.** GitHub retargets a stacked PR to `main` only when its
  base branch is deleted. #33 merged without deleting `feat/transpose`,
  so #34 stayed based on it and merged into that branch.
- **The fix.** The release PR (#35) carried #34's commit to `main`. When
  stacking, either delete the base branch when merging the first PR, or
  check that the second PR shows `main` as its base before merging it.

### `bun test` can't resolve the site's `#lib/…` imports at runtime (2026-11-02, /try)

- **The symptom.** `site/src/lib/try/read.ts` imported `matches` from
  `#lib/guide/query.js`, and `bun test` failed with "Cannot find module
  '#lib/guide/query.js'". Its earlier `import type` from the same path
  had worked.
- **The cause.** `package.json` maps `#lib/*` to `./src/lib/*`, so the
  `.js` specifier names a file that doesn't exist. Vite and svelte-check
  map `.js` to `.ts`; Bun's runtime doesn't. A type-only import is erased
  before it runs, which hid the problem.
- **The fix.** Modules under `src/lib/` that tests run import each other
  relatively, with `.ts` (as `guide/query.ts` does). `#lib/…` stays for
  `.svelte` files and routes.

### Playwright's `fill()` is itself slow on tens of thousands of characters (2026-11-02, /try)

- **The symptom.** A test pasting 60,000 characters into `/try` timed
  out inside `locator.fill`. That looked like a frozen page, but the
  page wasn't the slow part.
- **The fix.** Set the value in the page and send an `input` event
  (`locator.evaluate`), as the home page's long-text test already did.
  Before trusting a slow-input test, check that it fails against the
  code without the fix (here: with the length limit disabled).

### A scrolling box doesn't hold an absolutely placed child (2026-11-02, home page)

- **The symptom.** Giving the home page's chart a 26rem minimum width
  inside its window (`overflow-x: auto`) made the whole page scroll
  sideways on a phone, by 17px, though the window itself scrolled.
- **The cause.** The renderer's screen-reader labels (`.bm-sr`) are
  `position: absolute`. A scroll container clips only descendants whose
  containing block is inside it; with no positioned ancestor in
  between, the labels sat against the page and widened it.
- **The fix.** The window's scrolling body is `position: relative`
  (`site/src/lib/components/Window.svelte`).

### `</script>` in a Svelte component's string ends its script (2026-11-02, /try)

- **The symptom.** `/try` puts a small inline script in `<svelte:head>`
  with `{@html}`, from a template string in the component. svelte-check
  failed with "Unterminated template" and "`</script>` attempted to
  close an element that was not open".
- **The cause.** Svelte, like the HTML parser, ends the component's
  `<script>` block at the first `</script>`, even inside a string.
- **The fix.** Spell the tag in two pieces, `</${"script"}>` (as
  `site/src/routes/try/+page.svelte` does).

### SvelteKit 3 deprecates `replaceState` (2026-11-02, /try)

- **The symptom.** In development every keystroke in `/syntax` or `/try`
  logged "`replaceState(...)` is deprecated. Use `goto(url, { state,
  shallow: true, replace: true })` instead."
- **The fix.** Both pages write their query through `keepQuery` in
  `site/src/lib/url.ts`: `goto` with `replace` and `shallow`, after a
  300 ms pause, since Safari refuses rapid history writes. A build test
  fails if a page imports `replaceState` again.

### svelte-check cannot run on TypeScript 7 (2026-10-31, site scaffold)

With `typescript` 7.0.2 (the native compiler the root uses), `svelte-kit
sync` fails with "Cannot read properties of undefined (reading
'readFile')": TypeScript 7's JavaScript API has no `ts.sys`, which Kit's
tsconfig handling reads. `site/` pins `typescript` 6.0.3 for
`svelte-check` alone; the root stays on 7. Retry 7 when Kit or
svelte-check announce support.

### Biome reads only the script of a `.svelte` file (2026-10-31, site scaffold)

Biome 2.6 formats and lints the `<script>` block of a Svelte component but
not its markup, so a prop used only in the template (`children` in
`+layout.svelte`) is "unused". `biome.json` has Biome's documented Svelte
override (unused variables and imports, `useConst`, `useImportType` off for
`**/*.svelte`); `svelte-check` covers the markup.

### npm can take minutes to serve a version it has accepted (2026-10-31, 0.1.0 release)

The release workflow logged `+ barmark@0.1.0` and its provenance, yet
`npm view barmark version` said 0.0.3 for about three minutes, and the
`latest` tag lagged the version itself. Anything that checks a publish
must wait and retry: the release workflow's `confirm` job polls `npm view
barmark@<version> --prefer-online` for up to ten minutes before
installing.
Bun's own cache can lag too: `bun add` may still miss a version `npm view`
already shows, and `bun add --exact --no-cache` fixes it.

### Fallow's first run: three exports nobody imported, and a baseline for the parser's complexity (2026-10-31, Fallow)

`normalizeSymbol`, `QUALITIES` and the test fixture `timeline` were
exported but used only inside their own modules; they lost `export`. The
two verify scripts had grown the same six-line header, now
`scripts/lib.ts`. Seventeen functions sit above Fallow's complexity
thresholds, mostly the parser's line readers and `enumerateSuffixes`
(cognitive 38); rather than refactor working, well-tested code to land
the gate, `.fallow-health-baseline.json` accepts them as they stand and
fails on anything new or worse (checked by adding a cognitive-35
function: exit 1). Fallow's config is JSONC, so Biome needs
`json.parser.allowComments` for `.fallowrc.json`.

### Biome formats files that belong to other tools (2026-10-31, release process)

The first Swamp `release-check` run failed its own lint gate: Biome
reformatted Swamp's generated YAML, its Deno extension and the gitignored
`.claude/settings.local.json`. `biome.json` now reads `.gitignore`
(`vcs.useIgnoreFile`) and excludes `extensions/`, `models/`,
`workflows/` and `.swamp.yaml`, which Swamp owns. When a tool generates
files into the repo, exclude them from the formatter in the same commit.

### Swamp needs a signed-in account before `swamp repo init` (2026-10-31, release process)

`swamp repo init` stopped with "Run `swamp auth login`" because the VM's
Swamp session had expired. Sign-in is interactive, and `! swamp auth
login` in Claude Code fails ("Username and password are required")
because `!` gives the command no terminal to prompt on. The fix is an API
token: `SWAMP_API_KEY` (and `SWAMP_SIGNIN_TOKEN`) in barmark's 1Password
environment, loaded by varlock (`.env.schema`), with Swamp run as
`bunx varlock run -- swamp …`, as replicator does. Running Swamp in
GitHub Actions would need
`SWAMP_API_KEY` and `SWAMP_SIGNIN_TOKEN` as repository secrets, which is
why CI runs the same checks as plain `bun run` scripts, and Swamp wraps
those scripts locally as the release check.

### npm trusted publishing needs npm 11.5 or later (2026-10-31, release workflow)

Node 22 ships npm 10.9, which signs provenance but then publishes
unauthenticated: the first release run failed with a 404. The workflow
installs an exactly pinned npm (`npm install -g npm@12.2.1`) before
publishing. Pin anything installed in a job that holds the OIDC identity,
exactly as the actions are pinned to SHAs.

### Identical charts screenshot differently on two pages (2026-10-31, renderer browser suite)

The hostile-CSS test compares the chart's screenshot on a plain page and
on a page with hostile CSS. The charts were identical, yet 864 pixels
differed. Two causes, neither in the chart. Text anti-aliasing varies with
where an element sits on the page, and the hostile page's margins put the
chart 64 pixels further along. And the chart was 1007.3 pixels tall, so
its last pixel row was mostly page background, black on one page and
white on the other. The plain page now places the chart at the hostile
page's exact position, and both screenshots are clipped to whole pixels
(`packages/render/browser/`). To check that the test still catches leaks,
removing `:host{all:initial}` made it fail, after the hostile page gained
inherited properties the chart doesn't set itself (letter-spacing,
text-transform, font-style).

### A specificity race between bar lines (2026-10-31, renderer styles)

The repeat bar line (`.bm-bar[data-repeat-start]`, a double border) lost
to the rule that gives a row's first bar its left border
(`.bm-row>div.bm-bar:first-of-type`), so `‖:` never showed. Unit tests
saw the attribute in the markup; only a screenshot showed the line
missing. Both rules now share the same selector shape, and the repeat
rule comes later.

### npm pack would publish `workspace:*` as written (2026-10-31, workspace releases)

`@barmark/render` depends on `barmark` through the workspace
(`"barmark": "workspace:^"`). `npm pack` copies that range into the
tarball unchanged, and npm cannot install it. `bun pm pack` rewrites it to
`^` the local version, so the release workflow and `verify:package` pack
with Bun, and `verify:package` fails if any `workspace:` range survives.
The rewrite uses the version in the checkout, so `verify:release render`
also checks that version of `barmark` is already on npm: release `barmark`
first when the renderer needs something new in it.

### A package that builds only because the other one already had (2026-10-31, workspace CI)

`verify:package render` passed on the dev VM and failed on a clean
checkout: render's build resolves `barmark` through `node_modules` to
`packages/barmark/dist`, which only existed because something had built it
earlier. CI's package job would have been red for render on the first PR.
The final review caught it by running the checks in a fresh worktree.
`verify-package` now builds the whole workspace (in dependency order)
first, and the release workflow builds before packing. Before calling a
CI change done, run its steps in a fresh `git worktree` after `bun
install --frozen-lockfile`.

### `bun pm pack` takes a workspace dependency's version from bun.lock (2026-10-31, render 0.1.0 release)

Preparing `@barmark/render` 0.1.0, its packed `package.json` depended on
`barmark@^0.1.0`, although `barmark` was already 0.2.0 and the renderer
needs 0.2.0's `form` and `parts`. `bun pm pack` turns `workspace:^` into
a range using the version recorded in `bun.lock`, and neither `bun install`
nor `bun install --lockfile-only` updates a workspace package's version
there; `--frozen-lockfile` doesn't notice either. The `barmark` 0.2.0
release had left it at 0.1.0. RELEASING.md now bumps the version in
`bun.lock` too, and `verify:package` fails when a packed workspace range
is not `^` the package's own version.

### Even flex slots wrap a triplet that had room (2026-11-01, render layout)

Left-aligning chords in even shares of a bar (`flex:1 1 0` on each slot)
broke a triplet group onto two lines below about 670px, with plenty of
room left. A zero flex basis lets a slot shrink to its minimum content
width, and once the chart switches to its wrapping layout a group's
minimum is a single chord. `min-width:max-content` keeps slots whole on
a wide screen, but it also stopped a busy bar wrapping on a phone at
large text. The wide layout now keeps slots whole and the wrapping
layout gives them `flex:1 1 auto`, so they shrink only when they do not
fit. Browser tests cover both widths and the phone (`packages/render/browser/render.pw.ts`).

### A grid's auto column grows for items that span it (2026-11-01, render layout)

Indenting lyrics to the first bar line with a margin left the bar-number
column 4px wider in one section than the rest: items spanning every
column (lyrics, notes, mid-chart changes) with a margin feed their size
into the `auto` tracks they span. The bar-number column is now a fixed
width (`GUTTER` in `packages/render/src/styles.ts`), so every section's
first bar line lines up.

### `italic: true` in UnoCSS web fonts loads only the italic (2026-11-01, site chart look)

Adding Noto Serif's italic to barmark.dev with `{ name: "Noto Serif",
weights: ["400"], italic: true }` made every lyric italic too: the preset
then requests only the italic faces, and a browser with no upright face
draws upright text in the italic. Two entries, one upright and one
italic, give both faces (`site/uno.config.ts`). The site's browser suite
now checks an upright Noto Serif exists as well as the italic.

### UnoCSS gives up on web fonts after 2 seconds (2026-11-01, CI site job)

`main`'s CI went red on the merge of the barmark 0.4.0 release PR, in
the `site` job: the build stopped with "[unocss] Fetch web fonts
timeout" while fetching Noto from fonts.bunny.net. A rerun passed.
`presetWebFonts` fails the build when the font CSS takes longer than
2 s (`timeouts.failure`, default 2000), and a CI runner sometimes
takes longer. `site/uno.config.ts` then allowed 30 s and warned at 5 s.
Stem Shovel sidesteps the same problem with the `"none"` provider
under tests.

It failed again on 2026-11-02 (barmark 0.8.0's release PR), at 30 s, so
a longer timeout was never the fix: the build depended on a third
party's response time. The site now serves Noto itself: the
`@fontsource` packages (pinned) are imported in `+layout.svelte`, Vite
emits the files with hashed names under `/_app/immutable/`, and Vercel's
adapter serves that folder with `immutable, max-age=31536000`. The build
makes no font request, and readers no longer fetch fonts from bunny.
`presetWebFonts` is gone; the font stacks are in `uno.config.ts`'s
theme.
### A misspelt custom property removes the whole border (2026-11-01, renderer)

The dashed line over bars inside a rit. didn't appear, and no test
failed. The rule used `var(--bm-directive)`, which doesn't exist; the
directive colour is `var(--barmark-directive,var(--bm-muted))`. A
`var()` with no value and no fallback makes the whole declaration
invalid at computed-value time, so `border-top` became `none` rather
than falling back to a default colour. The linkedom tests check
markup, not computed style, so only a browser can catch it: the
Playwright test "bars inside a rit. carry a dashed line in the
directive colour" now does.

### A prerendered control used before the page's script runs is lost (2026-11-01, site CI)

PR #32's `site` job failed in "sorting moves rows and keeps every
example rendered": the test chose a sort and the URL never gained
`sort=name`. It passed locally. The guide is prerendered, so its search
box and sort select exist and accept input before SvelteKit hydrates;
a change made in that window never reaches the page's state, and
hydration doesn't replay it. More guide rows made hydration slower on
the CI runner, which opened the window. Delaying the site's scripts by
3 s reproduces it. The guide's interaction tests now repeat the action
until the URL follows (`untilUrl` in `site/browser/site.pw.ts`).

### A git worktree inside the repo breaks `bun run check` and Fallow (2026-11-03)

With a worktree checked out at `.worktrees/site`, the root `bun run
check` failed with "Biome exited because the configuration resulted in
errors", and Fallow warned it skipped a hidden directory. The worktree
carries its own `biome.json`, which Biome reads as a second root
configuration, and `.worktrees/` is not gitignored. Keep worktrees
outside the repository (the session scratchpad, or a sibling folder).

### xmllint reads a document's doctype from the network unless told not to (2026-11-03, musicxml)

MusicXML files carry a doctype naming the partwise DTD on musicxml.org,
and xmllint fetches it, so schema validation in tests was slow and failed
offline. `--nonet` stops the fetch; validation is against the vendored
XSD only (`packages/musicxml/tests/schema.ts`). The XSD's own imports of
`xml.xsd` and `xlink.xsd` were remote too, and point at local copies
(`tests/schema/README.md`).

### npm answers a logged-out scoped publish with 404, not 401 (2026-11-04, release)

The placeholder publish of `@barmark/musicxml` 0.0.0 failed with "404 Not
Found - PUT https://registry.npmjs.org/@barmark%2fmusicxml", which reads
as "the scope doesn't exist". The scope was fine (`npm view
@barmark/render maintainers` named Kevin); the terminal wasn't logged in
to npm. `npm login` fixed it. RELEASING.md's first-release step now says
to run `npm whoami` first.

### Dorico ends a slash region after the last measure with a direction (2026-11-04, musicxml)

Peaceful Dreams imported into Dorico showed beat slashes up to bar 125
and hollow diamonds from bar 126 to the end. The export turned slash
style on in bar 1 and never off, which the MusicXML spec says lasts to
the end of the part. Small test files showed the rule: the region ends
after the last measure holding a `<direction>` or `<attributes>` (bar
125 had the "Outro" heading; with no heading it ended after bar 1).
Restating `<slash type="start">` there or in the last bar didn't help.
Past the region Dorico shows the placeholder note itself, a whole note
with a slash notehead, which it draws as a diamond. The export now
writes one slash note per beat (`beatPieces` in
`packages/musicxml/src/rhythm.ts`), which looks right with or without
slash style; the measure-style stays for programs that use it.

### Dorico neither reads nor writes a repeat's play count in MusicXML (2026-11-04, musicxml)

Peaceful Dreams' outro `x5` imported into Dorico as a plain repeat: the
end barline's play count stayed at 2 and nothing printed it, though the
export wrote `<repeat direction="backward" times="5"/>`. Setting the play
count to 5 in Dorico 6.2 and exporting wrote a bare `<repeat
direction="backward"/>`, so the count has no MusicXML route into Dorico
at all. The export now also prints a count above 2 as words, "×N"
(`repeatWords` in `packages/musicxml/src/measure-xml.ts`).

### Dorico hides rests under slash style, and imports chord symbols as global (2026-11-04, musicxml)

Morning Song imported into Dorico showed the piano playing slashes
through its tacet bars, with the guitar's chords on both staves. Two
causes. Ours: the export kept slash style on through a tacet bar's
`<rest measure="yes"/>`, and Dorico draws slashes over a rest and hides
it. Slash style now stops in any bar with a rest (`slashed` in
`packages/musicxml/src/notes.ts`), as the MusicXML spec's own slash
example does. Dorico's: it imports every `<harmony>` as a global chord
symbol, shown on every staff that shows chord symbols, with the first
part's chord kept where parts differ, though Dorico has local
(per-staff) chord symbols and each MusicXML part writes its own. Nothing
in MusicXML marks a chord local, so a chart whose parts play different
chords loses the later parts' chords in Dorico; they are fixed by hand
there.

### A grammar section needs its barmark.dev guide row in the same pull request (2026-11-04, site)

The credits pull request (#130) failed CI's `site` job twice over: the
guide's coverage test (`site/tests/coverage.test.ts`) reads the grammar
from the repository, so a new section (7.5) needs a guide row at once;
and the home page's demo must equal `examples/peaceful-dreams.chart.md`,
which had gained credit lines. The site installs the published packages,
so before the release a credits row renders its credits as text, and the
demo would too. The guide row went into the grammar's pull request; the
example's credits wait for the site bump that installs the new barmark,
which changes the example and `site/src/lib/demo.chart.md` together.

### The release check refuses an untracked `.playwright-mcp/` (2026-11-04, process)

`verify:release` needs a clean `main`, and the Playwright MCP's
screenshots and logs land in `.playwright-mcp/` at the repository root,
untracked: the CLI 0.2.2 gate failed on them after a preview check. They
are now listed in `.git/info/exclude` on the bench VM (`git status`
doesn't count excluded files); they are never committed.

### The musicxml build has no DOM types, so `readMxl` types the platform itself (2026-11-05, musicxml)

`readMxl` passed `bun run check` and every test, then failed the package
build that the CLI's Node test runs: `tsconfig.build.json` sets `lib` to
`ESNext` alone, with no DOM or Node types, so `DecompressionStream` and
`TextDecoder` don't exist there, though Bun, Node and browsers all have
them (the root `tsconfig.json` sees Bun's types). `mxl.ts` now declares
the slice of the platform it uses (`Platform`, read off `globalThis`),
which also lets it see a missing `DecompressionStream` and say "reading
.mxl needs Node 20.12 or later". Run `bun run --filter '*' build` (or the
whole `bun test`) after adding a platform API to `src/`.

### The round trip's yardstick reuses barmark's `timeline` rather than copying it (2026-11-05, musicxml)

The import's round-trip test needed the barmark package's `timeline`
(each attack's exact place in its bar), and the plan said to copy it.
Fallow's duplication check failed the copy at once. barmark's
`tests/chart/fixtures.ts` now exports `timeline`, and
`packages/musicxml/tests/import/played.ts` imports it across packages:
one yardstick for both round trips.

### MuseScore reads a dotted note's `<dots>` only before its `<durationType>` (2026-11-06, musicxml)

The hand-written `hymn.mscx` fixture's dotted half came out of MuseScore
as a plain half followed by a quarter rest: in a `.mscx` `<Chord>`,
MuseScore reads `<dots>1</dots>` only when it comes before
`<durationType>`, and silently fills the bar with a rest otherwise. Write
`<dots>` first in a hand-written `.mscx`, and read each regenerated
`.musicxml`'s durations (and the `.chart.md` the script writes beside it)
before committing.

### Our export's pickup isn't MuseScore's (2026-11-06, musicxml)

barmark's export writes a `[1/4]` pickup as a short first measure in a
`<time>` of its own, then the full meter, with no `implicit="yes"`
(MuseScore's mark for a pickup); the import read that back as
`time: 1/4` then `time: 3/4`, so Amazing Grace never came back as
written. The import now reads both shapes as a pickup
(`settleFirstPickup` in `import/read.ts`). Since 2026-11-08 the export writes
MuseScore's shape (`opensWithPickup` in `measure-xml.ts`, since 2026-11-09 `sayablePickup`), except for a
first bar the implicit shape would read back as another meter.

### A lyric row ends its system (grammar 7.7), and examples feed several tests (2026-11-06, examples)

**Symptom:** the first draft of `examples/shenandoah.chart.md` failed the
examples test (warnings that a syllable "falls where the voice starts no
note"), then the MusicXML sounding snapshot and the export/import round trip:
the import wrote the guitar as a second system with a line of `Vox` slashes.
**Cause:** by design (grammar 7.7, not a bug), a lyric row covers the system just above it, so a part line
written after the row starts a new system; and a row's cells divide a bar on
their own grid, so three words under four notes put one where no note
starts. Every file in `examples/` also feeds `sounding.json` and the
round-trip test.
**Fix:** put the row last in its system, give it as many tokens per bar as
the melody has slots, generate the canonical text with `printChart`, and add
the chart to `sounding.json` with `bun scripts/musicxml-sounding.ts` (the
other entries do not change). Lives in `examples/shenandoah.chart.md`.

### Two programs, two shapes of a melisma's `<extend>` (2026-11-06, musicxml)

**Symptom:** a melisma our own export wrote never ended on import: the
unsung note after it came back as `:/`, a breath after a row's melisma as
`/`, and a melisma before a repeat's endings held into the first ending
(an "importer bug" and a spurious row).
**Cause:** MuseScore writes `<extend/>` on the syllable and nothing on the
notes it holds over, and draws a word's first or middle syllable held as
hyphens, so the import held a syllable until the next syllable or rest.
Our export writes the syllable with `<extend type="start"/>` and a lyric
holding only `<extend/>` on each held note, which says where the hold
ends; the import read that lyric as more of the hold and never stopped.
A row starting with `/` had the same root on barmark's side: its start
was read as holding, so the export wrote an `<extend/>` with no start.
**Fix:** a held note's own lyric (ours, or an extend's `stop`) sings `/`
and ends the hold; the begin/middle guess applies only until a verse
writes such a lyric (`tokensAt` and `Holds` in `import/lyrics.ts`). A
row starting with `/` holds what its verse last left held in play order
(`ends` in barmark's `chart/verses.ts`), and nothing before the verse has
sung; the import's `settled` (`import/verses.ts`) carries the same state
from row to row. A first cut made every row's start hold nothing, which
broke a word held across a line break, an ordinary lead-sheet shape.

### A hold follows play order, but the import reads measures in written order (2026-11-06, musicxml)

**Symptom:** a verse 2 melisma from a repeat's body into its second ending
came back with a spurious `lyrics 2: | -- |` under the first ending, a
false "verse 2 is never sung", and `-- z` for `/ z`. Carrying a row's
leading `/` from the row written before it raised importer bugs whenever
a repeat or ending lay between them.
**Cause:** MusicXML holds a syllable in written order, through the first
ending's notes; barmark holds it in play order, where pass 1 never sings
verse 2 and the second ending follows the body directly.
**Fix:** the import's holds enter each ending from what the body held,
and holds no verse its passes don't sing (`enterEnding` in
`import/lyrics.ts`, `Bar.ending` from `barsOf`). A row's leading `/`
carries from the row just before it in play order only where that is
sure (`carried` in `import/verses.ts`); elsewhere it is `--`, reported as
a loss naming the measure.

### A verse in every measure made the lyric import verses × measures (2026-11-06, musicxml)

**Symptom:** Vercel's Security Review on PR #162 flagged a denial of
service: a MusicXML file whose every measure sings a lyric `number` no
other measure sings. 4,000 such measures took 84 s to import.
**Cause:** three loops over every verse of the piece. `wordsOf` worked
out each verse's row cell in every measure up front. Each system asked
every verse whether its bars sang it. `tokensAt` looked at every verse
ever seen on each new note, because a verse that stopped holding stayed
in `holds.on` as `false`. `verseOf` also rebuilt the set of taken verse
numbers for each new one.
**Fix:** row cells are worked out when a row asks for one (`Words.cell`).
Each measure keeps its own verses (`Words.versesIn`), and a system reads
only its bars' verses (`versesOver` in `import/verses.ts`). `holds.on`
holds only the verses holding now. `PartState.taken` grows as verses are
numbered. The same 4,000 measures import in about 2 s, and
`scale.test.ts` checks the ratio against 400.

### Only the site's speed test caught a quadratic layout (2026-11-07, render)

**Symptom:** bumping barmark.dev to `@barmark/render` 0.15.0, the site's
"a 2,000-line paste renders quickly" test took 959 ms against its 500 ms
bound. `layoutChart` took about 1 s, against 0.3 s in 0.14.0.
**Cause:** `singerOf` (`render/src/verses.ts`), new in 0.15.0, asked
"does any bar of this chart sing on notes?" for each line of a chart
with no `part:` lines, reading every bar each time. The package had no
speed test of its own; the site's runs the published package, so it
noticed only after the release.
**Fix:** the answer is worked out once a parse (`singsOnNotes`, a
`WeakMap`). `render/tests/scale.test.ts` now holds the layout to linear
time (ten times the lines, at most 25 times as long), and 0.15.1
shipped the fix.
**Then:** that test's bound hid three more scans of the same kind (each
bar line filtering every played bar to find its own), because parsing,
which is linear, was most of the time it measured. A review found them by
profiling 8,000 lines. 0.16.0 indexes the bars by line once; the test
also times a chart with parts and lyric rows, where the scans cost most,
and both bounds are now 20. A ratio test only sees a quadratic term as
large as the linear work around it: profile the long case too.

### A quadratic scan no timing test could see (2026-11-07)

**Symptom:** Vercel's security review of #174 flagged the MusicXML
import: placing each text line under the staff looked the line up in
its measure's marks (`indexOf`), so a file with many words in one
measure cost n²/2 comparisons.
**Cause:** a ratio test (ten times the words, at most 25 times as
long) passed before the fix. The engine runs `indexOf` so fast that
at 250,000 words the scan was 8 of 14 seconds, still under the bound.
**Fix:** the marks before the heading are gathered once per measure
(`readMarks`, `ahead`). `musicxml/tests/import/scale.test.ts` counts
the work instead of timing it: it wraps the marks in a `Proxy`, counts
element reads, and fails at n²/2 (2,007,003 reads for 2,000 lines;
under 10 per mark now). Where a quadratic term is cheap per step,
count the steps.
**Then:** a review profiling the same file found two more per-word
scans the finding didn't name: words above the staff looked for a
`<swing>` in the whole measure (`marks.ts`, now `Context.swing`), and
text after a heading was compared with every line before it
(`structure.ts`, now a `Set`). Worst was the barmark parser:
`readWords` re-read the whole cell and re-split what came before each
quoted word, and the import's self-check parses what it writes. The
security report named one site; the class was "per word, look at all
the words". Search for the class, not the line.

### A mutation script in a shared worktree broke another agent's tests (2026-11-08, midi)

**Symptom:** during the Task 12 fix round, a parallel implementer's
tests in the same worktree failed for about three minutes, with
`segments.ts` behaving in ways no commit explained.
**Cause:** a mutation script rewrote `packages/midi/src/import/segments.ts`
in place, ran the tests and restored it. Any other process reading the
file during the run, such as a test run, a reviewer or a type check, saw
the mutant.
**Fix:** run mutants on a copy, never on the live file. Make the copy
with `git archive HEAD | tar -x -C <scratch>`, then symlink the root
`node_modules` and copy each package's `node_modules` (their links are
relative), or use a separate `git worktree`. Task 13b's experiments ran
this way.

### What the import fixtures lose on the way to a score (2026-11-08, score)

**Symptom:** `packages/score/tests/round-trip.test.ts` draws each
`musicxml/tests/fixtures/import/*.musicxml` with Verovio, imports it to a
chart, exports the chart (no `part`) and draws that, then counts measures,
staves, notes, rests, harmonies and lyric verses in Verovio's MEI. Of 17
fixtures (none refuses), `comping-guitar`, `dorico-comping-guitar` and
`dorico-lead-sheet` come back identical; the other 14 differ. Kevin's goal is
"close to the original", so each difference is pinned in `KNOWN`,
`MEASURE_KNOWN` and `STAFF_KNOWN` (original, redrawn) and fails if it moves
either way.
**Cause**, by group. "Expected" follows from the grammar; "candidate" is a
fix worth considering. Causes were read from the import diagnostics, the
fixture's `.chart.md` and the exported MusicXML, then traced into the code.
1. *Melody dropped, chords filled in* (`piano`, `dorico-piano`,
   `melody-rest`, `melody-measure-rest`, `harmony-edges`: notes 24 to 12,
   4 to 20, 5 to 28, rests 3 to 0). Import: "notes read as a melody and left
   out", so the chart is chords only. Export: a chord-only line is drawn as
   slash or voiced notes, so the note count goes up or down with no relation
   to the original. Expected (a chord-only line has no melody); the melody
   case is a candidate if a bar could keep its tune.
2. *Parts with no chord symbols are dropped* (`band`, `dorico-band`: the bass,
   notes 72 to 64 and 32, rests 8 to 0). Import warns "no chord symbols in
   these parts, left out". Expected. (2026-11-08: `band`'s rests are 8 again,
   and `part-enters` 4 to 12, `trading-fours` 8 to 16: the re-export's
   two-staff piano writes no slash style any more, so Verovio draws its
   lower staff's whole-bar rests instead of slashing them; FINDINGS "Verovio
   beside Dorico, first run", item 2.)
3. *Parts that carry the same chords become one line* (`dorico-band` staves
   4 to 1, harms 16 to 8; `six-guitars` staves 6 to 1, harms 18 to 3).
   `import/rows.ts:136` `playingOf` calls a bar tutti when every part's first
   line plays alone and all are alike; `import/write.ts:319-323` then leaves
   out the `part:` header (`labelled` is false). Expected as far as the chart
   goes: a tutti bar is one line in the grammar.
4. *A keyboard changes staves* (`piano`, `dorico-piano` 2 to 1;
   `part-enters`, `trading-fours` 2 to 3). Two causes. (i) `piano` and
   `dorico-piano` have one part, so `write.ts:321` writes no `part:` line:
   the name and the instrument are both lost and the export draws 1 staff.
   (ii) `part-enters` and `trading-fours` have `<part-name>Piano` with no
   instrument name or MIDI program, so `import/parts.ts:214` (`instrumentOf`)
   returns null and no `instrument:` is written; the export then guesses a
   two-staff keyboard from the word (`musicxml/src/instruments.ts`
   `KEYBOARD_WORDS`, used at `score.ts:183`). Candidates: the export should
   not infer a grand staff from a name when the chart's lines fit one staff,
   and the import should keep a `part:` line for a lone two-staff part.
5. *A pickup gains a no-chord symbol, an unreadable symbol loses its harmony*
   (`hymn`, `dorico-hymn` harms 6 to 7; `lead-sheet` 7 to 6). Import writes
   `N.C.` in the pickup, which the export draws as a `none` harmony the
   original never had; `FTristan` becomes `?` plus words, which draws as text
   and not a `<harmony>`. The second is expected (grammar: `?`); the first is
   a candidate.
6. *Four bars more* (`replay-holds`: measures 16 to 20, notes 137 to 160,
   rests 35 to 71, harms 33 to 40; 42 until 2026-12-02, when a jump
   into the middle of a section began to take that section's heading
   again and the Chorus's first bar on its second play stopped
   restating two chords the original does not write there). This is a `@barmark/musicxml 0.4.0`
   fuzz export (`hand-written.test.ts:134`), not a MuseScore file, with repeats,
   endings, To Coda and a segno. `import/repeats.ts` (`placeStructure`)
   decides barmark can't hold those repeats, and `import/structure.ts`
   (`readStructure`, lines 283-292) writes out the play order
   `import/order.ts` works out, giving 20 literal bars with no repeat marks. Candidate; the extra bars
   also account for the note, rest and harmony counts.
**Update (2026-12-02, the owner's decision):** the import writes the `part:`
lines whenever the file has two or more parts, or one with an instrument
barmark knows, so groups 3 and 4(i) close: `six-guitars` redraws 6 staves
(its notes 18 to 54, every guitar's slashes drawn), `piano` and
`dorico-piano` 2 (their lower staff's 4 whole-bar rests now drawn), and
`dorico-band` 3 (the bass, with no chord symbols, is still left out: group 2;
notes 72 to 64, its harmonies 16 again). And group 4(ii) closes: a keyboard
named and not declared gets a grand staff only when it writes two or more
lines, so `part-enters` and `trading-fours` redraw 2 staves (their rests 4
and 8 again).
**Fix:** none yet; the test pins the gap. To close a group, fix it, then
update the table and this entry together.
**Where:** `packages/score/tests/round-trip.test.ts`,
`packages/score/tests/helpers/music.ts` (`musicOf`, test-only);
`packages/musicxml/src/import/` (`rows.ts`, `write.ts`, `parts.ts`,
`order.ts`, `repeats.ts`, `structure.ts`), `packages/musicxml/src/instruments.ts` and
`packages/musicxml/src/score.ts`.

### Dorico's MIDI import of our exports, first full run (2026-11-08, midi)

**Symptom:** the first full live run of `bun scripts/dorico-midi.ts`
(Dorico Elements 6.2.31, all 12 charts: `scripts/dorico-midi-charts.ts`,
the examples and the lead sheet) matched every note exactly, yet the
pickup charts reported "1/4 at bar 1: changed to 3/4; 3/4 at bar 2:
dropped" (`pickup`) and "1/4 at bar 1: changed to 4/4; 4/4 at bar 2:
dropped" (`shenandoah`).
**Cause:** a comparison bug, not Dorico. Dorico kept the pickup: its first
measure is `<measure number="X0" implicit="yes">` with the full meter in
its `<time>` and one beat of music. MusicXML writes a pickup as an
implicit measure shorter than its time signature, and
`scripts/dorico-compare.ts` read the written meter as the bar's meter.
**Fix:** `PartReader.pickup` reads an implicit first measure shorter than
its meter as the pickup's own meter (its length in the written
beat, e.g. 2/8 in 6/8) followed by the written meter
from the next bar. A full, non-implicit first measure is still reported
as changed. Where: `scripts/dorico-compare.ts`,
`packages/midi/tests/dorico-compare.test.ts`.
**What the run showed:** every note exact, so no quantization tolerance
has been needed yet (`TOLERANCE` stays). Dorico keeps time signatures,
key signatures, lyrics and a tempo, and reads each track's instrument from
its name or program ("Voice chords" becomes Voice 2, "Acoustic Bass"
becomes Acoustic Bass 1). It drops every section marker (MIDI marker
events) and keeps only 2 of a rit.'s 15 tempo steps.
**Tooling:** mac-bench's `dorico --midi` job drives the import; it needed
three fixes to read Dorico's import window (see mac-bench's FINDINGS).

### Vercel's security review read our test tooling as attack surface (2026-11-08, score)

**Symptom:** the Vercel Security Review check failed on PR #223 with three
Low findings, all in VM-only or test-only code: `scripts/score-dorico.ts`
defaulted to a fixed `/tmp/score-dorico` and wrote through whatever sat at
its file names (a planted symlink would be followed); the score suite's page
server copied `?verovio-url=` into the element, so a crafted link could make
its worker import any module; and its `?count=` was uncapped. **Cause:** we
treated a dev server and a manual script as trusted by being local, but a
shared `/tmp` and a listener on every interface are reachable by others.
**Fix:** `scripts/out-dir.ts` (`outDir`: a new `mkdtemp` folder by default, a
given one must be a real folder we own; `writeFresh`: remove what's there,
then an exclusive create), tested in `packages/score/tests/out-dir.test.ts`;
the page server binds `127.0.0.1`, takes only `theme`, `engine` (a name:
`missing` or `data`, mapped to fixed URLs) and `count` (1 to 4), and answers
400 to anything else (`score.pw.ts`, "the page server takes no module URL
and caps count"). **Rule:** a script's default output goes in a fresh
`mkdtemp` folder, as the other VM scripts already do; a test server binds
loopback and never turns a query parameter into code to load. Fallow scores
code only Playwright runs as untested, so its helpers stay small.

**Again on #225 (2026-11-09):** a Medium finding on library code this time:
`@barmark/score`'s hidden-degree strip was `replace(/<degree print-object="no">[\s\S]*?<\/degree>/g)`,
run on whatever XML `engraveXml` is given; many openers with no closer rescan the rest of the
input once each (200,000 openers ran past 120 s). Now one `indexOf` pass (`forVerovio`,
`packages/score/tests/for-verovio.test.ts`, 200,000 openers in milliseconds). **Rule:** a lazy
`[\s\S]*?` between two markers on caller-supplied text is quadratic when the closer can be
missing; scan with `indexOf`.

**Again on the site PR (2026-11-09):** a Low DoS finding: Try It's Score takes a chart from a
shared link, and a 3 KB chart (a thousand-syllable lyric row inside nested repeats played a
thousand times) stayed under the site's size and bar guards but made the MusicXML export scan
the bar's whole row once per onset (`lyric-staff.ts`, `lyrics.ts`'s `sungAt`); the same shape
hid in words per slot, beam groups per value and a bare line's marks per event, and a bar line
played thousands of times copied its list of passes each time. And the score worker kept
computing requests whose element had moved on, with no deadline, so one slow job blocked every
later score on the page. **Fix:** each lookup indexed once per bar (`sungAtOf`, maps by onset
and slot, binary search), tested by `packages/musicxml/tests/export-scale.test.ts` (eight times
one crowded bar of 2,000 and of 16,000 items, at most sixteen times the time; about seven now,
22 to 44 on the old code); the finding's chart went from about 40 s to 21 s, the rest being the
370 MB of MusicXML it really writes. So `engraveChart` now refuses, before exporting, a score
whose `scoreCost` (an estimate of the MusicXML's bytes, never under it: measures of every
declared part, tacet too, slots, pitches, syllables and the escaped length of every text, times
its plays) is over 50,000,000, and MusicXML over 50,000,000 characters after. A note count
alone was not enough (a second review): long escaped words on few notes, or many tacet parts,
cost as much, and a third review found more the estimate missed (a part's silent lines, text
lines). A size estimate chases the writer; bound the writer itself: `exportMusicXml` takes
`maxLength` and stops at the first measure past it (`tooLarge`), which `engraveChart` sets to
50,000,000, keeping `scoreCost` only as a cheap early refusal. The engine gives the worker one job at a time, drops superseded requests still
waiting, and cuts off (terminate, fresh worker loading the Verovio the first one did) a job
whose Verovio load runs past `LOAD_DEADLINE_MS` (60 s), or whose engraving, timed from the
worker's `Ready`, runs past `JOB_DEADLINE_MS` (20 s) or past `SUPERSEDED_GRACE_MS` (3 s) once
superseded; a crash fails only its own job. Tested with a fake worker and fake timers in
`packages/score/tests/engine.test.ts`. Timing a job from `postMessage` would have counted a
slow 7 MB download against it (a second review again). **Rule:** any code a shared link reaches is
attack surface: a per-item `find`/`filter` over a bar, row or play order is quadratic in what
an author can write, so index it once; output a short input can multiply (repeats) is
bounded where it is made, by a budget the writer charges as it writes; an estimate made beforehand
is only an early refusal;
and work for a page in a worker is cancellable and bounded, since `postMessage` can't take a
job back, with a download's budget kept apart from the work's.

**Again (2026-11-09, barmark): source × plays.** Two Low findings on barmark.dev's Try It, which
parses a shared `?q=` link on load. Its guards (50,000 characters, 10,000 played bars) bound each
factor, not their product. (1) Lyrics: `verses.ts` built fresh `{ at, syllable, note }` objects on
every play, so one chord under 3,000 syllables `x10000` made 30 million objects from 6 KB (7 s,
1.7 GB). (2) Pedal: `pedalWarnings`, run on every parse, walked every slot of every played bar
through `pedalStates`' matrix; one bar of 12,000 slots `x10000` took 36 s. The audit found the
same shape in `checkPushes` (`slotTimes` on every play), the notes' syllables and onsets, and in
`@barmark/render` (`singsOnNotes` read every syllable of every played bar). **Fix:** `perWritten`
(`shares.ts`) remembers what a written bar's slots give in a meter; `singing` reads each row's
cell once per what it holds as it begins, and a pass touches only the verses it sings;
`pedalWarnings` streams, each written bar's effect walked once from up and once from down;
render's lookup is a `WeakMap` on the shared syllables. Now 54 ms (lyrics) and 0.6 s (pedal),
heap flat. `packages/barmark/tests/chart/play-scale.test.ts` checks the sharing by identity and
the time ratio (ten times the written and the plays, under thirty times as long);
`render/tests/scale.test.ts` the layout. **Rule:** a played bar shares its written bar's data;
per-play cost is O(1) beyond what differs by pass. Look for the class: anything in the expansion
that maps over a bar's slots or syllables runs once per play.

**Then, the review of the fix (2026-11-09):** three more products reachable from `?q=`. (1) Verse
rows × plain replays: outside a repeat a bar sings every verse, so 1,560 rows under a section
replayed 5,000 times made 7.8 million verse references (1.3 s, 61 MB); the verses a written bar
sings when it plays again now count toward `expand`'s `work` budget (its first play's are bounded
by the source), so it stops with the existing error (0.1 s, 2 MB; real charts use at most 153 of
100,000). (2) Parts were cubic: each stream scanned its system for its own line at every line it
projected (`ownLine`), and the systems, the reference line's vote, the declared labels and the
singers' lines were each rebuilt or rescanned per part. 600 one-bar parts (19 KB) took 9 s; now
0.1 s, and 1,500 parts 0.9 s (`parts-scale.test.ts`). That figure was one bar per part only: a
second review found the same class one layer on. Lyric rows were gathered by copying their list
per row (1,383 parts under 1,383 verses, 18 s), and every part read every line although it may
play only its share of the 10,000 bars (3,227 parts resting through 2,000 systems, 19 s; 2,113
parts under 6,339 tutti lines, 27 s). Now each part reads at most its share of the work in lines,
and its projection stops building there (all three about 1 s at 50 KB). The same review found that a budget's
message and side effects must follow the output: the verse stop named bars a `->` had cut, and the
bar it stopped had already been checked and sung. A budget is checked before the work it guards,
with a question that has no effect (`Sing.verses`), and its message counts what is output. (3) Diagnostics: each silent pass of a
2,500-verse bar played 10,000 times warned separately, naming every verse: 7,500 warnings, 105
million characters, all rendered by the site. Now one warning per line with its passes as ranges
and long lists cut short. Also: a ratio test's small side must take milliseconds (the lyric
row's took 0.7 ms, so one pause could fail it), and checking the old code fails it must finish
(60,000 syllables × 6,000 plays ran past five minutes; 6,000 × 100 against ten times both fails
at 96×). **Rule:** the output is attack surface too: a diagnostic repeated per play, or one that
lists everything, multiplies like the data does.

**And a third review (2026-11-09):** the same class, one layer on again. Every part singing
(`a |{C4}:la|`, one line each) found each stream's voices by asking every voice for its stream,
which scanned the streams: streams × voices × streams, 59 s at 50 KB. A part's own line was looked
up again at every line of its system; each part walked every line of the chart (only its own and
the shared ones can play in it); the score order rebuilt every system's by-part map once per
part; a row under a replay heading was copied onto every line of the replayed system, rows × parts.
Fixing the three named shapes one at a time would have left the rest, so this round listed every
loop in `packages/barmark/src` that nests over parts, voices, lines, systems, rows or played bars,
with its bound at 50 KB and 10,000 bars, and gave each one past O(source + played bars) an index
built once (a `Map` by label, a `WeakMap` by array identity, a list shared per unit, a lookup
memoized as played). The audit found eight more, among them printing (a 10,000-bar line counted
its bars again per bar, 2.2 s) and the lyric rows' `covers` (one copy per row). One test,
`many parts times anything` in `parts-scale.test.ts`, builds each worst shape at 200 and 1,600
parts and fails past 20× (linear measures up to 9×; the old code 38× to 441×). **Rule:** after
two reviews of one class, stop fixing instances: list the nested loops and their bounds, then index
every one that multiplies two inputs. Suppressing what a stop explains must be just as exact: dropping
every "never sung" after a stop hid a real one (verse 3 under `x2`); the rows a stop cut off are
those never reached, or reached in a repeat with passes enough for their verse (`BarSource.passes`).

### Vite 8 bundled Verovio into the score's worker, so a CDN copy was a second download (2026-11-10, site)

- **The symptom.** With `verovio-url` and `verovio-integrity` pointing at
  jsDelivr, barmark.dev's built worker was still 8.5 MB: a reader pressing
  Score fetched the worker, with Verovio inside it, and then Verovio again
  from the CDN.
- **The cause.** Vite builds workers as `iife` by default, which cannot
  split, so the worker's fallback `import("verovio/wasm")` was inlined.
  The score README says Vite 8 needs no config, which is true for drawing a
  score, not for keeping Verovio out of the worker.
- **The fix.** `worker: { format: "es" }` in `site/vite.config.ts`: the
  worker is about 200 KB and Verovio a chunk of its own, fetched only when
  the CDN copy fails. `site/tests/build.test.ts` checks the sizes, and the
  browser suite checks the score loads from jsDelivr with no fallback
  warning. A site using `verovio-url` on Vite 8 needs the same setting;
  the score README should say so.

### `@barmark/midi` has a `src/version.ts` that RELEASING step 2 did not name (2026-11-10, midi 0.3.1)

- **The symptom.** The midi 0.3.1 release PR's `check` job failed on
  `exportMidi > the version is the package's`.
- **The cause.** `packages/midi/src/version.ts` holds `VERSION`, and a test
  compares it with `package.json`; step 2 named only musicxml's.
- **The fix.** Bump it with the package version; step 2 now names both.

### A 312-bar lead sheet is still one page at width 375 (2026-11-10, engraver)

- **The symptom.** The equivalence gate's long chart, written to cover page
  breaks, engraved as one page at both widths with 312 bars.
- **The cause.** Score's `LAYOUT` asks Verovio for `pageHeight: 60000`
  (Verovio's ceiling) with `adjustPageHeight`, so a page holds about 270
  systems: at 375 wide and two bars a system, some 540 bars of a one-staff
  lead sheet.
- **The fix.** `packages/engraver/tests/fixtures/long.chart.md` has 528
  bars (12 sections of 44), two pages at 375 and one at 1000. The cost is
  time: it is the gate's slowest width-375 engraving, so it is the chart
  that Q1's 500 ms rule measures.
- **The decision.** Kevin kept `-Oz` (2026-11-10): the 500 ms rule reads
  real charts only, not `long.chart.md` (the gate's ⚠ line follows), as
  written under Q1 in `docs/superpowers/specs/2026-11-10-engraver-package-design.md`.

### Dependabot proposed `@types/node` 26 for packages that support Node 20 (2026-11-12, repo)

- **The symptom.** Dependabot's grouped dev-dependency PR #275 raised
  `@types/node` from 20.19.43 to 26.6.5, and every check passed.
- **The cause.** Every package's `engines` says `node >=20` (the CLI
  `>=20.6`), and `@types/node` is pinned to 20 so that tsc rejects any API
  a Node 20 user lacks. Node 26's types accept those APIs, so the guard
  would have gone quietly; green CI proves only that today's code compiles,
  and the CLI's Node 20 job runs only the code it reaches.
- **The fix.** `.github/dependabot.yml` ignores semver-major updates of
  `@types/node`; raise it by hand together with the engines floor.

### `gh pr edit` fails on the Projects (classic) deprecation (2026-11-12, tooling)

- **The symptom.** `gh pr edit N --body …` failed with an error about
  GitHub Projects (classic) being deprecated, on the site examples PR #282.
- **The cause.** The VM's `gh` (2.45) also queries a PR's classic project
  cards when it edits it, and GitHub has retired that API.
- **The fix.** Edit through the REST API instead:
  `gh api -X PATCH repos/kevinpeckham/barmark/pulls/N -F body=@file`
  (`-F` reads the file; `-f` would send the text "@file"), or upgrade `gh`.

### A question asked once a replay read every play of the line each time (2026-11-19, render)

- **The symptom.** With `melody: false`, a lead-sheet section of one long
  melody bar replayed 1,000 times took 42 seconds to lay out; the default
  took a tenth of a second. Three review rounds had passed the option,
  each comparing models and markup over a corpus of charts; none timed it.
  Vercel's security review of pull request #341 found it.
- **The cause.** `layoutLines` runs once for every occurrence of a section.
  The new test for a melody line (`melodyOnly`) read the line's written
  cells and `barsOn(line)`, which holds every play of the line, so each of
  `n` replays read `n` plays of `n` slots: `n` cubed, for output of `n`
  short rows.
- **The fix.** The answer is kept by line number for the layout
  (`Context.melodies`), and a bar's slots are read once however often it
  plays (the parser shares one array between plays, as `verses.ts` already
  relied on). `scale.test.ts` holds it: ten times the slots and replays in
  at most twenty times the time.
- **The rule.** Anything reached from `layoutLines` runs once a replay.
  Whatever it reads from `ctx.bars` it must read once a line, and a new
  option gets a test in `scale.test.ts` in the same change, not after a
  reviewer asks.

### A bar cut by a time signature can have thousands of beats (2026-11-20, midi)

- **The symptom.** A file under 100 KB (one held note; a 255/2 time
  signature every 2,039 ticks at 4 ticks a quarter) made the line reading
  build 20 million beat objects, inside every bound the import states.
  Vercel's security review of pull request #348 found it; the chord
  reading never counts beats, so `main` was not affected.
- **The cause.** `gridOf` cuts a bar at a time signature inside it and
  gives it a meter in sixteenths (`cutMeter`), here 2039/16. `quantize`
  makes a beat for each, and `statesOf` an array for each beat. The bar
  limit (10,000) bounds bars, not beats.
- **The fix.** Before any beat is counted, `line.ts` (`writes`) asks
  whether a chart can write every bar's meter (1 to 32 over 2, 4, 8 or
  16, `parseMeter`). If not, the line reading stops and the file is read
  as chords: sync would have left such a meter out, so the line could not
  have been written in it anyway. That also bounds the beats at 32 a bar.
- **The rule.** A new stage that expands the grid (beats, points, cells)
  states its own bound in the units it expands, and checks it before it
  allocates. The reviewers' scale runs grew notes and bars; none grew a
  bar's meter.

### npm listed a version five minutes before it served the tarball (2026-11-20, release)

- **The symptom.** The `midi-v0.4.0` release run published, and its
  `confirm` job failed: `npm install @barmark/midi@0.4.0` got a 404 for
  `midi-0.4.0.tgz` six times over 70 seconds. `npm view` already showed
  0.4.0 as `latest`, and npm's status page said all systems operational.
- **The cause.** The registry's metadata and its tarballs are served
  apart. The tarball answered 404 from the publish at 13:42:19 UTC until
  about 13:47; usually the gap is seconds, which is what `confirm`'s six
  tries allow for.
- **The fix.** Nothing was wrong with the package. Once
  `curl -sI https://registry.npmjs.org/@barmark/midi/-/midi-0.4.0.tgz`
  answered 200, `gh run rerun <run> --failed` ran `confirm` again and it
  passed; `publish` had succeeded and is not run again. A failed `confirm`
  means a broken package (RELEASING.md) only when the install reached the
  package: read its log for a 404 on the tarball first.

### A browser test read an element in the gap where the page swaps it (2026-11-22, site tests)

- **The symptom.** `a chart on the dark page keeps the dark look` failed
  on CI with "Failed to execute 'getComputedStyle' on 'Window': parameter
  1 is not of type 'Element'", twice in one day, on pull requests that
  changed no site code. It passed locally every time.
- **The first diagnosis was wrong.** We took it that Try It has no chart
  until its script runs, and made the test wait for a chord
  (`page.waitForFunction`) before reading it. It failed again the same
  day.
- **The cause, measured.** Sampling the first chart's shadow root on
  every mutation and frame showed Try It is prerendered with a chart,
  chord and all, from the first few milliseconds. Some 300 to 550 ms in,
  the page's script replaces that element with a new one for the link's
  chart, and the new element is empty for 20 to 30 ms before it draws. So
  the wait passed at once, on the prerendered chart, and the read that
  followed in a second step could land in the gap. On a browser slowed
  eight times the old two-step read fails within four runs.
- **The fix.** One read that answers `null` until the chart, the chord and
  the element are all there, repeated with `expect.poll` until it equals
  what is expected. On Try It it also names the first chord, so the chart
  read is the link's and not the prerendered one.
- **The rule.** "Wait for it, then read it" is two steps, and the page can
  change between them. Read once and poll the whole answer. And when a
  flaky test is fixed without the failure ever having been reproduced,
  the fix is a guess: measure what the page does before the next one.

### A sum of bar lengths landed a hair past the time it should equal (2026-12-01, barmark)

- **The symptom.** `keyFromChart` named a key change one bar early: 100
  bars of C then 100 of F♯ at `tempo: 100` read the change at bar 100,
  where 101 is right. The keys, `home` and `margin` were right.
- **The cause.** A key starts at the bar its ten-second window starts
  in. A window's start is exact (10, 20, 30 …); a bar's start was the
  running sum of the bars before it, and 2.4 seconds added a hundred
  times is 240.00000000000045, not 240. The comparison `barStart <=
  windowStart` then failed by rounding alone. An exact check over 1,668
  charts found main wrong on 29.
- **The fix.** A bar start within a billionth of the window's start
  counts as reached (`SAME_TIME` in `keyFromChords.ts`, the tolerance
  `home` already used for two keys held as long). The test runs five
  tempos whose bars do not add up exactly, and one window that starts
  inside a bar, which must still name that bar.
- **The rule.** Two times that should be equal, one of them a running
  sum, are compared with a tolerance or not at all. This is the second
  place in this module rounding decided an answer (the first was `home`
  on a tie): look for a third before adding another comparison of sums.

### A review fix made the new command quadratic, and Vercel's review caught it (2026-12-02, cli)

- **The symptom.** Vercel's Security Review failed on the `barmark key`
  pull request: a 150 KB chart that changes its declared key and its
  chords every bar took the command 25 seconds, where reading the chart
  takes under one, and its plain answer held a 334,000-character line.
- **The cause.** The first version compared one declared key with the
  home key. The review of that version rightly asked for every declared
  key to be compared with every key read, and the fix did exactly that:
  `read.keys.filter((k) => !declared.some(...))`, ten thousand by ten
  thousand. Neither our reviewer nor the 13 mutations looked at size,
  because the first version had no loop to worry about.
- **The fix.** The declared keys' identities (pitch class and scale) go
  in a `Set` once, and each read key is one lookup; the lists in the
  plain answer stop at twelve with a count (`packages/cli/src/key.ts`).
  A test runs that chart and holds the command to about the time of
  reading it.
- **The rule.** A command over a chart can be handed a chart at the
  parser's limits (10,000 played bars, each its own key). When a fix
  turns "one against one" into "each against each", ask how many there
  can be, and bound what is printed as well as what is computed.


### A grid had no way to know its own width, until `tan(atan2())`, which we then took out (2026-12-04, render)

- **The symptom.** Plain rows moved from flex wrapping to the systems'
  arithmetic (bars a line from the room at the section's fit step, less a
  5em allowance). Measured on the seven `examples/` charts at 320, 360,
  390 and 430 px, 121 of 248 rows took more lines than flex wrapping gave
  them, and none fewer: at 430 px a four-bar row that fits on one line
  went to two.
- **The cause.** Two estimates stacked. A fit step is 4em wide, so its
  room (the step less 4) can be nearly 4em short of the box; and the
  allowance counts the chart's padding, which the container's width
  already leaves out. A stylesheet cannot divide a length by a length to
  get the box's width as a number in most browsers yet.
- **The fix.** `tan(atan2(100cqi - var(--bm-gw) - 1.6em, 1em))` is the
  box's width less the gutter and the repeat count, as a plain number of
  em: `atan2` takes two lengths and `tan` gives back their ratio. Plain
  rows count their bars from it (`packages/render/src/styles.ts`, the
  `PLAIN` rule); systems still count from the fit step, as before. With it
  32 of 248 rows take more lines than flex wrapping, all because a row's
  every bar is counted as wide as its widest.
- **Then.** The later lines' numbers vanished: the number is drawn in a
  smaller type (`.84em`), and a custom property's lengths are resolved
  where it is finally used, so `1em` in the number's own `--bm-n` was the
  number's em, it counted four bars a line where its row had two, and its
  opacity put it on no cell. The number now counts in its own em
  (`--bm-cq: 84cqi` against `1em`), redeclaring the room, `--bm-f` and
  `--bm-n` on its pseudo-element. A test that measured the drawn number
  caught it; a test of the markup could not.
- **Also.** A grid item's `max-width:100%` caps its max-content
  contribution, so a bar with chord notes wrapped them inside the bar at
  640 px: plain-row bars set `max-width:none`. And at 400% text a bar
  beside the gutter is wider than the box, so the gutter takes its own
  line (`--bm-f` 0) rather than push the page sideways.
- **Then taken out.** The review found the measured width wrong in three
  ways. The number's second count, in its own em, could round apart from
  the row's (Firefox at 696 px: the row 4 + 4, the second line with no
  number). A rehearsal mark's box (`font:700 .85em`) and a host's
  `::part(bar)` font size change the em again, so the count on that cell
  differed and a stray number was drawn inside a bar. And whether Safari
  takes a number made from a length in `repeat()` and `grid-column` could
  not be checked here. The room is now a plain number set by container
  steps an em apart (`@container bm (min-width:Nem){.bm-grid{--bm-pr:N}}`,
  10em to 60em), the gutter's width a number too (`--bm-gn`), so `--bm-n`
  holds no length and is the same wherever it is read; the pseudo-element
  only inherits it.
- **And the gate.** The wrap rules' `@supports` tested
  `round(down,3.5,1)`, but the rules wrote `round(down,x)` with no step,
  which Firefox before 125 and Safari before late 2024 reject: those
  browsers passed the gate and then dropped the declarations. A unit test
  now holds every `round()` in the stylesheet to its step.
- **The rule.** A number that decides layout is computed from numbers,
  never from a length, when more than one element reads it: a length's
  units resolve where the custom property is used, in that element's own
  em, so two readers can disagree. And a gate is only as good as its
  likeness to the rules behind it: test the exact form the rules use.
  And Firefox and WebKit cannot be run with the repository's Playwright on
  the VM (its pinned builds are not installed, and WebKit lacks system
  libraries): Firefox was checked with playwright-core 1.64.1 against the
  installed `firefox-1555`, outside the repository.
- **And a 3px bar line on every chart.** The wrap's bar-line rule,
  `border-left-width:calc((1 - min(var(--bm-k),1)) * .075em)`, read
  `--bm-k`, which only the fit step sets (it needs `--bm-n`). Off the fit
  step, which is every unwrapped row, the `var()` had no value and no
  fallback, so the declaration was invalid at computed-value time and the
  width fell back to its initial value, `medium`: 3px. A `grid-column`
  that fails the same way falls back to `auto` and looks right, which is
  why the same hole was harmless elsewhere. The whole browser suite passed,
  because none of its tests compared an unwrapped row's bar lines with the
  stylesheet before the wrap rules. Now a first cell's bar line comes from
  `var(--bm-k,var(--bm-k0))` (`--bm-k0` 0 on a row's first cell, 1 on the
  rest), a test compares every bar line of unwrapped rows, shared and by
  row, with the stylesheet without the wrap rules, and the invariant test
  over 36 rows and 15 widths checks each line's first bar line against
  `main`'s width. The rule: a `var()` read outside the condition that sets
  it needs a fallback, unless the property's own fallback is what you
  want; and a layout change needs a test of what it must leave alone.
- **And systems (2026-12-07).** Writing the plain row's rules once for
  both a plain row and a system's rows (`:is(.bm-grid>.bm-row,.bm-system>*)`)
  made a system's own count rule lose: `:is()` takes its most specific
  argument, so the shared selector weighed five classes and the system's
  `.bm-system>*>.bm-repeat` four, and an unwrapped system's count left the
  section's last column. The system's rule now names `.bm-row`. Then above
  96em (1536 px), where no fit step sets `--bm-room`, a count rule failed
  although every term that used the missing value was multiplied by zero:
  a `var()` with no value makes the whole declaration invalid at
  computed-value time, whatever it is multiplied by, and `grid-column` fell
  back to `auto`. The terms read off the step now carry fallbacks
  (`var(--bm-x,1)`, `var(--bm-s,0)`). Both were caught by comparing an
  unwrapped chart with systems against the stylesheet without the wrap
  rules, at 900 and 1600 px; the system invariant sweep could not see
  them, since a count after the last cell passes it in the wrong column. The rule: an `:is()` list is
  as heavy as its heaviest member, and multiplying by zero does not guard
  a `var()`.
- **A system's columns cannot shrink, so its estimate must not assume they
  do (2026-12-07, #431's review).** The trailing-cell rule budgeted a
  line's last bar at that bar's own width (`--bm-wl`), as a plain row's.
  In a system every track is `minmax(max-content,auto)`: a column is as
  wide as its widest bar on any line, so at one bar a line the last bar's
  column is the widest bar's, and a fermata put beside a narrow last bar
  ran up to 58 px past the box (38 of 11,016 layouts in the review's
  differential; a plain row's `min-content` tracks absorbed the same error).
  A system's line is now budgeted at the widest bar for every column it
  fills (`--bm-xb`), and the invariant sweep gained systems of mixed widths
  with cells after the last bar, which fail without it. The rule: an
  estimate of a grid line must price each track as the grid sizes it, not
  as the cell in it. A second case, in Firefox only (re-review, same day):
  where the cells after the last bar flow onto a line of their own they
  land in the bar columns, and a `D.C. al Fine` wider than every bar
  widened its column, so the lines above it ran their count 4 to 12 px past
  the box. A system's widest (`--bm-w`) now counts those cells too.
  Chromium drew the same chart inside the box, so only a Firefox probe
  showed it; the sweep now holds narrow bars with a wide jump.
- **A sum of estimates needs room to spare (2026-12-07, re-review).** The
  one-line rule took one line where a row's or a system's bars, each at its
  estimated width, summed to no more than the room. The estimates are
  calibrated on Chromium; Firefox drew Amazing Grace's bars 12 to 15
  percent wider (a bar 171 px against 148, a melody slot 51 px against 41),
  so its systems ran up to 21 px past the box at 800 to 920 px, where main
  wrapped them. The balanced count never showed this, since a count of the
  widest bar leaves slack in every narrower one; a sum has none by
  construction. The shortcut now asks for a tenth to spare (`--bm-o`: the
  sum and the cells after the last bar, times 1.1), and a browser test pins
  the factor by measuring the room the stylesheet resolves (a probe as wide
  as `--bm-free` em). Safari, on a phone above all, is unmeasured.
- **Known limits of the wrap's estimates, queued (2026-12-07).** Where the
  last bar moves down with the cells after it (`--bm-s`), the bar before
  it can be left alone on its line: `Gtr | C | D | D | D | G | ... | D.C. |`
  over a second part, at 430 to 470 px, draws 3 / 1 / 3 where it drew
  4 + 3. And a bar's width is an estimate: a metered bar (`[2/4] Gmmaj7`)
  is estimated at 5.8em and drawn at 6.1em, so a row that fits on one line
  by its summed widths exactly at its threshold is squeezed there. Both
  are the estimate, not the arithmetic: fixing them means a better
  per-bar estimate or a measurement, not another rule.

### Two flaky home-page tests were the page losing what a reader did before its script ran (2026-12-07, site)

- **The symptom.** `the key › works from the keyboard` failed once in CI
  (2026-12-05: after Escape and ArrowDown, no "G (original)" in the Key
  menu) and `markup in the source is shown as text, never run` once
  locally (2026-12-04: the chart did not show the new title). Both passed
  on a re-run. Plain repeats (6 workers, 50 each) never failed; 24
  workers, 200 each, failed the key test 7 times and the markup test 17.
- **The cause, two site bugs.** Both tests `fill` the home page's source
  right after `goto`, and under load that lands before or during
  hydration. The failure snapshots showed two things a person can do too.
  1. *An edit made before the script ran was never drawn.* Svelte adopts a
     pre-hydration edit into `text` while hydrating, before `ChartRender`
     starts; `ChartRender` took `text` at start as the text it had drawn,
     but hydration keeps the server's markup, of Greensleeves. Its effect
     saw nothing new and the chart stayed Greensleeves beside the edited
     source, until the next key.
  2. *A caret or selection made before the script ran was lost.*
     Svelte's `remove_textarea_child` empties an unedited textarea on
     hydration and `bind:value` writes the value back, which sends the
     caret to the end. Playwright's `fill` selects all, then inserts in a
     second step: when hydration fell between, the new text was appended
     to Greensleeves, whose key, Am, the Key menu then offered. Try It's
     box lost a selection the same way (select all, type `| D |`, get
     `Cø| D |`).
  Both were reproduced deterministically by holding the page's script
  (`holdScript`), as a slow connection would.
- **The fix.** `ChartRender` writes a fingerprint (FNV-1a) of the text it
  drew into its prerendered markup as a comment, and on mount draws again
  if the markup in the page (the server's, after hydration) is of other
  text; a text too long to preview at that point is never drawn, as on
  the normal path. `keepBeforeHydration` (`site/src/lib/textarea.ts`),
  called from `SourceEditor` and Try It before their markup hydrates,
  assigns the prerendered textarea's value to itself: that marks it edited
  without moving the caret, so Svelte adopts its value and never rewrites
  it. A first version put the selection back with `setSelectionRange` on
  mount; review replaced it, as that could pull focus back to a box the
  reader had left in Safari. The adopted value is the browser's, which
  drops a leading newline and turns CR LF into LF, so unit tests hold
  every example to neither. Try It's own edit-before-script case was
  never broken: its reading follows a second state an effect updates
  after mount. Six tests hold the script (and check it really was held)
  and cover an edit, a selection with the focus kept, an untouched page
  (no redraw, Reset disabled) and an over-long paste. After: 200 runs
  each of those six and the two flaky tests at 24 workers, no failure.
- **The rule.** A prerendered page is usable before its script runs, and
  a test that acts right after `goto` is a reader on a slow connection.
  When such a test flakes, hold the script and act first: what is lost
  there is a site bug, not a test to make wait.
