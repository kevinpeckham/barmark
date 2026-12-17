# Changelog

All notable changes to `@barmark/lyricsheet` are recorded here. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the
package uses [semantic versioning](https://semver.org/).

## [Unreleased]

## [0.2.0] - 2026-12-11

### Changed

- **A chart whose sheet would be very long is refused.** A sheet writes
  each section in full every time it is played and each stacked verse
  over its whole section, so a short chart could ask for gigabytes: one
  sung bar of 2,000 chords replayed 9,999 times (a 60 KB chart), or
  32,000 verses stacked on a 10,000-bar section, ran for minutes or ran
  out of memory. The export now counts, before writing any of the body,
  an upper bound on the characters the sheet would write (each line and
  section start, chord, cell, word, mark, syllable, key, time and tempo
  line and text line at its written length or a fixed bound above it, as
  often as each is written; a test holds the count at or above the
  sheet's length over the fixtures, the examples and 2,000 seeded
  charts), and when it passes 2,000,000 characters plus the chart's own
  length (so padding a chart buys one character of sheet for each
  character added) returns `{ ok: false, tooLarge: true, diagnostics }`,
  the first diagnostic saying "the sheet could be longer than N
  characters (2,000,000 and the chart's own length)". `tooLarge` is a
  new optional field of the refusal. Measured on the development VM
  (Bun 1.4.5): the costliest chart found just under the limit (810
  verses stacked over 810 one-bar lines that only hold, 17 KB) took 1.1 s
  in `exportLyricsheet`, and 1.6 s and 3.3 s padded to 1 MB and 5 MB,
  the time growing with the limit; every chart found took at most 170 MB
  peak for the whole process; the two charts above are refused in 0.15 s
  and 0.64 s (parsing included). No chart in the repository comes near
  the limit: the largest of `examples/` counts 4,919 with diagrams, the
  longest chart in the repository 11,722. A chart of 140,000 distinct
  chord names exported with diagrams (a 2.7 MB chart whose sheet, with a
  define line for each name, is about 9 MB), which took 16 s before, is
  now refused.

### Fixed

- **`diagrams: "guitar"` no longer keeps a record for every chord the
  sheet writes.** A short chart whose sung bar of many chords was replayed
  by many headings (6,000,000 chords written from a 22 KB chart) took
  900 MB, five times the same export without diagrams, because each chord
  written was kept until the `{define}` lines were made. Each name is now
  kept once as the chords arrive, with its voicings and, only where a
  loss can name them (a voiced use, a gap chord's uses), the bars it was
  played in: the same chart takes 170 MB, as without diagrams, and 1,000
  distinct chords copied by 1,950 `%` bars no longer keep a record per
  chord and bar. The `{define}` lines and losses are unchanged.
- **Planning verses stacked on a long section no longer costs the verses
  times the bars.** Each stacked verse was given its own copy of the
  section's bars before anything was written, words or not: 32,000 verses
  on the first bar of a 1,000-bar section took 0.46 s and 370 MB to plan.
  The verses now share the section's bars, and each verse's words are put
  in as it is written: 0.05 s and 170 MB. The sheet is unchanged: a
  stacked verse is still written over its whole section, each with its
  chords.

## [0.1.5] - 2026-12-02

### Changed

- The package's npm homepage is its page on barmark.dev,
  <https://www.barmark.dev/packages/lyricsheet>, which shows this README at the
  version the site installs.
- README: says Barmark for the project and links it to
  <https://www.barmark.dev>; opens with Install and a first example.

## [0.1.4] - 2026-11-30

### Changed

- **Works with any `@barmark/fretboard` 0.x from 0.1.0.** The dependency
  was a caret range, which in 0.x stops at the next minor, so every
  `fretboard` minor needed a release of this package before the two
  could be installed together as one copy. It is now `>=0.1.0 <1.0.0`.
  Nothing else changes.

## [0.1.3] - 2026-11-30

### Changed

- **Works with any `barmark` 0.x from 0.26.0.** The dependency was a
  caret range, which in 0.x stops at the next minor, so every `barmark`
  minor needed a release of this package before the two could be
  installed together as one copy. It is now `>=0.26.0 <1.0.0`. Nothing
  else changes.

## [0.1.2] - 2026-11-29

### Changed

- **Requires `barmark` 0.26.0**, for the parse's `firstWritten` (each bar
  line's first written bar number), which the grids now read; a caret
  range would not reach that minor release.

### Fixed

- **A grid row whose first bar no pass plays keeps its own chords.** The
  export took a line's first written number from the lowest bar played on
  it, so when a jump entered a line after its first bar, each later cell
  was paired with the bar before it. `| Dm | Coda | % | G7 | C |`, as the
  coda after a `D.C. al Coda`, was written `| Dm | % | C |`: G7 was lost
  and the `%` read as Dm twice, with no loss reported. Each line's first
  number now comes from the parse.

## [0.1.1] - 2026-11-19

### Changed

- The package's npm keywords include `chordpro`, so a search for the format
  finds it.

## [0.1.0] - 2026-11-19

### Added

- The package: a barmark chart exported as a lyric sheet in ChordPro's
  text format, and what the export could not carry. It needs `barmark`
  and `@barmark/fretboard`; ChordPro is a separate project that this
  package only writes for. From the command line it is `barmark export
  --lyricsheet` (`@barmark/cli`).
- **`exportLyricsheet(chart, options?)`** answers `{ ok: true, text,
  diagnostics, losses }` or `{ ok: false, diagnostics }` and never
  throws, under Node or Bun. Options: `part` (the part's label), `title`
  (for a chart with none) and `diagrams: "guitar"`. A chart with an
  error, an unknown part or no bars is refused; with `part`, an error
  anywhere in the chart refuses, since the words come from the whole
  chart. Types: `LyricsheetOptions`, `LyricsheetResult`,
  `LyricsheetLoss`, `LyricsheetLossCode`; `VERSION`.
- **The header**: title, credits, key, time and tempo as directives. A
  sheet always has a title line (the chart's, else `title`, else
  `{title: }`).
- **Sung sections** as lyric environments, in play order: each chord
  before the syllable it lands on, a chord on no syllable standing
  alone, `{chorus}` for a replayed chorus singing the same words, a
  repeat singing the same words kept in one environment. `N.C.`, stops,
  `?`, note sets, words, rehearsal marks and fermatas are annotations;
  key, time and tempo changes are written where they happen, each with
  a comment a reader sees; text lines, rit., accel. and feel are
  comments. One part's harmony (the one named, else the first that
  writes chord symbols) and the singer's words.
- **Sections with no words** as grids (`{start_of_grid: label="Intro"
  shape="1+4x4+1"}`), so a chart with no lyrics loses almost nothing: a
  cell per beat of the bar's own meter (6/8 two, 12/8 four), `.` for a
  beat held, `/` for a name played again, `C~G` for chords sharing a
  beat, `%` where the chart wrote it, words as right-margin text and
  rehearsal marks as left-margin text. An occurrence that plays its
  written lines straight through keeps `|:`, `:|`, voltas and `x N`;
  any other (cut by a jump, an ending for several passes) is written as
  played.
- **`diagrams: "guitar"`**: a `{define: Am base-fret 1 frets x 0 2 2 1
  0}` line for every chord name the sheet writes, once each in the
  order first written, between the header and the first section, from
  `@barmark/fretboard`'s shapes. A shape that reaches the fifth fret
  starts at its lowest fretted one, since a diagram is four frets tall.
  A written voicing is the name's shape when every use of the name
  writes that one voicing and a hand can play it. A chord name
  ChordPro's parser rejects is accepted once it is defined.
- **Losses**, each reported once with its bars: `key-mode`,
  `other-parts`, `other-lines`, `stacked-verses`, `chord-moved`,
  `text-changed`, `chord-names`, `note-sets`, `voicing`, `marks`,
  `bar-meter`, `fermata`, `mark-moved`, `no-shape` and `shell-shape`.
  The README's table says what each means.
- **Chart text never reaches a reader as markup.** Brackets, braces and
  angle brackets that would make a tag (even across two syllables) are
  written as parentheses, a lyric line's leading `#` after a space, a
  control character or a Unicode noncharacter as a space, a
  line-ending backslash as `/`; and since ChordPro unescapes `{`
  and `\u{7b}` on every line before it reads it, a backslash before a
  `u` is written with a word joiner (U+2060, drawn as nothing) after
  it. Each is a `text-changed` loss.
- **Bounded time**: linear in the chart, however large a repeat count
  (`x 999999999` after a jump builds no more bars than the chart
  plays).
- Checked by a golden sheet for every fixture chart (with diagrams for
  four); a played yardstick that reads each sheet back into chords and
  words in play order; ChordPro's own `chordpro --strict` on every
  golden, on the maintainer's machine only; scale tests that a
  quadratic fails, the large shapes also under Node; and every chart of
  the corpus, with and without diagrams.

[Unreleased]: https://github.com/kevinpeckham/barmark/compare/lyricsheet-v0.2.0...HEAD
[0.2.0]: https://github.com/kevinpeckham/barmark/compare/lyricsheet-v0.1.5...lyricsheet-v0.2.0
[0.1.5]: https://github.com/kevinpeckham/barmark/compare/lyricsheet-v0.1.4...lyricsheet-v0.1.5
[0.1.4]: https://github.com/kevinpeckham/barmark/compare/lyricsheet-v0.1.3...lyricsheet-v0.1.4
[0.1.3]: https://github.com/kevinpeckham/barmark/compare/lyricsheet-v0.1.2...lyricsheet-v0.1.3
[0.1.2]: https://github.com/kevinpeckham/barmark/compare/lyricsheet-v0.1.1...lyricsheet-v0.1.2
[0.1.1]: https://github.com/kevinpeckham/barmark/compare/lyricsheet-v0.1.0...lyricsheet-v0.1.1
[0.1.0]: https://github.com/kevinpeckham/barmark/releases/tag/lyricsheet-v0.1.0
