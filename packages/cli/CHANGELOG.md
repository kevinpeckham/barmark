# Changelog

All notable changes to `@barmark/cli` are recorded here. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the
package uses [semantic versioning](https://semver.org/).

## [Unreleased]

## [0.24.8] - 2026-12-18

### Changed

- Uses @barmark/score 0.12.5 (fixes to the `<barmark-score>` element: a
  server-drawn chart taken over when the element is defined first, focus
  kept through a redraw, the Grid / Score switch out of print). `render
  --score`'s page has no switch and draws the same as before.

## [0.24.7] - 2026-12-18

### Changed

- `render`'s page: a system (a chart with parts) too narrow for its label
  column now puts each part's bar number and label on a line above its
  bars instead of scrolling sideways, on a phone-width screen and in
  print (@barmark/render 0.29.0 has the details).
- Uses @barmark/render 0.29.0 and @barmark/score 0.12.4.

## [0.24.6] - 2026-12-16

### Changed

- **A chart whose sung words would place more than a million syllables
  is refused.** A verse is placed again in every meter its bars play in,
  so a 200 KB chart could keep 12.9 million syllables in 1.3 GB. `check`
  and every command that reads a chart now report "expansion stopped
  after N bars: its sung words place too many syllables (1,000,000)" on
  the line of the bar that would pass it, as they report the 10,000-bar
  cap. Ordinary charts are far below it: a hymn of twelve verses over 64
  bars places about 6,000 (barmark 0.31.0 has the details).

### Fixed

- Hostile charts that took many seconds or gigabytes are read in linear
  time: many `%` bars after a long bar, a long bar played in many
  meters, a long melody under a long lyric row (`check` and every
  command; barmark 0.31.0); parts whose long bar is played many times
  (`render`; @barmark/render 0.28.1); passes written out and replays
  after many bars (`export`; @barmark/musicxml 0.14.1); a long bar
  played many times (`render --score`; @barmark/score 0.12.3). Output
  is unchanged.
- Uses barmark 0.31.0, @barmark/render 0.28.1, @barmark/musicxml 0.14.1
  and @barmark/score 0.12.3.

## [0.24.5] - 2026-12-15

### Changed

- **`barmark render` refuses a chart too large to draw.** A short chart
  could ask for hundreds of millions of characters of HTML through
  replays, repeats and `%` (20 KB wrote 471 million). Past 60,000,000
  characters, or a layout of 4,000,000 units, the output is now the
  chart's title and one line, "This chart is too large to draw: with
  every replay, repeat and % written out, it is too long to show."
  Unreadable text is drawn shortened (a slot past 64 characters, a line
  with an error past 1,024). Ordinary charts draw as before
  (@barmark/render 0.28.0 has the details).
- **`barmark import` bounds the lyric rows it writes.** From a MIDI
  file, rows and their bar lines print at most 10,000,000 characters; a
  verse past that is left out with a warning (@barmark/midi 0.6.0). From
  MusicXML, the rows keep within a budget of lyric cells the parser can
  read back (30,000 for a singer with chords and a melody), a system or
  replay keeping its lowest verses that fit, with a warning naming each
  measure (@barmark/musicxml 0.14.0).

### Fixed

- Hostile charts and files that took many seconds or gigabytes in
  `check`, `render --score`, `export` and `import` are read in linear
  time (barmark 0.30.1, @barmark/score 0.12.2, @barmark/midi 0.6.0,
  @barmark/musicxml 0.14.0).
- Uses barmark 0.30.1, @barmark/render 0.28.0, @barmark/score 0.12.2,
  @barmark/midi 0.6.0 and @barmark/musicxml 0.14.0.

## [0.24.4] - 2026-12-11

### Changed

- **`barmark import` respells a key a chart can't write.** A part whose
  key at sounding pitch has a tonic with more than one sharp or flat (an
  alto sax written in G♭ major sounds in B𝄫 major) had its key left out
  with a warning; it is now read as the enharmonic key (`key: A`), its
  chords and notes spelled to match. No sound changes, and a file whose
  keys a chart can write imports as before (@barmark/musicxml 0.13.0 has
  the details).
- Uses @barmark/musicxml 0.13.0.

## [0.24.3] - 2026-12-11

### Changed

- **`barmark export` says why nothing was written when the export is too
  large.** A chart refused because its export would pass the library's
  work budget (`--midi`, `--musicxml`, and now `--lyricsheet`) printed
  "`<out>` not written: the chart has errors", though the chart had
  none; it now prints "`<out>` not written: the export is too large".
  The exit status is 1, as before.
- **`barmark import` reads more of what Dorico writes, and files with
  very large numbers.** A D.S., D.C., To Coda or Fine that Dorico puts at
  the start of the bar after a repeat is taken where Dorico plays it, and
  `barmark export --musicxml` writes a To Coda or Fine leading an
  ending's bar line so it plays as the chart does (@barmark/musicxml
  0.12.3 has the details).
- **`barmark export --lyricsheet` refuses a chart whose sheet would be
  very long** (2,000,000 characters and the chart's own length), where
  it ran for minutes or ran out of memory.
- Uses @barmark/musicxml 0.12.3 and @barmark/lyricsheet 0.2.0.

## [0.24.2] - 2026-12-10

### Changed

- **`barmark export --musicxml` and `barmark render --score` are many
  times faster on a chart of several parts.** The chart's text was read
  again for every part; it is read once. A 15-part, 500-bar big-band
  chart took 8 to 9 seconds to export and takes under one. What is
  written is byte for byte the same.
- **Every command parses a chart faster**, up to three times as fast
  for a chart of notes.
- Uses barmark 0.30.0 and @barmark/musicxml 0.12.2.

## [0.24.1] - 2026-12-10

### Fixed

- **`barmark export` (MusicXML) and `barmark render --score` refuse a
  short chart that would write an enormous score.** A large note set
  played many times, copied by `%`, held bar after bar, or shared by
  many parts could write hundreds of megabytes from a few kilobytes of
  chart, or run out of memory. The export now counts notes, not slots,
  and counts the bars a `%` copies and the bars every part plays; past
  250,000 `export` prints the reason and what to do, `render --score`
  says the score is too large to draw, and each exits 1. Ordinary
  charts are written exactly as before.
- **A chart with a very large number of text lines no longer crashes
  the export.**
- Uses @barmark/musicxml 0.12.1.

## [0.24.0] - 2026-12-09

### Added

- **`barmark import song.mid --read-key`.** A MIDI file with no key
  signature it keeps (none, or only ones the notes don't fit) gets its
  key read from the chords: when the read is clear, the chart says
  `key:` and its chords are named for that key (`Db Gb Ab`, not
  `Db F# Ab`), and `barmark key` on the chart names the same key. When
  it is not clear, nothing is written and stderr says so. `--read-key`
  with a MusicXML score is a usage error, as `--chords` is.

### Fixed

- **`barmark export --midi` refuses a chart too large to play** in place
  of writing an enormous file or running out of memory: a short chart
  whose repeats would play more than 250,000 notes and events prints
  the reason and what to do (play the busiest bars fewer times, or export
  one part), writes no file, and exits 1, as for a chart with errors.
- **In a MusicXML file Dorico wrote, a To Coda or D.S. no longer plays
  one bar late** on `barmark import` (@barmark/musicxml 0.12.0).
- Uses @barmark/midi 0.5.0, @barmark/sync 0.5.0, @barmark/musicxml
  0.12.0, @barmark/render 0.27.1 and @barmark/score 0.12.1.

## [0.23.0] - 2026-12-07

### Changed

- **`barmark render`: a system wraps as a plain row does.** On a narrow
  screen several parts drawn together count their bars a line as a plain
  row does, so a system and a row with the same bars and gutter break at
  the same bars, and a fermata, a jump or a repeat count after a system's last bar
  stays with that bar. A system whose bars differ much in width can take
  more lines than before.
- **`barmark render`: a row or a system whose bars fit on one line takes
  one line**, where it has room to spare, in place of sharing its bars
  evenly by its widest one.

### Fixed

- **`barmark render`: the fermata shows in a Windows contrast theme**
  (forced colours).
- Uses @barmark/render 0.27.0.

## [0.22.1] - 2026-12-05

### Fixed

- **`barmark render`: a repeat start (`|:`) keeps its double bar line on
  a narrow screen.** Where a section was too wide for the window and
  wrapped, a row or a system opened with an ordinary bar line while its
  `:|` kept the double one.
- Uses @barmark/render 0.26.1.

## [0.22.0] - 2026-12-05

### Changed

- **`barmark render`: every line of a wrapped row or system starts as the
  first does.** On a narrow screen a later line shows the number of its own
  first bar, and where several parts are drawn together every part's label
  again. A row too wide for the window breaks evenly (four bars on two
  lines are two and two, where they were three and one), and a fermata or
  jump at a row's end stays with the last bar. A screen reader hears
  nothing new.
- Uses @barmark/render 0.26.0.

### Fixed

- **`barmark render`: several parts drawn together wrap in Firefox before
  125 and Safari before late 2024 too**, where their bars piled under the
  labels.

## [0.21.0] - 2026-12-02

### Changed

- **`barmark render`: several parts drawn together wrap as a whole.** A
  system too wide for the window breaks into as many lines as it needs,
  every part breaking at the same bar, where it used to scroll sideways.
  It still scrolls when the part labels and one bar together are wider
  than the window.
- **`barmark export --musicxml`** writes a text line once, in the top
  part; draws a part named for a keyboard on a grand staff only when it
  names its instrument or writes two or more lines; and marks a part's
  melody line and a keyboard's two hands so they come back as written.
- **`barmark import`** of MusicXML keeps the `part:` lines, brings a
  keyboard's hands back as two lines and a melody beside chords back as
  its own line. Files from other programs import as before.
- Uses @barmark/render 0.25.0 and @barmark/musicxml 0.11.0.

## [0.20.0] - 2026-12-02

### Added

- `barmark key <file> [--json]`: the key a chart's chords are in, read by
  barmark's `keyFromChart`: the key, clear or unsure (then with the key it
  could be taken for); when the chords move, the home key and each key
  from about the played bar its window starts in, each clear or unsure,
  twelve lines at most; and every key the chart's `key:` lines declare,
  with whether the read agrees (every key read matches one, by pitch and
  mode however spelled), differs (a clear key matches none) or does not
  settle it (only unsure keys miss). A declared mode other than major or
  minor cannot be confirmed. It changes nothing and exits 0 whether or not
  they agree; a chart with no chord symbols says so, exit 0; a chart with
  errors prints them to stderr and exits 1. `--json` gives the library's
  read as it is with `declared` (`{ bar, key }[]`) and `agrees`.

### Changed

- The package's npm description names every command, `part`, `import`
  and `key` included.
- Uses @barmark/render 0.24.0 (chord notes, off unless asked for),
  @barmark/score 0.12.0 and @barmark/musicxml 0.10.2 (four round-trip
  fixes in `barmark import` and `barmark export`).

## [0.19.2] - 2026-12-02

### Changed

- The package's npm homepage is its page on barmark.dev,
  <https://www.barmark.dev/packages/cli>, which shows this README at the
  version the site installs.
- README: its CI example pins the current version; says Barmark for the
  project.
- Uses barmark 0.29.1, @barmark/render 0.23.2, @barmark/musicxml 0.10.1,
  @barmark/score 0.11.1, @barmark/midi 0.4.4, @barmark/lyricsheet 0.1.5,
  @barmark/sync 0.4.6 and @barmark/fretboard 0.1.5: their READMEs and npm
  pages only, no change to what the command does.

## [0.19.1] - 2026-12-01

### Fixed

- **`barmark render`: several parts drawn together no longer run into
  each other on a narrow screen.** A system too wide for the window used
  to squeeze its bars until the chords overlapped; the page it writes now
  keeps the bars at their width and scrolls sideways inside the chart.
- Uses barmark 0.29.0 and @barmark/render 0.23.1.

## [0.19.0] - 2026-12-01

### Changed

- **`barmark render --score` prints the grid's bar numbers.** A heading
  with no bars under it replays its section, and the engraved score used
  to print that section's first numbers again and number the bars after
  it as written; now a replayed section goes on from the count, as
  `barmark render` has done since 0.18.0. The score still writes out
  what plays, so passes written out for a repeat print their numbers
  again, and a replay cut by `->` or ended early by a Fine or To Coda
  leaves a gap.
- **`barmark export` to MusicXML** writes the same numbers in each
  measure's `text`. A chart with no replayed section exports exactly as
  before.
- Uses barmark 0.28.0, @barmark/musicxml 0.10.0 and @barmark/score
  0.11.0.

## [0.18.0] - 2026-11-30

### Changed

- **`barmark render` numbers a replayed section on from the count.**
  A heading with no bars under it replays its section, and the grid used
  to show that section's first numbers again; now the bars are counted
  once each down the page (`@barmark/render` 0.23.0's default). `--help`
  says so. `--bar-numbers played` is unchanged.
- Uses barmark 0.27.0 and @barmark/render 0.23.0.

## [0.17.0] - 2026-11-30

### Added

- **`barmark --version` names `@barmark/sync` and `@barmark/fretboard`.**
  The command runs both (`sync` behind MIDI import, `fretboard` behind
  chord diagrams and `{define}`), and the line now says which versions.

### Changed

- **An npm install runs the `@barmark/sync` and `@barmark/fretboard` the
  binaries bundle.** The package now pins both exactly, as it pins the
  libraries it imports. It reached them only through `@barmark/midi`,
  `@barmark/render` and `@barmark/lyricsheet`, whose ranges now take any
  0.x, so an install could have run a newer minor than the binaries of
  the same version.
- Uses @barmark/render 0.22.3, @barmark/musicxml 0.9.5, @barmark/score
  0.10.3, @barmark/midi 0.4.3 and @barmark/lyricsheet 0.1.4, with
  @barmark/sync 0.4.5 and @barmark/fretboard 0.1.4. Their code is
  unchanged: each widened a dependency range.

## [0.16.1] - 2026-11-30

### Changed

- **Uses** barmark 0.26.1, @barmark/render 0.22.1, @barmark/musicxml
  0.9.4, @barmark/score 0.10.1, @barmark/midi 0.4.1 and
  @barmark/lyricsheet 0.1.2. A chart built to be slow to read (repeated
  directive lines, a cut replay, an open repeat that plays nothing) now
  stops with an error in bounded time, and a chart of very many lines no
  longer fails under Node with "Maximum call stack size exceeded".

## [0.16.0] - 2026-11-28

### Added

- **`render --bar-numbers written|played|off`**: `played` numbers the
  grid's rows in play order (`@barmark/render`'s `barNumbers: "played"`:
  `1 · 5` for a row played twice, `~` after a vamp). `written` is the
  default; `--no-bar-numbers` stays and means `off`. Giving both, or
  another value, is a usage error, and the flag is one with `--score`,
  whose engraving keeps written numbers.

### Changed

- **Uses** @barmark/render 0.22.0 and @barmark/score 0.10.0. `render`
  draws the bar written in each cell after a jump inside a row (it drew an
  earlier bar's chord), and `render --score` numbers its measures as the
  grid numbers its bars, a replayed section's included.

## [0.15.2] - 2026-11-26

### Changed

- **Uses** @barmark/score 0.9.0. `render --score` engraves as before, with
  stock Verovio in-process: score's new default for web pages, the lighter
  `@barmark/engraver` build, is not loaded here. An npm install now brings
  `@barmark/engraver` as score's dependency, unused by the command; the
  binaries do not contain it.
- **The standalone binaries are built with Bun 1.4.5** (was 1.3.14). The
  commands and their output are unchanged.

## [0.15.1] - 2026-11-20

### Changed

- **Uses** @barmark/score 0.8.0. `render --score` draws as before: the
  element's new `switch="off"` is for web pages, and is not a flag here.

## [0.15.0] - 2026-11-20

### Added

- **`import --chords`** reads chords from a MIDI file that is one line of
  notes, as `import` did before (`notes: false` in `@barmark/midi`). With
  a MusicXML score it is a usage error, as `--tracks` is. `--tracks` also
  chooses the tracks a line is read from.

### Changed

- **`import` of a MIDI file that is one line of notes (a bass line, a
  melody) writes its notes**, with their octaves, holds and rests, not
  chords named from them. `--chords` is the way back, and its message
  (`notes-line`) says so.
- **Uses** @barmark/midi 0.4.0 and @barmark/render 0.21.1. With 0.21.1,
  nothing `render` draws changes: its fix is to the renderer's `melody`
  option, which is not a flag here.

## [0.14.1] - 2026-11-19

### Changed

- **Uses** @barmark/render 0.21.0, @barmark/score 0.7.0 and
  @barmark/lyricsheet 0.1.1. `render` draws as before: the renderer's new
  `melody` option is not a flag here.

## [0.14.0] - 2026-11-19

### Added

- **`export --lyricsheet`** writes the chart as a ChordPro lyric sheet
  (usually `.cho`), to stdout or `--out`; `--part <label>` writes one
  part's chords, and `--diagrams guitar` adds guitar chord diagrams. What
  the sheet can't carry goes to stderr as `song.chart.md: warning:
  message`, each message naming its own bars. `--version` lists
  `@barmark/lyricsheet`.

### Changed

- **`check`, `format`, `render` and the exports read more spellings of
  the major seventh** (`CMaj9`, `Cma13`, `CmΔ7`, `C∆7`, `Cm△9`), as
  `barmark` now reads them; they print canonically.
- **`render --score`: a lyric row's rhythm slashes sit on their line**,
  with no ledger lines through them.
- **Uses** barmark 0.25.0, @barmark/render 0.20.2, @barmark/musicxml
  0.9.3, @barmark/score 0.6.3, @barmark/midi 0.3.5 and
  @barmark/lyricsheet 0.1.0 (and through them @barmark/fretboard 0.1.2
  and @barmark/sync 0.4.3).

## [0.13.0] - 2026-11-14

### Changed

- **`check` prints a problem's suggestion** (so do `part`, `transpose` and
  `export`, which print problems the same way): `bad.chart.md:4: error: C(b2): "b2" is
  not a tone a parenthesis can add (write C(b9))`, for errors and warnings.
  `--format github` carries the same sentence in the annotation, and
  `--format json` a `suggestion` field beside `message`, absent when there
  is none. A problem with no suggestion prints as before.
- **`check`, `format`, `render` and the exports read a flat sixth, an
  `add` before any tone and `Δ9`** (`F#m(b6)`, `Cadd13`, `CΔ9`), as
  `barmark` now reads them.
- **Uses** barmark 0.24.0, @barmark/render 0.20.1, @barmark/musicxml
  0.9.2, @barmark/score 0.6.1 and @barmark/midi 0.3.4 (and through them
  @barmark/fretboard 0.1.1 and @barmark/sync 0.4.2).

## [0.12.0] - 2026-11-13

### Added

- **`render --diagrams guitar`** draws a strip of guitar chord diagrams
  above the grid, and **`--left-handed`** mirrors them (it needs
  `--diagrams`). Both are grid flags, refused with `--score`.

### Changed

- **Uses** @barmark/render 0.20.0 and @barmark/score 0.6.0, and through
  render @barmark/fretboard 0.1.0, whose shapes the diagrams draw.

## [0.11.3] - 2026-11-12

### Changed

- **Uses** @barmark/musicxml 0.9.1 and @barmark/midi 0.3.3: `export`
  to MusicXML beats only 6/8, 9/8 and 12/8 in dotted quarters, so 15/8,
  6/16 and 12/16 no longer get a tempo three times too fast; what MIDI
  export plays does not change.

## [0.11.2] - 2026-11-12

### Changed

- **Uses** @barmark/render 0.19.1: `render` prints a chart whose composer
  is "Traditional" (or "Trad.") with that credit as written, not "Music
  by Traditional"; nothing else changes.

## [0.11.1] - 2026-11-10

### Changed

- **Uses** barmark 0.23.1: `check` suggests how to fix words on a
  rehearsal mark's cell (`| @B | "Play 3 times" C |`); nothing else
  changes.

## [0.11.0] - 2026-11-10

### Added

- **`barmark render --columns shared|row`**: with `row` each row of the
  grid sizes its own bars, so a busy bar widens only its own row
  (`@barmark/render`'s `columns`). `shared` is the default; any other
  value is a usage error, and so is `--columns` with `--score`.

### Changed

- **Uses** barmark 0.23.0, @barmark/render 0.19.0, @barmark/musicxml
  0.9.0 and @barmark/midi 0.3.2 and, through it, @barmark/sync 0.4.1:
  `check` and `format` read stacked chord spellings with a warning
  (`format` writes the canonical form), an unreadable slot keeps its bar
  (`check` still fails) and `transpose` moves the readable chords beside
  it, an ending may continue onto the lines after it in `render` and
  `export`, and `render` shows the beat a tempo counts.
- **Uses @barmark/score 0.5.0 (still stock Verovio in-process).**
  `render --score` engraves with Verovio 6.4.1, unchanged; score's
  `@barmark/engraver` opt-in is for pages, not the CLI.
- **`barmark render --help`** says `--rehearsal-letters` adds no letters
  to a chart that marks its own (`@A`), as `@barmark/render` 0.19.0 does.

## [0.10.2] - 2026-11-10

### Changed

- **Uses** @barmark/sync 0.4.0 and @barmark/midi 0.3.1. The sync release
  writes a pickup in 6/8, 9/8 or 12/8 in eighths (`[k/8]`) and adds
  `rehashTiming`; nothing else changes.

## [0.10.1] - 2026-11-10

### Changed

- **Uses** @barmark/score 0.3.0 (with Verovio 6.4.1, unchanged).
  `render --score` engraves as before: the release adds only the
  element's loading progress, `verovio-integrity` and `preload`.

## [0.10.0] - 2026-11-09

### Changed

- **Uses** barmark 0.22.0, @barmark/render 0.18.0, @barmark/musicxml
  0.8.0, @barmark/score 0.2.0 (with Verovio 6.4.1) and @barmark/midi 0.3.0
  and, through it, @barmark/sync 0.3.0: a pickup is bar 0 everywhere
  (`render`, `export`, `import`), and the libraries' fixes for very large
  or crowded charts.
- **Bar numbers in `export --midi` and `import` messages follow the
  chart**: a chart's pickup is bar 0 and the first full bar is bar 1, as
  in the barmark grammar (2.4). A loss in the first full bar after a pickup
  was reported as `bar 2`.

### Technical

- **The README gives Verovio's copyright and source**, and how to build with
  another Verovio (LGPL-3.0).

## [0.9.0] - 2026-11-09

### Added

- **`barmark render --score <chart>`** writes a standalone HTML page of
  the full engraved score instead of the bar grid: the drawing
  `<barmark-score>` shows (`@barmark/score`'s `engraveChart`, by Verovio
  in-process, now built in), themed by `--theme`. Open it in a browser and
  print to PDF from there. `--width <px>` (320 to 40000, default 900) sets
  the width it is engraved at; `--part <label>` engraves one part alone.
  The grid's own flags (`--numerals`, `--no-bar-numbers`,
  `--rehearsal-letters`, `--no-wrap`, `--diagnostics`, `--font-url`) are
  usage errors with `--score` (exit 2), as is `--width` without it. A
  chart that won't engrave writes nothing: `file: reason` on stderr, exit
  1. In the standalone binaries Verovio is an embedded file loaded on the
  first score, so the other commands start as fast as before.
- **`--version`** lists `@barmark/score` and Verovio.
- The binaries' release carries Verovio's licence (`Verovio-LGPL-3.0.txt`,
  `Verovio-GPL-3.0.txt`) beside `Edwin-OFL.txt`.

### Changed

- **Uses** @barmark/musicxml 0.7.2 and @barmark/score 0.1.1 (with Verovio
  6.4.1). `barmark export --musicxml` writes a pickup as an implicit
  measure 0, a chord's degrees hidden when its kind text spells them, no
  slash style on a keyboard's staves, the description in the top part
  only, `×N` over the bar it ends, and an acoustic guitar as one.

## [0.8.0] - 2026-11-08

### Added

- **`barmark export --midi <chart> --out <file.mid>`** writes a Standard
  MIDI File of the chart's play order with `@barmark/midi`. `--out` is
  required (a usage error without it, as is giving `--midi` and
  `--musicxml` together); `--part <label>` exports one part. What MIDI
  can't hold goes to stderr as `file: bar N: warning: message`; a chart
  with errors writes nothing.
- **`barmark import <file.mid|.midi>`** reads a MIDI file as a chart.
  Its diagnostics go to stderr as `file: bar N (track T): severity:
  message`, control characters shown as U+FFFD; it exits 1 when no chart
  came out. `--tracks 2,Piano` names the tracks that carry the harmony,
  by number (from 1) or name; `--tracks` with a MusicXML score, or
  `--part` with a MIDI file, is a usage error.
- **`--version`** lists `@barmark/midi`.

### Changed

- **Uses** barmark 0.21.0, @barmark/render 0.17.1, @barmark/musicxml
  0.7.1, @barmark/midi 0.2.0 and, through it, @barmark/sync 0.2.1.
- `barmark export` with no format now says `give a format: --musicxml or
  --midi`.
- **The npm homepage is https://www.barmark.dev**, not the package's
  folder on GitHub.

## [0.7.0] - 2026-11-08

### Changed

- **Uses** barmark 0.20.0, @barmark/render 0.17.0 and @barmark/musicxml
  0.7.0. `barmark check` reports a `Coda` that an `al Coda` goes on
  with no bar after it (a bar written later, or a later heading that
  replays one) as an error, and `->` cuts the replay's last bar as
  written, so a replay that a `Fine` or `To Coda` stops first plays up
  to the stop.

## [0.6.6] - 2026-11-07

### Changed

- **Uses** @barmark/musicxml 0.6.4. `barmark export` writes a repeat
  inside a repeat, and a jump through a repeating replay or right after
  a `:|`, in play order, so `barmark import` and notation programs play
  them as barmark does; text on bars no pass plays is kept.

## [0.6.5] - 2026-11-07

### Changed

- **Uses** barmark 0.19.1, @barmark/render 0.16.2 and @barmark/musicxml
  0.6.3. `barmark import` now reads Dorico's files as it reads
  MuseScore's: section names in plain text become headings, Dorico's
  placeholder credits are left out, a guitar's slashes in a voice of
  their own stay on its line, and a half-diminished chord is `m7(b5)`.

## [0.6.4] - 2026-11-07

### Changed

- **Uses** barmark 0.19.0, @barmark/render 0.16.2 and @barmark/musicxml
  0.6.2. No change to any command: barmark 0.19.0 adds key and spelling
  exports for `@barmark/sync`.

## [0.6.3] - 2026-11-07

### Changed

- **Uses** barmark 0.18.0, @barmark/render 0.16.1 and @barmark/musicxml
  0.6.1: `check` warns on a `title:` line, suggesting `# Title`;
  `export --musicxml` and `import` keep text lines where they were; and
  `import` and `check` read many words in one bar in linear time.

## [0.6.2] - 2026-11-07

### Changed

- **Uses** barmark 0.17.1 and @barmark/render 0.16.0: `render` lays out
  long charts in linear time, and a parse owns all its objects.

## [0.6.1] - 2026-11-07

### Changed

- **Uses** barmark 0.17.0, @barmark/render 0.15.0 and @barmark/musicxml
  0.6.0: voice parts and lyrics. `check` and `format` read syllables on
  notes and lyric rows, `render` draws them, `export --musicxml` writes
  `<lyric>` verses and `import` brings melodies and verses back.

## [0.6.0] - 2026-11-06

### Added

- **`barmark import <file>`** reads a MusicXML score (`.musicxml`, `.xml`
  or compressed `.mxl`; UTF-8 or UTF-16), as a chart: to stdout, or to
  `--out`; `--part <name>` (a part's name, abbreviation or id, ignoring
  case and punctuation) imports one part alone, its notes as note sets.
  What the chart can't carry over goes to stderr as `file: measure N
  (Part): severity: message`, as `check` prints its findings, the measure
  left out when the diagnostic lists its measures (the message is never
  searched). Exits 0 when a chart came out, even with warnings, and
  1 when none did or the `.mxl` is bad. The standalone binary includes it.
- **Uses** @barmark/musicxml 0.5.0 (with barmark 0.16.0 and
  @barmark/render 0.14.0).

## [0.5.1] - 2026-11-05

### Fixed

- **Uses** @barmark/musicxml 0.4.1 (with barmark 0.16.0 and
  @barmark/render 0.14.0): `export --musicxml` writes a score's headings,
  rehearsal marks, tempo, feel and jumps once, over the top part, keeps a
  heading or text line starting with the word "A" in Dorico, plays `x ...`
  once, and fixes a few running values (see its CHANGELOG).

## [0.5.0] - 2026-11-04

### Changed

- **Uses** barmark 0.16.0, @barmark/render 0.14.0 and @barmark/musicxml
  0.4.0: every command reads part lines (`Pno.RH |`, `Pno.LH |`), sustain
  pedal marks (`+G`, `*G`), dotted figures (`C._D`) and `instrument:` and
  `clef:` on the `part:` line. `format` sorts a part's lines into score
  order; `part Pno` keeps both hands; `render` draws a row per line with
  Ped. marks; `export --musicxml` writes a keyboard's hands on its two
  staves, transposing instruments at their written pitch, pedal marks and
  dotted values.

## [0.4.0] - 2026-11-04

### Changed

- **Uses** @barmark/musicxml 0.3.0: `export --musicxml` writes rhythm
  slashes in bars off the beat, note values that show the meter, beams,
  clefs chosen by bars with clef changes, instruments from the part's
  name (a bass written an octave up, a guitar in treble 8vb, a keyboard
  on two staves) and a playback sound for each. What it sounds is
  unchanged.

## [0.3.0] - 2026-11-04

### Changed

- **Uses** barmark 0.15.0, @barmark/render 0.13.0 and @barmark/musicxml
  0.2.0. Credit lines (grammar 7.5: `composer:`, `lyricist:`,
  `arranger:`, `copyright:`): `check` reports their errors and warnings,
  `format` and `part` keep them in canonical form, `render` sets them
  under the title and the copyright at the foot, and `export --musicxml`
  writes them as `<creator>` and `<rights>`. `export --musicxml` also
  sounds a held note set's notes, tied across bar lines, instead of
  chordless slashes.

## [0.2.2] - 2026-11-04

### Changed

- **Uses** barmark 0.14.1, @barmark/render 0.12.0 and @barmark/musicxml
  0.1.2: `export --musicxml` stops slash style in a bar with a rest, so a
  part's tacet bars show their rests in Dorico.

## [0.2.1] - 2026-11-04

### Changed

- **Uses** barmark 0.14.1, @barmark/render 0.12.0 and @barmark/musicxml
  0.1.1: `export --musicxml` writes slashes one per beat, and prints a
  repeat count above 2 as "×N", so both read correctly in Dorico.

## [0.2.0] - 2026-11-04

### Added

- **`barmark export --musicxml <file>`:** the chart as MusicXML 4.0,
  through `@barmark/musicxml`, with `--out` and `--part <label>`. A chart
  with errors is not exported; a chart with no title takes its file name,
  less the extension.
- **`--version`** names `@barmark/musicxml` too.

### Changed

- **Uses** barmark 0.14.1, @barmark/render 0.12.0 and @barmark/musicxml
  0.1.0.

## [0.1.8] - 2026-11-03

Uses `barmark` 0.14.1 and `@barmark/render` 0.12.0, pinned exactly: fixes
for charts of several parts, and `render`'s pages name a part with
`show-part`.

## [0.1.7] - 2026-11-03

Uses `barmark` 0.14.0 and `@barmark/render` 0.11.0, pinned exactly:
charts may carry several parts, written as systems (barmark's grammar
7.4), and `render` draws them.

### Added

- **`barmark part <label> <file>`** prints one part of a chart of several
  (barmark's grammar 7.4) as a chart of its own: its own bars, the tutti
  bars, and N.C. where it rests. The part's problems go to stderr, as
  `transpose`'s do; an error, or an undeclared label, exits 1, and
  `--out` is not written from a chart with errors.
- **`render --part <label>`** draws only that part.

## [0.1.6] - 2026-11-03

Uses `barmark` 0.13.0 and `@barmark/render` 0.10.0, pinned exactly:
charts may now name their part (`part: Gtr = Electric Guitar 1`);
`check` and `format` read it and `render` shows it in the header.

## [0.1.5] - 2026-11-03

Uses `barmark` 0.12.0 and `@barmark/render` 0.9.1, pinned exactly:
`render` numbers bars as written, each once, so repeats, endings, jumps
and replays no longer move the numbers.

## [0.1.4] - 2026-11-03

Uses `barmark` 0.12.0 and `@barmark/render` 0.9.0, pinned exactly: charts
may now write rehearsal marks (`@B`), words on a bar (`"solo"`),
omissions (`C7(no3)`), voicings (`Cmaj7{E3 G3 B3}`), accents and hits
(`>D`, `^D`) and pushes (`<D`, `<<D`); `check`, `format` and `transpose`
read them and `render` draws them.

## [0.1.3] - 2026-11-03

Uses `barmark` 0.11.0 and `@barmark/render` 0.8.0, pinned exactly: charts
may now write endings (`|1`, `|2`) and directions (`Segno`, `D.S. al
Coda`, …); `check` and `format` read them and `render` draws them.

## [0.1.2] - 2026-11-03

Uses `barmark` 0.10.0 and `@barmark/render` 0.7.3, pinned exactly. No
change to the command.

## [0.1.1] - 2026-11-02

Uses `barmark` 0.9.0 and `@barmark/render` 0.7.2, pinned exactly: charts
may now write a swing amount (`feel: swing 58%`), and `render` shows it.

### Fixed

- **`format --write` replaces each file whole.** The new text goes to a
  temporary file beside the chart, with its permissions, which then
  takes its name; a failure part-way (a full disk, a folder it can't
  write) leaves the chart as it was and reports "cannot write <file>".
- **`transpose --out` writes nothing when the chart has errors**, and
  says "<file> not written: the chart has errors".
- **An unknown flag reads `unknown flag "--strct"`**, with how to pass a
  file name that starts with `-`, instead of Node's message, which ended
  on an unbalanced quote.

## [0.1.0] - 2026-11-02

The first release of the `barmark` command. Uses `barmark` 0.8.0 and
`@barmark/render` 0.7.1, pinned exactly.

### Added

- **The `barmark` command:** `check`, `format`, `render` and `transpose`
  for `.chart.md` files, on npm and as standalone binaries.

[Unreleased]: https://github.com/kevinpeckham/barmark/compare/cli-v0.24.8...HEAD
[0.24.8]: https://github.com/kevinpeckham/barmark/compare/cli-v0.24.7...cli-v0.24.8
[0.24.7]: https://github.com/kevinpeckham/barmark/compare/cli-v0.24.6...cli-v0.24.7
[0.24.6]: https://github.com/kevinpeckham/barmark/compare/cli-v0.24.5...cli-v0.24.6
[0.24.5]: https://github.com/kevinpeckham/barmark/compare/cli-v0.24.4...cli-v0.24.5
[0.24.4]: https://github.com/kevinpeckham/barmark/compare/cli-v0.24.3...cli-v0.24.4
[0.24.3]: https://github.com/kevinpeckham/barmark/compare/cli-v0.24.2...cli-v0.24.3
[0.24.2]: https://github.com/kevinpeckham/barmark/compare/cli-v0.24.1...cli-v0.24.2
[0.24.1]: https://github.com/kevinpeckham/barmark/compare/cli-v0.24.0...cli-v0.24.1
[0.24.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.23.0...cli-v0.24.0
[0.23.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.22.1...cli-v0.23.0
[0.22.1]: https://github.com/kevinpeckham/barmark/compare/cli-v0.22.0...cli-v0.22.1
[0.22.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.21.0...cli-v0.22.0
[0.21.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.20.0...cli-v0.21.0
[0.20.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.19.2...cli-v0.20.0
[0.19.2]: https://github.com/kevinpeckham/barmark/compare/cli-v0.19.1...cli-v0.19.2
[0.19.1]: https://github.com/kevinpeckham/barmark/compare/cli-v0.19.0...cli-v0.19.1
[0.19.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.18.0...cli-v0.19.0
[0.18.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.17.0...cli-v0.18.0
[0.17.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.16.1...cli-v0.17.0
[0.16.1]: https://github.com/kevinpeckham/barmark/compare/cli-v0.16.0...cli-v0.16.1
[0.16.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.15.2...cli-v0.16.0
[0.15.2]: https://github.com/kevinpeckham/barmark/compare/cli-v0.15.1...cli-v0.15.2
[0.15.1]: https://github.com/kevinpeckham/barmark/compare/cli-v0.15.0...cli-v0.15.1
[0.15.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.14.1...cli-v0.15.0
[0.14.1]: https://github.com/kevinpeckham/barmark/compare/cli-v0.14.0...cli-v0.14.1
[0.14.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.13.0...cli-v0.14.0
[0.13.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.12.0...cli-v0.13.0
[0.12.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.11.3...cli-v0.12.0
[0.11.3]: https://github.com/kevinpeckham/barmark/compare/cli-v0.11.2...cli-v0.11.3
[0.11.2]: https://github.com/kevinpeckham/barmark/compare/cli-v0.11.1...cli-v0.11.2
[0.11.1]: https://github.com/kevinpeckham/barmark/compare/cli-v0.11.0...cli-v0.11.1
[0.11.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.10.2...cli-v0.11.0
[0.10.2]: https://github.com/kevinpeckham/barmark/compare/cli-v0.10.1...cli-v0.10.2
[0.10.1]: https://github.com/kevinpeckham/barmark/compare/cli-v0.10.0...cli-v0.10.1
[0.10.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.9.0...cli-v0.10.0
[0.9.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.8.0...cli-v0.9.0
[0.8.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.7.0...cli-v0.8.0
[0.7.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.6.6...cli-v0.7.0
[0.6.6]: https://github.com/kevinpeckham/barmark/compare/cli-v0.6.5...cli-v0.6.6
[0.6.5]: https://github.com/kevinpeckham/barmark/compare/cli-v0.6.4...cli-v0.6.5
[0.6.4]: https://github.com/kevinpeckham/barmark/compare/cli-v0.6.3...cli-v0.6.4
[0.6.3]: https://github.com/kevinpeckham/barmark/compare/cli-v0.6.2...cli-v0.6.3
[0.6.2]: https://github.com/kevinpeckham/barmark/compare/cli-v0.6.1...cli-v0.6.2
[0.6.1]: https://github.com/kevinpeckham/barmark/compare/cli-v0.6.0...cli-v0.6.1
[0.6.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.5.1...cli-v0.6.0
[0.5.1]: https://github.com/kevinpeckham/barmark/compare/cli-v0.5.0...cli-v0.5.1
[0.5.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.4.0...cli-v0.5.0
[0.4.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.3.0...cli-v0.4.0
[0.3.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.2.2...cli-v0.3.0
[0.2.2]: https://github.com/kevinpeckham/barmark/compare/cli-v0.2.1...cli-v0.2.2
[0.2.1]: https://github.com/kevinpeckham/barmark/compare/cli-v0.2.0...cli-v0.2.1
[0.2.0]: https://github.com/kevinpeckham/barmark/compare/cli-v0.1.8...cli-v0.2.0
[0.1.8]: https://github.com/kevinpeckham/barmark/compare/cli-v0.1.7...cli-v0.1.8
[0.1.7]: https://github.com/kevinpeckham/barmark/compare/cli-v0.1.6...cli-v0.1.7
[0.1.6]: https://github.com/kevinpeckham/barmark/compare/cli-v0.1.5...cli-v0.1.6
[0.1.5]: https://github.com/kevinpeckham/barmark/compare/cli-v0.1.4...cli-v0.1.5
[0.1.4]: https://github.com/kevinpeckham/barmark/compare/cli-v0.1.3...cli-v0.1.4
[0.1.3]: https://github.com/kevinpeckham/barmark/compare/cli-v0.1.2...cli-v0.1.3
[0.1.2]: https://github.com/kevinpeckham/barmark/compare/cli-v0.1.1...cli-v0.1.2
[0.1.1]: https://github.com/kevinpeckham/barmark/compare/cli-v0.1.0...cli-v0.1.1
[0.1.0]: https://github.com/kevinpeckham/barmark/releases/tag/cli-v0.1.0
