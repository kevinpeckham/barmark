# Changelog

All notable changes to `@barmark/render` are recorded here. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the
package uses [semantic versioning](https://semver.org/).

## [Unreleased]

## [0.29.0] - 2026-12-18

### Changed

- **A system too narrow for its label column puts the labels above its
  bars instead of scrolling sideways.** Where a system's label column and
  its widest bar together are wider than the chart's box (Shenandoah on a
  320 to 360 px phone), the label column goes: on every line of the
  system, that line's bar number, then each part's label, sit on a short
  line of their own above that part's bars (the number in a slot as wide as
  the number gutter, so the labels line up; a label longer than the box is
  cut at its edge), and the bars take the box's
  whole width, less room for verse numbers (to "99.", as far as the bars
  leave it free) where a part sings several verses. Parts stay one under another and lines of the system
  keep their wider gap. The labels and numbers are drawn, as a later line's
  were, so nothing new is spoken and the markup is unchanged; a page's
  `::part(bar-number)` rules do not bring the label column back. On a
  right-to-left page the number and label start at the line's right, as a
  wrapped line's gutter label and number now do too. Printed
  charts do the same. The fit is estimated and has to hold in the browser
  that draws bars widest, so a system may take the new layout a little
  before it strictly has to; otherwise it draws as before. A single bar
  wider than the box on its own still scrolls, as do the two layouts the
  README names.
- **With `chord-notes`, a chart's bars are one tab stop, moved through with
  the arrow keys.** In `<barmark-chart chord-notes>` (and `<barmark-score>`'s
  grid) every bar holding a chord symbol was a tab stop of its own, so a
  60-bar chart took 60 presses of Tab to get past. Now the chart is one
  stop (a roving `tabindex`, set by the element's script): Tab lands on its
  first such bar, or the one that last had focus, and the next Tab leaves
  the chart. Inside it, Right and Left go to the next and previous bar with
  a chord symbol, across rows and sections; Down and Up to the nearest one
  on the line below or above, as drawn (a wrapped row's next line, a
  system's next part); Home and End to the first and last. At an end
  nothing moves and the key is left to the page; with Ctrl, Alt, Meta or
  Shift held the keys are not the chart's. A click or tap on a bar makes it
  the stop. This holds through every redraw and for a chart drawn on the
  server that the element takes over, and stops when `chord-notes` is
  removed. The static HTML from `renderChart`, with no script, is
  unchanged: there each such bar is still a tab stop, so all stay
  reachable. The notes box, the label on hover, Escape and print are
  unchanged, and so is everything about a chart without `chord-notes`.
  With a screen reader in browse mode (NVDA, JAWS), which keeps the arrow
  keys for reading, Tab now reaches one bar and the others' notes need the
  reader's focus mode; this was not tried with a real screen reader.
- **Each bar that takes focus with chord notes is named.** It was a group
  with no name; it is now named by its own spoken sentence
  (`aria-labelledby`, pointing at the bar's `.bm-sr` text, which takes an
  id beside the description's), and still described by its notes, so
  focus on it reads as "bar 9: A seven sus four", a group, with the notes
  as its description. Checked in Chromium's accessibility tree; no real
  screen reader was used.

## [0.28.1] - 2026-12-16

### Fixed

- **A chart of parts whose long bar is played many times draws quickly.**
  Each played bar compared its parts' slots by writing them out as text,
  once a play, so 1,500 slots in each of two parts' lines repeated 3,333
  times (21 KB) took 4 to 10 s in `renderChartUnwrapped`, 4,000 slots
  repeated 2,500 times (56 KB) 15 to 25 s, and 15,000 (210 KB) more than
  two minutes in `@barmark/score`'s `renderScoreHtml`. Now 0.1 to 0.2 s,
  0.3 s and 0.7 s. A tutti `%` in a chart of 100 parts (250 KB) drew in
  24 s and 1 GB, now 6 to 8 s and about 500 MB, most of it the parse. Every drawing is
  unchanged.

## [0.28.0] - 2026-12-15

### Changed

- **A chart too large to draw is refused.** The renderer lays out and
  draws every replay, repeat and `%` in full, so a short chart could ask
  for hundreds of millions of characters: 5,000 chords replayed 2,000
  times (20 KB) wrote 471 million in 22 s, and 10,000 text lines replayed
  9,999 times (70 KB) had not finished after two minutes. Two budgets
  now bound it.
  `layoutChart` weighs each section as it lays it out (its items, cells,
  slots and verse lines, and the characters of text they hold) and stops
  past 4,000,000 (`MAX_LAID`), returning a model with `tooLarge: true` and
  no blocks or diagrams; the renderer counts its markup as it draws each
  section, line, bar, slot and chord's notes, checks a row's filler beside
  a wider row before making it, and stops past 60,000,000 characters: a
  note set of 1,000 notes then 5,000 `%` (23 KB) wrote 280 million
  characters in 3.5 s and 1.1 GB, and is now refused in 0.8 s and 160 MB. A replay now shares its
  section's syllables, placed once, as it shares its slots: 16,000
  syllables replayed 9,999 times (96 KB) took 4.0 s and 2.4 GB in
  `layoutChart`, now 0.2 s and 110 MB. Past either budget,
  `renderChart`, `renderChartUnwrapped`, `<barmark-chart>` and
  `<barmark-score>`'s grid draw the chart's title (shortened past 64
  characters) and one line in the error style: "This chart is too large
  to draw: with every replay, repeat and % written out, it is too long to
  show." Both refusals take under a second on the charts above. A chart
  just under the limit still costs what it costs on main: the most found
  under 100 KB, with every option on, is 1,000 lines of `中` replayed
  1,600 times (12 KB), 0.7 s and 630 MB (text outside Latin-1 makes the
  whole string two bytes a character, 120 MB for 60 million).
  Ordinary charts draw as before, byte for byte: the parser's own bar
  limit stops a written chart long before the model's budget (15 parts
  at that limit weigh 1.0 million, a part with words and two verses
  72,000), and 10,000 bars of four chords with words and two verses draw
  26 million characters with every option on. A chart of 15 parts draws
  up to about 7,500 bars of four chords (2,200 with every option on).
- **The message shown in place of a chart is now visible.** It was only
  the line's tooltip and its spoken text, in an empty box; it is now the
  line's text, spoken once. This also shows `<barmark-chart>`'s "Could
  not load …" message, which had the same empty box.
- **`layoutChart` no longer throws on a chart of 800,000 lines** (a stack
  overflow: each section's widest row was found with a spread into
  `Math.max`); nor does `renderChart` with `columns: "row"`, nor
  `<barmark-chart>` reading such a chart from its script.
- **An unreadable slot's text is drawn shortened past 64 characters**: its
  first 64 and "…", in the bar and in each `%` or replay that copies it,
  and in what a screen reader says; its message (the tooltip, and the
  error said after the bar) past 256. Each copy drew the whole text again,
  so a chart of 130 KB (a token of 100,000 characters, then 5,000 `| % |`
  bars) asked for a billion characters of HTML, 1.1 s and 2.5 GB; it now
  writes 2.7 MB in 0.2 s. A real chord or note set is far shorter and
  draws as before; `layoutChart` keeps the text and the message whole.
- **A line with an error is drawn shortened past 1,024 characters**, its
  messages together too, in the box, its tooltip and what is said: each
  replay drew it whole, and a 150 KB chart (a line of 125,000 characters
  with an empty bar, replayed 5,000 times) ran out of 4 GB; it now writes
  19 MB in 0.3 s. The longest bar line in barmark's own charts is 287
  characters.
### Fixed

- **A row finds its own bars and its section by search.** Each row read
  every section of the chart, and each replay of a section read every
  pass of its lines. A chart of 10,000 sections over 80,000 rows took
  4.7 s in `layoutChart` with `barNumbers: "played"`, now 2.1 s, most of
  it reading the chart; a section with words replayed 4,000 times took
  1.4 s, now 0.1 s.
- **Guitar diagrams read a replayed or repeated bar's chords once**. A
  bar of 100,000 chords replayed 2,000 times
  took 118 s and 625 MB in `layoutChart` with `chordDiagrams: "guitar"`; it
  now takes 1.1 s, most of it reading the chart. A written `%` is still
  read each time (the parser gives each its own copy of the bar): 20,000
  chords then 5,000 `| % |` take over 30 s, as on main.

## [0.27.1] - 2026-12-09

### Changed

- README: the Options and attributes table's last column is headed "What it
  does", where it was empty (barmark.dev's package page drew an empty
  table header, an accessibility finding, A18).

### Fixed

- **A chart that scrolls sideways can be reached and scrolled from the
  keyboard** (accessibility audit A3, WCAG 2.1.1). Where `<barmark-chart>`
  still scrolls inside its box (a system wider than the box, or a browser
  without the wrap's CSS features), the chart becomes a tab stop named
  after its title, "Amazing Grace, chord chart" ("Chord chart" without
  one), described as "scrolls sideways", for as long as it scrolls. A
  chart that stops scrolling while it has the focus keeps it, out of the
  tab order, until it loses it. A chart that fits is not a tab stop and is
  not named, and the markup `renderChart` writes is unchanged. A bar with
  the focus keeps it through a new drawing whether or not the chart
  scrolls before or after. `<barmark-score>`'s grid view is its own
  element and does not do this yet.

## [0.27.0] - 2026-12-07

### Changed

- **A system wraps as a plain row does** (Kevin, 2026-12-07). It counts
  its bars a line from the box's width to the em, less its label column
  and its repeat count, as a plain row does, in place of the coarser fit
  step it used, so a system and a plain row with the same widest bar,
  bars and gutter break at the same bars. A fermata, segno or jump after
  a system's last bar follows the plain row's rule: beside the last bar
  where its line has room, else the last bar moves to a new line with
  them when one line holds them all; a repeat count follows the last cell,
  and only a system with a count keeps room for one on every line. Later
  lines still show their first bar's number and every part's label. A
  system now counts its label column at its estimated width, and counts
  its bars a line by its widest bar, so a system with long part labels, or
  whose bars differ much in width, can take more lines than before
  (Amazing Grace's lead sheet at 768 px: its first system took two lines
  and now takes three, and at 22 px text it draws one bar a line). A
  system's columns are as wide as their widest bar on any line, and as a
  fermata or jump after its last bar where that is wider, so those cells
  are budgeted at that width, and a system no longer runs past its box to
  put them beside its last bar. Where the last bar moves down with the
  cells after it, the bar before it can be left alone on its line (`Gtr |
  C | D | D | D | G | ... | D.C. |` over a second part, at 430 to 470 px,
  draws 3, then 1, then 3 where it drew 4 + 3).
- **A row or a system whose bars fit on one line takes one line**, where
  its bars, each at its own width, and the cells after its last bar fit
  beside its gutter and count with room to spare (a tenth of their width,
  since a sum of estimates has no slack and fonts differ by browser). Before, below its section's fit step, it
  shared its bars evenly by its widest bar even where a narrower one left
  room: a row of three narrow bars and a wide one could take two lines
  where one held them. Plain rows take fewer lines than before at some
  widths, never more. Rows and systems that each fit on one line take it
  at their own widths, so below their section's fit step their bar lines
  need not align, as was already so for rows of narrow bars.
- The markup of a system gains attributes only: its `--bm-c` counts its
  bars up to the last, `--bm-u` sums their widths, `--bm-g` is its repeat count's width (it was the
  fit's allowance), `--bm-e`, `--bm-h` and `--bm-wl` say what follows its
  last bar, and those cells carry `--bm-r`, as a plain row's do. A plain
  row's style gains `--bm-u` too. `wrap: false` markup is byte for byte as
  before.

### Fixed

- **The fermata shows in forced colours.** An SVG's own colour is not
  forced, and the fermata sets the chart's ink as its colour, so in a
  Windows contrast theme it was drawn dark on a dark Canvas (or light on a
  light one) and could not be seen. It now takes the system text colour, in
  either chart theme. The segno, the coda and the chord diagrams already
  did. The rule is a forced-colours block of its own; nothing else in the
  stylesheet changed.
- **With chord notes on, Escape hides the notes of one bar, not of every
  bar after it.** Focus moving from bar to bar stays inside the element's
  shadow root, where the element never heard it, so once Escape had hidden
  the notes they stayed hidden on every later bar until focus left the
  chart. The shadow root now listens too, from the start, so focus already
  in a bar when the notes are turned on is covered: Escape still dismisses the bar it
  was pressed on, and moving to another bar, by keyboard or by tap, shows
  its notes again.

## [0.26.1] - 2026-12-05

### Fixed

- **A repeat start (`|:`) keeps its double bar line where its section
  wraps**, in a row and in a system. At the width where a section stops
  aligning columns, the wrap's plain bar line outweighed the sign's, so the
  row opened with an ordinary bar line while its `:|` kept the double one.

## [0.26.0] - 2026-12-05

### Changed

- **Every line of a wrapped row or system starts as the first does**
  (with `wrap` on, the default; Kevin, 2026-12-04). A later line of a
  wrapped system shows every part's label again, and a later line of a
  wrapped system or plain row shows the number of its own first bar, in the
  same gutter and type as the first line's: the number the bar is spoken by
  (a bar after a jump or a repeat keeps its own number), its played numbers
  with `barNumbers: "played"`, nothing for a pickup. With bar numbers off
  the labels still repeat and no line has a number. They are drawn as
  generated text on the line's first bar's aria-hidden drawing, so a screen
  reader hears nothing new (the accessibility tree is unchanged).
- **A plain row wraps as a system does, balanced**, in place of flex
  wrapping: as few lines as its widest bar allows at the box's width (in
  whole em, from container steps an em apart), the bars shared evenly (four
  bars on two lines are 2 + 2, eight on three are 3, 3, 2). A fermata,
  segno or jump after the row's last bar stays beside it on its line where
  that line has room; else the cells after the last bar flow as ordinary
  cells, the last bar moving to a new line only where that puts it and them
  together (with fewer of them than a line's bars, they are always on the
  last bar's line); no line is narrowed for them. Every wrapped line ends
  with a bar line. Room is kept on every line only for a repeat count, and
  only on a row that has one; a count wider than the room beside one bar
  takes a line of its own. Lines are balanced, so a wrapped system's lines
  can break where they did not (two parts of four wide bars at 760 to
  800 px: 3 + 1 before, 2 + 2 now). A bar is never narrower than its chords; where one
  bar beside the gutter is wider than the box (very large text), the row's
  number takes a line of its own above its bars and later lines show none.
  A row with one busy bar can take a line more than flex wrapping gave it,
  since every bar is counted as wide as its widest.
- The markup gains attributes only: on a plain row its sizes (`--bm-c`,
  `--bm-w`, `--bm-g`, and `--bm-e`, `--bm-h` and `--bm-wl` when cells
  follow its last bar), on each of its cells its index (`--bm-i`), on each
  bar of a row or a system's first drawn row the number its line would show
  (`--bm-b`, a CSS string), and on each part row its label (`--bm-lb`).
  `wrap: false` markup is byte for byte as before. Needs `subgrid`, `mod()`
  and `round()`, as system wrapping does; an older browser wraps a plain row
  as before, with no number on its later lines.

### Fixed

- A later line's number, where a rehearsal mark, fermata or direction
  starts the line, is the size and at the place of every other line's
  (it took the mark's smaller type), whether `--barmark-size` is given in
  px, rem, em or %.
- With `barNumbers: "played"` the gutter is as wide as the widest number
  any wrapped line can show: each bar's, not only each row's first (a line
  starting at bar 10 of a row played twice shows `10 · 22`, a digit wider
  than the row's `1 · 13`, and ran into its bars).
- With `columns: "row"` and `barNumbers: "played"`, a wrapped row's
  columns are the wrap's, not the played numbers' (its chords ran out of
  their bars).
- **A system wraps in Firefox before 125 and Safari before late 2024 too.**
  The wrap rules' `round()` calls left out their step, which those
  browsers require although they pass the rules' own `@supports` gate
  (`round(down,3.5,1)`): they dropped the declarations and drew a wrapped
  system with its parts' bars piled under the labels, one under another,
  the labels and the bars apart. Every `round()` now writes its step.

## [0.25.0] - 2026-12-02

### Changed

- **A system too wide for its box wraps as a whole** (with `wrap` on, the
  default): every part's line breaks at the same bar, each line holding the
  same bars of every part, one part under another, bar lines aligned within
  a line and across lines, and a wider gap between lines than between parts.
  Part labels and the bar number are on the first line; a later line leaves
  the label column empty (keeping its width) and starts with a bar line; a
  repeat count follows the last bar. A bar is never drawn narrower than its
  chords. Sideways scrolling inside the chart (0.23.1) remains where the label
  column and the widest bar together are wider than the box (Shenandoah's
  `Vox.Mel` on a 320 to 360 px phone, though its widest bar alone fits), and
  in browsers without `subgrid`, `mod()` and `round()` (before Chrome 125,
  Firefox 118, Safari 16). A system wraps by the same fit steps and width
  estimates as a section, from its whole section's bars (with shared columns;
  from its own parts' shared columns with `columns: "row"`), every n bars.
  Known limits: n comes from the system's widest bar, so one busy bar puts
  the whole system at fewer bars a line (a twelve-bar system with one
  four-chord bar draws a bar a line at 320 to 400 px, where three would fit
  elsewhere), and the estimate runs a little high (`wideParts` in the browser
  suite: one bar a line at 500 to 560 px where two fit); beside a plain row a
  system may break sooner than that row. Printed too. The markup is as before but for added attributes on a system
  (`data-fit` and its sizes), each of its rows (`--bm-p`) and each of its cells
  (`--bm-i`); the reading order and what a screen reader hears are unchanged,
  and a chart without systems is drawn byte for byte as before. `wrap: false`
  is as before.

## [0.24.0] - 2026-12-02

### Added

- **Chord notes** (`chordNotes: true`, `chord-notes` on the element), off by
  default: a chord symbol's notes, as the parser spells them
  (`ChordRecord.pitches`), in a small label under the chord while it is
  pointed at; and while a bar that holds a chord symbol has focus (Tab, or
  a tap), every chord there with its notes in a box under the bar. Each such
  bar is one tab stop, a group described by its chords' notes in words
  ("C seven: C, E, G, B flat"). No script is needed but for Escape, which
  hides them in `<barmark-chart>` and leaves focus where it is. Never
  printed; styled through `::part(chord-notes)`. With it off, every chart's
  markup is as before and the element listens for nothing new: its rules
  join the stylesheet's end. A bar that has focus keeps it when the element
  draws the chart again (a new theme, say).

## [0.23.2] - 2026-12-02

### Changed

- The package's npm homepage is its page on barmark.dev,
  <https://www.barmark.dev/packages/render>, which shows this README at the
  version the site installs.
- README: says Barmark for the project and links it to
  <https://www.barmark.dev>; opens with Install and a first example.

## [0.23.1] - 2026-12-01

### Fixed

- **A system too wide for its box no longer squeezes its chords into each
  other.** A section of several parts' systems (Morning Song's verse, or
  any system whose bars hold long chords) never wrapped, and on a narrow
  screen its bar columns shrank until chords ran over the next bar, and on
  a phone pushed the page sideways too. Now its bars keep their width, its
  parts keep their bar lines together, and the chart scrolls sideways
  inside its own box, and the page itself does not scroll. Text, notes,
  directives and unreadable rows beside or inside a system still wrap at
  the chart's box, and a section whose plain rows are too wide
  wraps as before. A system still does not wrap; the README now says
  so. Charts without systems, and printed charts, are drawn as before,
  and no chart's markup changes: the fix is a few rules at the end of
  `stylesheet`.

## [0.23.0] - 2026-11-30

### Changed

- **Bar numbers count the bars on the page, a replayed section included**
  (Kevin, 2026-11-30). A heading with no bars under it replays its
  section, and the grid draws that section's rows again; they used to
  show the numbers the section was written with, so the numbers down the
  page repeated (1, 2, 6, 10, 12, 16, 20, 10, 12, 12, 24). Now a replayed
  section counts as written again where its heading is: its rows go on
  from the count, and every section after it counts them too (1, 2, 6,
  10, 12, 16, 20, 24, 26, 30, 34). A screen reader hears the same numbers,
  with the numbers hidden too (`barNumbers: false`), where bars are still
  spoken by number.
  A repeat still counts its bars once, a chart with no replay that plays
  is numbered as before, and played numbers (`barNumbers: "played"`) do
  not change. The numbers come from the parser's `pageShift`.
- **Requires `barmark` 0.27.0**, for `pageShift`: the range is now
  `>=0.27.0 <1.0.0`.

## [0.22.3] - 2026-11-30

### Changed

- **Works with any `@barmark/fretboard` 0.x from 0.1.0.** The dependency
  was a caret range, which in 0.x stops at the next minor, so every
  `fretboard` minor needed a release of this package before the two
  could be installed together as one copy. It is now `>=0.1.0 <1.0.0`.
  Nothing else changes.

## [0.22.2] - 2026-11-30

### Changed

- **Works with any `barmark` 0.x from 0.26.0.** The dependency was a
  caret range, which in 0.x stops at the next minor, so every `barmark`
  minor needed a release of this package before the two could be
  installed together as one copy. It is now `>=0.26.0 <1.0.0`. Nothing
  else changes.

## [0.22.1] - 2026-11-29

### Changed

- **Requires `barmark` 0.26.0**, for the parse's `firstWritten` (each bar
  line's first written bar number), which the grid now reads where it
  recounted the written lines itself; a caret range would not reach that
  minor release.

### Fixed

- **Bar numbers after a system come from the parser in two more cases**,
  where a later row whose first bar no pass plays was numbered off and
  could draw and speak another bar's chord in its cells:
  - a system whose every line is excluded or dropped, with lines writing
    different numbers of bars: it was counted by the system's first line,
    not the parser's;
  - a part's own view where that part's lines in a system are left out
    or excluded and another part's line is the reference: with
    `part: "Pno"`, `Gtr | C | D |` over `Pno.RH | G |`, then
    `| E | Coda | F |`, drew that row as `6: F | F`; it is `5: E | 6: F`.

## [0.22.0] - 2026-11-28

### Added

- **Played bar numbers**: `barNumbers: "played"` (attribute
  `bar-numbers="played"`, property `barNumbers`) numbers each row in play
  order, from the parser's play order, so a chart lines up with a player or
  a recording that counts bars as played. A row played more than once shows
  each pass's number (`1 · 5`, up to three; `9 … 37` for four or more), a
  row no pass plays shows none, and after an open repeat (`x ...`) the
  numbers are approximate (`~11`). Each bar speaks its own ("bar 1 and bar
  5", "about bar 11"). A pickup's first pass is never numbered; a later
  pass of its row is. The gutter widens to fit, on one line, and a section
  wraps sooner to make room for it; in a chart without part labels,
  headings, text lines and directives start where the bars do, and with
  part labels they keep their place over the label column, as in written
  mode. `layoutChart` takes `barNumbers: "played"` and gives
  `playedNumbers` on rows and bars. `barNumbers` also takes `"off"`, as
  the attribute does.
  Written numbers stay the default, and a chart drawn with them is byte for
  byte as before but for (a) the bars the fix below describes and (b) a
  `%` that no pass plays on a line some pass plays, which now draws its
  `%` sign where it drew an empty bar.
- **The layout model's `simile` can be `"unplayed"`** as well as `true`: a
  `%` no pass plays on a line some pass plays. A host reading the model
  sees the wider type.

### Fixed

- **A bar a pass leaves early draws its own chord.** When a pass left a
  row early and another pass played further along it, the later bars drew
  an earlier bar's chords, holds, `%`, syllables and lyrics. A jump inside
  the row does this (`To Coda`, a `D.S.` or `D.C.` before the row's end):
  `| Segno | A | To Coda | B | D.S. al Coda | Coda | C |` drew its coda bar
  as A. So does a `->` cut of a section that a jump skips where it is
  written: with `| E | G |` skipped, then `## Skip ->` and `## Skip`, the
  written section drew E twice and the cut bar said "E, cut on this pass".
  Each bar now draws the bar written in it. A bar no pass plays before a
  `Coda` keeps its written number, so the row and the bar after it are
  numbered as written (`| E |
  Coda | F |` is 3 and 4 after a two-bar row, not 4 and 5), and a `%` no
  pass plays there draws the `%` sign.

## [0.21.1] - 2026-11-19

### Changed

- **With `melody: false`, a melisma's held place is not drawn**: the words
  of a left-out melody take the space they would with no melody written,
  so `maz- / ing_/` draws as `maz- / ing`, with no extender.

## [0.21.0] - 2026-11-19

### Added

- **`melody: false`** (attribute `melody="off"`, property `melody`) leaves a
  voice part's singing line out of the grid, so a lead sheet of chords,
  melody and words draws as chords and words. The words stay, spaced by
  beat under the chords. The melody is left out only beside a line that
  draws its bars; a melody on its own stays, a line with a problem stays
  so the grid still shows where the problem is, and a singing line that
  writes chord names, `N.C.` or `?` (or a `%` copying one) stays; nothing
  musical changes.

## [0.20.2] - 2026-11-19

### Changed

- **Requires `barmark` 0.25.0**, whose minor release a caret range
  would not reach.

## [0.20.1] - 2026-11-14

### Changed

- **Requires `barmark` 0.24.0 (with `@barmark/fretboard` 0.1.1)**, whose minor release a caret range
  would not reach.
- **A chart with a flat sixth, an `add` before any tone or `Δ9` draws and
  is spoken**: `F#m(b6)` is set `F♯m(♭6)` and read "F sharp minor flat
  six", `Cadd13` is set `C(13)` and `CΔ9` is set `Cmaj9`, each with its
  guitar diagram when `chordDiagrams` is on.

## [0.20.0] - 2026-11-13

### Added

- **Chord diagrams.** `chordDiagrams: "guitar"` draws a strip of guitar chord
  diagrams after the header, one for each distinct chord in written order,
  with its name (and, with `numerals`, its degree) beneath; `diagramHand:
  "left"` mirrors the strings for a left hand. `<barmark-chart>` takes them
  as the `chord-diagrams="guitar"` and `diagram-hand="left"` attributes, with
  the `chordDiagrams` and `diagramHand` properties, and `renderChart` writes
  both back on the element it returns. The strip has the `::part()` names
  `diagrams` and `diagram`, follows the chart's palette, light, dark and
  print, and takes the system text colour in forced-colours mode. Each
  diagram is labelled for a screen reader: the chord, then its strings low to
  high; one that replaced a written voicing names the chord and its strings,
  then says the written voicing doesn't fit. `layoutChart`'s model gains
  `diagrams` (empty unless the option is on). With the option off a chart
  renders as before. Requires `@barmark/fretboard` 0.1.0. It adds about
  6.6 KB gzipped to the element (6,558 bytes on 46,302).

### Changed

- **Unbundled pages: add `@barmark/fretboard` to the import map.** The
  package imports it whether or not diagrams are on.

## [0.19.1] - 2026-11-12

### Fixed

- **A chart whose composer is "Traditional"** (or "Trad.", "Traditional, 16th
  century") now prints that credit as written, not "Music by
  Traditional"; the same name for words and music prints once, as written,
  not "Words and music by Traditional". A real name, or one that only starts with "Trad", still
  reads "Music by …"; the lyricist and arranger lines are unchanged.

## [0.19.0] - 2026-11-10

### Added

- **`columns: "shared" | "row"`**, and the `columns` attribute and
  property on `<barmark-chart>` (stem-shovel#16, ask 5). `"shared"`, the
  default, draws every chart byte for byte as before (a snapshot over
  `examples/` and every chart fixture in the repository holds it to
  that). With `"row"` each row, and each system of parts, sizes its own
  bars to their content, so one busy bar no longer widens its column in
  every row of the section; bar lines no longer line up between rows. The
  chart takes `data-columns="row"`, a section wraps once its widest row
  no longer fits, and the music, the markup inside each bar and what a
  screen reader hears don't change. Any other value is `"shared"`. The
  stylesheet gains the `"row"` rules at its end; `Columns` is exported.
- **An ending across rows** (barmark's grammar 5.1, an ending continuing
  onto the lines after it). A row an ending continues onto has the
  ending's passes as the model's new optional `continues`, draws the
  bracket's line on over its bars (class `bm-ending`) without a second
  number, and is spoken "ending for pass 1, continued". In a system every
  part's row does.

### Changed

- **Breaking: requires `barmark` 0.23.0** (`SimpleSlot.text`: an
  unreadable slot keeps its bar as unknown harmony with its text), whose
  minor release a caret range would not reach.
- **An unreadable slot is drawn as written** (barmark's grammar 2.3): where
  a slot is unknown harmony with the author's text, such as a `%` copying
  a bar with `CM7`, the bar draws `CM7` (escaped) where it would draw
  `?`, and speaks it as "unreadable: CM7". A written `?` is drawn and
  spoken as before.
- **A bar line whose only errors are unreadable slots draws as a row**
  (barmark's grammar 2.3, 8), as the printer prints it, instead of as the
  error box: each such slot is drawn as written in the error colour
  (`--barmark-accent`, wavy underline), with the new `::part(unread)` and
  class `bm-unread`, its message as a `title` tooltip and in the bar's
  spoken name ("bar 2: unreadable: CM7, error: …"). The model's slots
  cell gains `unread`, the messages in order. A `%` copy of the bar draws
  the text without the error. A line with any other error still draws as
  the error box.
- **`rehearsalLetters` adds no letters to a chart with marks of its own.**
  When any bar carries its own rehearsal mark (`@A`, barmark's grammar
  2.5), the option now letters nothing, where it lettered every section
  beside the chart's marks, so headings showed twice. A chart without
  marks is lettered as before.
- **The model gains `tempoBeat`** (`{ note, dotted }`, `note` 2, 4, 8 or
  16) on `ChartModel`, for the header, and on each directive item: the
  beat a tempo there counts (see Fixed). A directive item built by hand
  needs it.

### Fixed

- **A tempo shows the beat it counts.** The header and mid-chart changes
  always drew `♩ =`, so 6/8 with `tempo: 40` showed "♩ = 40" though
  barmark (grammar 2.1) and the MIDI and MusicXML exports count 40 dotted
  quarters. A tempo, and a `rit.` or `accel.` `to` one, now shows the beat
  of the `time:` in force at the bar it applies to, as the parser, MIDI and
  MusicXML count it: "♩. = 40" in 6/8, 9/8 and 12/8, 𝅗𝅥 in 2/2, ♪ in 3/8,
  ♩ in 4/4 as before. A `time:` change mid-chart moves it, even one
  written on the line after the `tempo:`; a one-bar meter does not
  (grammar 2.4). The note's `.bm-beat` span tries Apple Symbols, Segoe UI
  Symbol, Noto Music and Symbola first, which hold 𝅗𝅥 and 𝅘𝅥𝅯. Screen
  readers hear the note's name ("dotted quarter note").

## [0.18.0] - 2026-11-09

### Changed

- **Requires `barmark` 0.22.0** (a pickup is bar 0, `ChartParse.pickup`),
  whose minor release a caret range would not reach.
- **A pickup is bar 0** (barmark's grammar 2.4). The gutter draws no
  number on a row that starts with the pickup, and the screen-reader
  text says "pickup" where it said "bar 1"; the bars after it are
  numbered from 1. `RowModel.barNumber` is `0` on such a row. Charts
  without a pickup render exactly as before.

### Fixed

- **A bar played many times, or one with many notes and syllables, lays
  out in linear time.** Deciding whether a chart with no parts sings read
  every syllable of every played bar (now once per written bar, with a
  `barmark` whose plays share their syllables), and placing a singing
  bar's syllables under its slots scanned every slot for each syllable
  (now a binary search).

## [0.17.1] - 2026-11-08

### Changed

- **Requires `barmark` 0.21.0** (its `PlayedBar.time` and `nameNotes`),
  so an install never pairs this package with a barmark it was not
  tested against. No change in behaviour.

## [0.17.0] - 2026-11-08

### Changed

- **Requires `barmark` 0.20.0**, whose minor release a caret range
  would not reach. An elided replay that a `Fine` or `To Coda` stops
  before its cut bar now draws no cut mark, since barmark 0.20.0 cuts
  nothing there.

## [0.16.2] - 2026-11-07

### Changed

- **Requires `barmark` 0.19.0**, whose minor release a caret range
  would not reach. No renderer change.

## [0.16.1] - 2026-11-07

### Changed

- **Requires `barmark` 0.18.0**, whose minor release a caret range
  would not reach. No renderer change.

## [0.16.0] - 2026-11-07

Chord typesetting for drawers other than HTML, a section's bar count,
and layout in linear time. Needs `barmark` 0.17.0.

### Added

- **Chord typesetting for other drawers** (issue #151): `typesetChord`,
  `glyphs`, `typesetNumeral`, `NUMERALS` and the `ChordPieces` type are
  exported, so a PDF or canvas drawer sets a chord as the page does (root
  and quality on the baseline, the extension raised, the bass after a
  slash, ♯ and ♭ glyphs) without copying the rules.
- **`SectionBlock.bars`:** the most bars any row of the block has, beside
  `columns`, which also counts fermata, direction and rehearsal cells. A
  drawer that gives those narrow cells their own width divides the row by
  `bars`.

### Fixed

- **Long charts lay out in linear time.** Each bar line still read every
  played bar of the chart to find its own, three times over; a chart's
  bars are now indexed by line once. A 2,000-system lead sheet with a
  guitar and a verse 2 row lays out in about a third of the time.

## [0.15.1] - 2026-11-07

### Fixed

- **Long charts lay out quickly again.** In 0.15.0 a chart with no
  `part:` lines asked, for each of its lines, whether any bar of the chart
  sings, so a 2,000-line chart took about three times as long as in
  0.14.0. The answer is now worked out once a chart.

## [0.15.0] - 2026-11-07

Needs `barmark` 0.17.0.

### Added

- **Voice lines and lyrics** (barmark's grammar 4.3, 7.7): the line a part
  sings words on draws its notes as pitch names, spaced by beat, with
  each verse's syllables under them: hyphens within a word, an extender
  for a held syllable (`:/`), verses numbered when there are several. A
  lyric row on no melody draws its words in the bars it covers, spaced
  by beat, so they wrap with their bars. A screen reader hears each bar's
  words after its notes. The model's rows gain `sings`, `verses` and
  `lyrics`; `--barmark-lyrics` colours the words, and `::part(lyrics)`
  styles each verse's line. A `lyrics:` line followed by a
  bar line, which drew as a line of text, now draws its words on the
  beats.

### Changed

- A `---` break draws nothing, and a text line written with a leading `\`
  shows without the backslash.
- A part's bare line with its named lines written after it (`Vox` over
  `Vox.Mel`, barmark's amended grammar 7.6) draws in the same system, as
  the part's first row.

## [0.14.0] - 2026-11-04

Needs `barmark` 0.16.0.

### Added

- **Part lines** (barmark's grammar 7.6): a system draws a row per line a
  part writes, labelled `Pno.RH`, `Pno.LH`, in score order; a part with no
  line there keeps its tacet row, and `part: "Pno"` draws both hands. The
  label column is as wide as the widest line label. A screen reader
  hears each row as its part and line: "Piano RH". `parts` in the model
  are barmark's `DeclaredPart`, with `lines`.
- **Pedal marks** (grammar 2.9): "Ped." under a press and "✱" under a
  release, the slot marked `data-pedal`; a bar with one makes room below.
  Spoken as "pedal G" and "pedal up C".
- **Dotted figures** (grammar 2.2): a dotted group draws no tuplet number
  and puts a dot after its dotted member (`data-dotted` on the group);
  spoken "C dotted, D".

## [0.13.0] - 2026-11-04

Needs `barmark` 0.15.0.

### Added

- **A chart's credits** (barmark's grammar 7.5), as a score sets them:
  "Words and music by …" when the same people wrote both, otherwise
  "Music by …" and "Words by …", then "Arranged by …", under the title
  (`part="credits"`); several names read "A, B and C". The copyright
  lines sit small at the chart's foot (`<footer part="copyright">`).
  `ChartModel.credits` carries them and `creditsText` is exported.

## [0.12.0] - 2026-11-03

Needs `barmark` 0.14.1.

### Changed

- **Breaking:** the element's one-part attribute is now `show-part`
  (property `showPart`), not `part`. HTML keeps `part` on every element
  for `::part()` styling, so a page styling `<barmark-chart part="…">`
  got a one-part view by accident, and `el.part` could not return the
  label. `renderChart`'s option stays `part`.

### Fixed

- A system shows and speaks what its rows share once, on its first drawn
  row: the bar number, "repeat start", the ending's number and ×N. Every
  row still draws its repeat bar lines. A system whose first part's line
  has an error numbers the next row.
- Tacet rows carry `bm-tacet` in a part's own view too, and a tacet bar
  cut in a `->` replay is marked and spoken as cut.
- The "no part labelled X" warning is about the whole chart: its line is
  0, and the diagnostics list shows it without a line number.

## [0.11.0] - 2026-11-03

Needs `barmark` 0.14.0.

### Added

- **Several parts** (barmark 0.14.0, grammar 7.4): a system draws as
  stacked rows, one per declared part in score order, sharing the
  section's columns, with the part's label in the gutter and one bar
  number. A part tacet there gets an empty row marked "tacet"; a tutti
  line stays one row. The header lists the parts. The model gains
  `parts`, a `system` item (its `rows`, each a row or an error) and
  `tacet` on a bar. A tutti bar the parts play differently (`%` or a
  leading `/` after a system) is drawn as written, `%` included, with
  `simile` on its cell, rather than as one part's chords.
- **One part's view**: the `part` option and attribute draw only the
  part with that label, as a single-part chart, with "tacet" where it
  rests. An undeclared label draws the whole chart with a warning.

## [0.10.0] - 2026-11-03

### Added

- **The part** a chart names (`part: Electric Guitar 1`) leads the
  header line: "Electric Guitar 1 · G major". The model gains `part`.

## [0.9.1] - 2026-11-03

### Fixed

- **Bar numbers count the bars as written** (issue #92), each once, as a
  band counts them and as `PlayedBar.written` gives them. Before, the
  margin counted played bars, so a second ending or anything after a
  repeat or a jump numbered past the printed score. A replayed section
  now shows the numbers it was written with; the coda after a
  `D.S. al Coda`, and bars after an open repeat, are numbered instead
  of left blank. Screen readers hear the same numbers.

## [0.9.0] - 2026-11-03

### Added

- **Rehearsal marks** draw as a boxed label at the start of their bar
  (`part="mark"`), spoken "rehearsal B". Bar numbers skip them.
- **Words on a bar** draw small, above the slot they precede, or at the
  bar's end (`part="words"`), and are spoken in place: "bar 1: “solo” D,
  A".
- **Accents and hits** draw `>` or `^` above the chord
  (`data-articulation`), spoken "accented D" and "D short hit".
- **Pushes** draw `‹` (an eighth) or `«` (a sixteenth) before the slot
  (`data-push`), spoken "D pushed" and "D pushed a sixteenth".
- **Omissions** are spoken "C seven no third".
- **Voicings** draw the chord's name; a screen reader hears the notes:
  "C major seven voiced E3 G3 B3 C4".

## [0.8.0] - 2026-11-03

Requires `barmark` 0.11.0.

### Changed

- **Depends on `barmark` `^0.11.0`** (was `^0.10.0`).

### Added

- **Endings:** an ending row has a bracket over its bars and a `1.`, `2.`
  or `1.–3.` label; screen readers hear "ending for pass 1".
- **Directions:** Segno and Coda as their signs, To Coda with the coda
  sign, Fine and the jumps as words. Each is spoken ("dal segno al
  coda"). Bar numbers skip them, since they are not bars.

## [0.7.3] - 2026-11-03

Requires `barmark` 0.10.0. No change to the renderer's code: a page that
installs `barmark` 0.10.0 alongside it gets one copy instead of two.

### Changed

- **Depends on `barmark` `^0.10.0`** (was `^0.9.0`, which in 0.x stops
  short of 0.10.0).

## [0.7.2] - 2026-11-02

Requires `barmark` 0.9.0, and shows its swing amount.

### Added

- **A swing amount shows with its feel** (barmark's `swingPercent`): the
  header reads "D major · swing 58%", and a mid-chart change "Feel shuffle
  58%". A later header `feel:` without an amount drops the earlier one.

## [0.7.1] - 2026-11-02

Requires `barmark` 0.8.0. No change to the renderer's code: it now reads
charts with `barmark` 0.8.0's rules (`(add9)` and friends inside
parentheses, the clearer empty-section message), so a page that installs
`barmark` 0.8.0 alongside it gets one copy instead of two.

### Changed

- **Depends on `barmark` `^0.8.0`** (was `^0.7.0`, which in 0.x stops
  short of 0.8.0 and made npm install a second, older copy for the
  renderer).

## [0.7.0] - 2026-11-02

Power chords in the numerals views. Requires `barmark` 0.7.0.

### Changed

- **A power chord's 5 is raised in the numerals views:** D5 in D shows as
  1⁵ (Nashville) and I⁵ (Roman), G5(7) as 4⁵⁽⁷⁾. On the baseline the
  Nashville 5 joined the number and read as 15. Chord names are
  unchanged (D5).

## [0.6.0] - 2026-11-02

Charts that scroll instead of wrapping. barmark.dev's home page uses it.

### Added

- **`wrap: false`** (attribute `wrap="off"`, property `wrap`): a section
  wider than the chart's box keeps its rows and columns rather than
  wrapping them, and the chart overflows for its page to scroll.

## [0.5.0] - 2026-11-02

The spoken name of a chord, for other tools. barmark.dev's /try page
uses it.

### Added

- **`speakChord(record, key?)`**: the spoken name the chart gives a chord
  ("C minor seven flat five"; with a key, its degree too), for screen
  readers and other tools.

## [0.4.0] - 2026-11-01

Chords as Nashville numbers or Roman numerals, and a little air between
rows. Depends on `barmark` ^0.6.0, for `degreeOf`.

### Added

- **A numerals view**: `numerals: "nashville" | "roman"` (the `numerals`
  attribute and property on `<barmark-chart>`). Each chord shows as its
  degree in its bar's key, counted from the tonic against the major
  scale (in A minor, C is ♭3). Nashville keeps the chord's quality and
  superscript (Bm7 in D is 6m⁷, D/F♯ is 1/3); Roman shows minor and
  diminished in lower case (vi⁷, vii°, ♭VII). Bars with no key, note
  sets, N.C., `?` and `--` are unchanged. Screen readers hear the
  numeral and the chord: "bar 5: five, A seven". Uses barmark 0.6.0's
  `degreeOf`; each bar in the model now carries its `key`.

### Changed

- **A small gap between rows** (0.35em), so the bar lines of one row no
  longer run into the next.

### Changed

- A little space (0.35 of the chord size) between consecutive bar rows,
  and between bars that wrap onto another line on a narrow screen, so
  one row's bar lines no longer run into the next row's.

## [0.3.0] - 2026-11-01

Draws gradual tempo changes. Depends on `barmark` ^0.5.0, which reads
them.

### Added

- Gradual tempo changes. A `tempo: rit. to 90` line reads
  "→ Tempo rit. to ♩ = 90" (`a tempo` reads as itself), and every bar
  played inside a rit. or accel. has a dashed line along its top, in
  the directive colour, with `data-tempo-change="rit"` or `"accel"`.
  Uses barmark 0.5.0's `tempoChange`.

## [0.2.1] - 2026-11-01

Two fixes found while moving barmark.dev to the element. Depends on
`barmark` ^0.3.0, which warns when a chart has no bar lines.

### Fixed

- **Triplet brackets work on any paper.** The bracket is drawn either
  side of its number, leaving a gap, instead of under it with the number
  painted over in the paper colour. A see-through `--barmark-paper` used
  to show the number in a box.
- **A chart from `renderChart` keeps its options when the element
  loads.** The `<barmark-chart>` it wraps the chart in now carries them as
  attributes (`theme`, `bar-numbers="off"`, `rehearsal-letters`). Before,
  a page that rendered a dark chart on the server and imported
  `@barmark/render/element` saw it switch to the system theme, and lose
  its rehearsal letters once given new `text`.

## [0.2.0] - 2026-11-01

Easier to read, and the bar numbers easier to scan. Every size below was
chosen on barmark.dev. The chart looks different, so check pages that
style it. Requires `barmark` 0.2.0 or later.

### Changed

- **Chords are 16px by default** (`--barmark-size` was `1.25rem`, now `1rem`),
  and no label is under 12px: the meta line, headings, bar numbers, lyrics,
  repeat counts, triplet marks and diagnostics are all larger in proportion.
- **Bar numbers sit flush left** in a fixed gutter, on their row's chord
  baseline. Section headings, lyrics, note lines and mid-chart changes
  start at the first bar line, so a `3/4` never sits among the numbers.
- **Chords start at the left** of their share of the bar instead of centred,
  and no bar is narrower than a bar holding D7sus4.
- **A change written mid-chart names itself** and marks where it takes
  effect: "→ Time 3/4 · Tempo ♩ = 120", with a rule, not a lone "3/4".
- **`###` note lines are italic** at weight 400 (Edwin has no bold, so 600 was
  faked), and lyrics and note lines use Georgia, which has a true italic.
- **A single ringed note** has room inside its ring and sits on the chord
  baseline (it was 1px low).

### Added

- **A `text` property on `<barmark-chart>`** for live editing: set it and the
  chart redraws, batched with attribute changes. While it is a string it
  wins over `src` (no fetch) and the script child; `null` returns to them.
  Text set before the element is defined is kept.
- **`--barmark-text-font` and `--barmark-label-font`**: the fonts for lyrics
  and note lines, and for the meta line, mid-chart changes, headings and
  diagnostics.
- **`--barmark-directive` and `--barmark-note`**: the colours of mid-chart
  changes and of note lines.

## [0.1.0] - 2026-10-31

The first release: barmark charts as an evenly spaced bar grid, as HTML
that needs no script or as the `<barmark-chart>` web component. Requires
`barmark` 0.2.0 or later.

### Added

- **`layoutChart(text)`**: the chart as data to draw. Bar lines become rows
  with their play-order bar numbers (numbering stops after an open repeat),
  `%` becomes the bar it copies, and text lines, directives and lines with
  errors keep their place.
- **Replays are drawn in full** with their own bar numbers. A replay's own
  text lines (verse 2's words) replace the written section's in order;
  `->` marks the bar the parser cut. Optional rehearsal letters (A, B, …,
  AA) mark each section occurrence in play order.
- **`renderChart(text, options)`** returns the chart as a `<barmark-chart>`
  element holding a declarative shadow root, and `renderChartUnwrapped`
  the bare markup (`bm-` classes) for pages that bring the stylesheet.
  Options: `theme`, `barNumbers`, `rehearsalLetters`, `diagnostics`. All
  chart text is escaped.
- **Chords in canonical form,** with ♯ and ♭ glyphs and the extension as a
  superscript; single notes ringed; note sets in braces with the root
  underlined; groups under a tuplet count; fermatas, one-bar meters, N.C.,
  silence and `?` each drawn distinctly.
- **Spoken names:** every bar reads to a screen reader as music ("bar 9: A
  seven sus four, hold"), with sections labelled by their headings and
  repeats spoken ("play 2 times").
- **Styles, light and dark.** The chart follows the system's colour scheme
  (`theme: "auto"`), or is forced `light` or `dark`; printing is always
  light, and Windows High Contrast keeps bar lines and marks visible. Both
  palettes meet WCAG AA contrast. Everything is sized in em from
  `--barmark-size`, and a section too wide for its container wraps its
  rows rather than scrolling sideways. Pages restyle the chart through
  `--barmark-font`, `--barmark-size`, `--barmark-ink`, `--barmark-paper`,
  `--barmark-muted`, `--barmark-rule` and `--barmark-accent`, or
  `::part()`.
- **Edwin ships with the package,** unmodified, with its OFL licence
  (`@barmark/render/fonts/Edwin-Roman.otf`). Pass `fontUrl` to emit its
  `@font-face` rule before the chart, or call `fontFaceCss(url)` once per
  page. The family is registered as "barmark Edwin"; without it the chart
  falls back to Georgia or another serif.
- **`<barmark-chart>`** (`import "@barmark/render/element"`): renders a
  chart from its `src` URL or a child `<script type="text/barmark">`, and
  again when either changes. Attributes (and matching properties):
  `theme`, `bar-numbers="off"`, `rehearsal-letters`. It registers the font
  itself, reuses a server-rendered shadow root (which still follows
  `theme` and `bar-numbers`), fetches a `src` once, renders once per batch
  of changes, and shows a failed load as an error inside the chart.

### Technical

- **Browser tests** (Playwright, Chromium) in CI: the chart looks pixel
  for pixel the same on a page with hostile CSS, themes follow the system
  and the page's custom properties, long rows wrap on a phone and at 400%
  zoom without sideways scrolling, the element renders and re-renders, and
  a screen reader hears "bar 9: D". Run them with `bun run test:browser`.

[Unreleased]: https://github.com/kevinpeckham/barmark/compare/render-v0.29.0...HEAD
[0.29.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.28.1...render-v0.29.0
[0.28.1]: https://github.com/kevinpeckham/barmark/compare/render-v0.28.0...render-v0.28.1
[0.28.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.27.1...render-v0.28.0
[0.27.1]: https://github.com/kevinpeckham/barmark/compare/render-v0.27.0...render-v0.27.1
[0.27.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.26.1...render-v0.27.0
[0.26.1]: https://github.com/kevinpeckham/barmark/compare/render-v0.26.0...render-v0.26.1
[0.26.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.25.0...render-v0.26.0
[0.25.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.24.0...render-v0.25.0
[0.24.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.23.2...render-v0.24.0
[0.23.2]: https://github.com/kevinpeckham/barmark/compare/render-v0.23.1...render-v0.23.2
[0.23.1]: https://github.com/kevinpeckham/barmark/compare/render-v0.23.0...render-v0.23.1
[0.23.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.22.3...render-v0.23.0
[0.22.3]: https://github.com/kevinpeckham/barmark/compare/render-v0.22.2...render-v0.22.3
[0.22.2]: https://github.com/kevinpeckham/barmark/compare/render-v0.22.1...render-v0.22.2
[0.22.1]: https://github.com/kevinpeckham/barmark/compare/render-v0.22.0...render-v0.22.1
[0.22.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.21.1...render-v0.22.0
[0.21.1]: https://github.com/kevinpeckham/barmark/compare/render-v0.21.0...render-v0.21.1
[0.21.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.20.2...render-v0.21.0
[0.20.2]: https://github.com/kevinpeckham/barmark/compare/render-v0.20.1...render-v0.20.2
[0.20.1]: https://github.com/kevinpeckham/barmark/compare/render-v0.20.0...render-v0.20.1
[0.20.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.19.1...render-v0.20.0
[0.19.1]: https://github.com/kevinpeckham/barmark/compare/render-v0.19.0...render-v0.19.1
[0.19.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.18.0...render-v0.19.0
[0.18.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.17.1...render-v0.18.0
[0.17.1]: https://github.com/kevinpeckham/barmark/compare/render-v0.17.0...render-v0.17.1
[0.17.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.16.2...render-v0.17.0
[0.16.2]: https://github.com/kevinpeckham/barmark/compare/render-v0.16.1...render-v0.16.2
[0.16.1]: https://github.com/kevinpeckham/barmark/compare/render-v0.16.0...render-v0.16.1
[0.16.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.15.1...render-v0.16.0
[0.15.1]: https://github.com/kevinpeckham/barmark/compare/render-v0.15.0...render-v0.15.1
[0.15.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.14.0...render-v0.15.0
[0.14.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.13.0...render-v0.14.0
[0.13.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.12.0...render-v0.13.0
[0.12.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.11.0...render-v0.12.0
[0.11.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.10.0...render-v0.11.0
[0.10.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.9.1...render-v0.10.0
[0.9.1]: https://github.com/kevinpeckham/barmark/compare/render-v0.9.0...render-v0.9.1
[0.9.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.8.0...render-v0.9.0
[0.8.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.7.3...render-v0.8.0
[0.7.3]: https://github.com/kevinpeckham/barmark/compare/render-v0.7.2...render-v0.7.3
[0.7.2]: https://github.com/kevinpeckham/barmark/compare/render-v0.7.1...render-v0.7.2
[0.7.1]: https://github.com/kevinpeckham/barmark/compare/render-v0.7.0...render-v0.7.1
[0.7.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.6.0...render-v0.7.0
[0.6.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.5.0...render-v0.6.0
[0.5.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.4.0...render-v0.5.0
[0.4.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.3.0...render-v0.4.0
[0.3.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.2.1...render-v0.3.0
[0.2.1]: https://github.com/kevinpeckham/barmark/compare/render-v0.2.0...render-v0.2.1
[0.2.0]: https://github.com/kevinpeckham/barmark/compare/render-v0.1.0...render-v0.2.0
[0.1.0]: https://github.com/kevinpeckham/barmark/releases/tag/render-v0.1.0
