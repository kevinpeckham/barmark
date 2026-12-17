# Changelog

All notable changes to `@barmark/musicxml` are recorded here. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the
package uses [semantic versioning](https://semver.org/).

## [Unreleased]

## [0.14.1] - 2026-12-16

### Fixed

- **Passes written out and replays cost what they write, not what was
  written before them.** Each section whose `x N` holds a repeat, and
  each `|: … :|` holding a bar line's `x N`, copied every measure written
  before it when its passes were written out in play order, and each
  replay searched every measure and every line before it. A 405 KB chart
  of a section replayed 9,000 times after 60,000 bars no pass plays took
  46 to 69 s to export, now under 6 s (most of it writing its 54 MB of
  MusicXML). A 1.3 MB chart of 6,000 written-out sections after 300,000
  bars no pass plays took about 8 s, now about 5 s, of which reading the
  chart is about 4 s: the export's own work went from about 4 s to under
  1 s, and its peak memory from 2.2 GB to 1.5 GB. Output is unchanged.

## [0.14.0] - 2026-12-15

### Changed

- **Lyric rows are bounded by what barmark charges to sing them, with a
  warning past it.** Every verse a system or a replay sings gets a row
  with a cell in each of its bars, so a few syllables in a file could
  ask for verses times bars: 2,000 verses each sung once in a 2,000-bar
  replay (a 1 MB file) ran past 120 s, and 1,200 by 1,200 in a long
  first ending (330 KB) took 15 s and 3.3 GB. barmark charges a bar a
  unit for each verse it sings each time it is played again (a replay,
  a repeat's later pass, the return of a D.C. or D.S.), the singer's
  notes included, from each stream's `workFor(streams)`. The import now
  charges each system's rows for every later play of its bars and each
  replay's for every play, from the file's own play order, and keeps
  the total within `lyricCellsFor(streams)`: six of the parser's ten
  units for each bar a stream may play (30,000 for a singer with chords
  and a melody, 19,998 with a guitar beside it), the other four left for
  the bars and their passes. Before any row is written, a replay that
  sings its section's words adds its plays to the section's bars, so
  the section's rows are charged for it, and a replay that sings other
  words sets aside its lowest verse, which it always keeps (at most two
  units a bar it plays, the singer's notes included, so the set-asides
  always fit). What is guaranteed: the rows the import keeps never make
  barmark stop for the verses it sings again, as long as the chart's
  bars and passes take at most three units a bar played. They can take
  four, and a system's own notes are charged as it is written, not set
  aside, so one shape still stops barmark: a section of 30,000 verses,
  then a one-bar section with a fermata replayed 4,000 times (6.4 MB;
  an importer bug, as on main).
  Past the bound, each system or replay keeps its lowest verses that
  fit and leaves the rest unsung, with the warning "verses past 30,000
  lyric cells left out, not sung" (for a replay, "a replay's verses past
  30,000 lyric cells left out, not sung"), each measure named once.
  Those files now import in 1.2 s and 0.7 s, at most 290 MB; a section
  singing 20,000 verses replayed 100 times with other words imports in
  0.9 s (1.5 MB, 250 MB), its section cut to fit, and 50,000 verses
  replayed 2,000 times in 2.1 s (4.8 MB, 410 MB); a file at the bound costs in step with its
  size (1.1 s and 260 MB at 1 MB, 3.0 s and 532 MB at 3.5 MB). Known:
  when the import leaves a jump out (a D.S. barmark can't place), the
  plays are still counted along that jump, so a later counted repeat is
  charged for fewer passes than barmark plays; the four units kept back
  absorbed it in every file tried. Real scores sit far below the bound,
  D.C. or D.S. al Coda included: 20 verses over 64 bars
  charge 1,280 of 30,000; four singers with 2 verses over 300 bars, 600
  of 7,500; 3 verses over 400 bars with five streams, 1,200 of 12,000.

### Fixed

- **A row of many wide endings no longer ends in an importer bug.** A
  row of 700 endings each numbered `1-999` had its highest number found
  by spreading 699,300 numbers into `Math.max`, which overflowed the
  stack ("importer bug: Maximum call stack size exceeded"); it is now
  written once each, as a row of 500 was. The other maxima over a
  file's measures, parts and staves are loops too, and so is every
  push of a list a file sizes: one syllable of 700,000 elided parts
  (1.4 MB) or a note with 700,000 lyrics gave the same importer bug.

- **Text over bars that never play no longer makes the export
  quadratic.** When a jump puts a chart in play order, the text lines of
  bars no pass plays go after the played bar before them, and the text
  gathered so far was copied again for each such bar. A 1.5 MB chart of
  100,000 text lines over unplayed bars took 14 s in `exportMusicXml`
  and 1.5 GB; it now takes 2.5 s and 760 MB, the cost of writing that
  text once. The output is unchanged.

## [0.13.0] - 2026-12-11

### Changed

- **A key whose tonic a chart can't write is respelled, not left out.**
  An alto sax part written in G♭ major sounds in B𝄫 major, and a chart's
  `key:` takes one sharp or flat, so the import left the key out with
  the warning "keys whose tonic a chart can't write left out" and wrote
  the part's chords as B𝄫, E𝄫 and F♭ (B𝄫 and E𝄫 as `?`, which barmark
  can't read). It now reads the key as the enharmonic one twelve fifths
  away (`key: A`; in any mode: B𝄫 minor is A minor, F𝄪 dorian is G
  dorian), up to the part's next `<key>` that has a `<fifths>`, and
  spells what it reads under it as a musician would in that key. A chord
  symbol takes the key's nearest chromatic root, from its flat second to
  its sharp fourth, counted from the key's own tonic in any mode (the
  alto's G♭, C♭ and D♭ as A, D and E; its written E7 and A7,
  conveniences for F♭7 and B𝄫7, as G7 and C7; its written C, the raised
  fourth, as D♯), and the chord's bass and voiced notes are spelled with
  it (written E voiced E G♯ B as `G{G3 B3 D4}`). A single note, in a
  note set or a melody, keeps the writer's spelling moved with the key
  (written G, D and A, G♭ major's raised first, fifth and second, as A♯,
  E♯ and B♯), unless that needs a double sharp or flat (written E as G,
  not F𝄪). No sound changes. A chord barmark can't read so spelled takes
  its other spelling. Some notes the import left out before are now
  written: a note whose name, as the file spells it, falls outside
  octaves 0 to 8 while its other spelling is inside (C♭0 rather than
  B-1) is written in that spelling. A key still past one sharp or flat
  after the step, or whose fifths is not a whole number, is left out
  with the warning, as before; every file whose keys a chart can write
  imports exactly as before.

## [0.12.3] - 2026-12-11

### Fixed

- **In a file Dorico wrote, a To Coda or Fine at the start of the bar
  after a `:|` no longer plays one bar late.** 0.12.0 moved a jump
  written at a measure's start to the end of the measure before, except
  after a measure that closes a repeat, where it stayed on its own bar
  and acted after it: `| C |`, `|: D :|`, a To Coda on `E`, `F`,
  D.S. al Coda came back playing C D D E F, C D **E**, then the coda. A
  To Coda or Fine does nothing until the jump, and after the jump a
  repeat plays once, so it now moves there too and the chart plays C D D
  E F, C D, then the coda. Its bold words are no longer read as a section
  heading (`## To Coda`).
- **In a file Dorico wrote, a D.S. or D.C. at the start of the bar after a
  `:|` is taken once the repeat has played, not a bar late.** Dorico
  writes its own D.S. al Coda at the start of the coda's first bar; when
  the section before the coda ends in a repeat, `| Segno | C | To Coda |`,
  `| D |`, `|: E :|`, then the coda `F` came back playing C D E E **F**,
  C, F: the coda's bar once before the jump. It now plays C D E E, C, F.
  Moved onto the repeat's last bar the jump would be taken on the first
  pass, so the chart writes it on a bar line of its own after the repeat,
  before the next heading:

  ```
  | E | x2
  | D.S. al Coda |

  ## Coda
  | Coda | F |
  ```

  A To Coda or Fine at the start of a second ending is likewise taken on
  entering that ending (`|2 To Coda | F |`), where it too played a bar
  late. The jump's bold words are no longer read as a heading or a text
  line. A section the jump follows keeps its own repeat marks (`|: … :|`,
  not `## Verse x2`) and is written out, not as a replay, since the
  jump's bar line is part of it.
  The `<sound>` is what plays, so the jump's words go where it goes even
  when they were drawn later in the bar. As after a plain bar since
  0.12.0, the words name the jump: where they disagree with the file's
  marks ("D.S. al Coda" in a file with no To Coda, a plain "D.C." in a
  file with a Fine) the chart follows the words, and a jump barmark
  cannot place is left out with a warning; before, such words after a
  `:|` were read as a heading and the jump came from the `<sound>` alone.

  Not yet right:
  - a To Coda or Fine on the bar that carries the segno, or at the start
    of bar 1 under a D.C., still acts a bar late (after the jump, play
    arrives at the sign, not through the bar line before it);
  - a To Coda or Fine at the start of a first ending is moved onto the
    repeat's last bar before the endings, as since 0.12.0, and is taken
    after the jump;
  - a D.S. to a segno inside a first ending comes back as an error
    ("importer bug: written bar N never plays") and a chart that stops
    at the jump, as it already did when the D.S. was written after the
    notes.
- **The export of a To Coda or Fine that leads an ending's bar line
  (`|2 To Coda | F |`) plays as the chart does.** barmark takes such a
  mark on entering that ending. The file held it on the measure written
  before, which for a second ending is the first ending's last measure,
  never reached after the jump: `|: Segno | C |`, `|1 D :|`,
  `|2 To Coda | E |`, `| F | D.S. al Coda |`, then the coda, exported and
  played, went C D C E F, C **E F**, coda. A mark leading a first ending
  was wrong the other way: the file took it after the jump, where barmark,
  playing only the last ending then, never does. A chart with a To Coda
  or Fine leading an ending's bar line is now exported in play order, as
  a chart with a jump after a repeat's bar line already is. That includes
  some a file could have held as written (a mark play never reaches, or
  one leading a middle ending): those played right before and still do,
  without their repeat signs.
- **A huge alteration no longer writes millions of sharps.** A 614-byte
  file with `<root-alter>100000000</root-alter>` took 9 seconds and
  3.8 GB to import, its chart 100 MB of `#`; a `<bass-alter>`,
  `<degree-alter>`, a note's `<alter>`, a `<key>`'s `<fifths>` or a
  `<transpose>` whose `<diatonic>` disagrees with its `<chromatic>` did
  the same. The rule is on the sounding (concert) alteration, after a
  transposing part's `<transpose>`: up to three sharps or flats (MusicXML's
  own accidentals stop at the triple sharp) a name reads as before. Past
  three, a chord symbol is `?` and its name is lost: the words beside it
  are the file's own kind text alone (`"m7" ?`), or nothing; a bass past
  three makes the whole chord `?`; and a note is spelled by its sound
  (`{E4}` for a C with four sharps). So in a B-flat part a written C
  triple flat, which sounds as B with four flats, comes back as `?` and
  `{G3}` where it was `"Bbbbb" ?` and `{Bbbbb3}`.
- **A key whose tonic a chart can't write is left out, with a warning,
  never an importer bug.** `key:` takes one sharp or flat on its tonic,
  so a major key is writable from `<fifths>` -8 (F flat) to 12 (B sharp),
  a minor key from -11 to 9, and the other modes as far from their
  relative major. Past that the import ended in an "importer bug" with no
  chart, and so did a realistic file: an alto sax part written in G-flat
  major, B double flat at concert pitch. Such a key is now not written,
  the key before it stays, and when it is the key the chart would have
  written (the first part with a key at that measure, among the parts
  imported) the import warns "keys whose tonic a chart can't write left
  out" with its measures. A key left out behind another part's key, which
  the chart writes anyway, gives no warning. Writable keys read as
  before; no key is respelled.
- **A note outside the octaves a chart writes is left out, with a
  warning.** A note set takes octaves 0 to 8, so `<octave>9</octave>`,
  `<octave>-1</octave>`, or an `<alter>` that carries a note past them,
  ended in an "importer bug" with no chart. Such a note is now left out
  where the notes are written ("notes outside the octaves a chart writes
  (0 to 8) left out"), the rest of its chord kept; a line of notes that
  loses every note of an attack has a rest (`--`) there, and a bar the
  import writes as its chords alone stays as it was. The octave is judged
  as the note is spelled, so `Cb9`, which sounds as B8, is left out.
- **A huge `<staff>` or `<staves>` number no longer makes a line for every
  staff it skips.** `<staff>10000000</staff>` took 2.5 seconds and 3.3 GB
  to import, and 100,000,000 ran out of memory. A part with more lines
  than barmark keeps is read as its first line or the line that sings, so
  the import now makes only the lines that have notes; the chart is the
  same as before.
- **A text line in each of many parts imports in time proportional to
  the parts.** Each text line was checked against the whole list of
  parts, so 600 parts with one line each (300 KB) took 5.5 seconds and
  1,900 (1 MB) took 46; a line that starts with a part's label and a bar
  line (`P7 | hello`) the same. They take 0.5 and 1.4 seconds, and the
  chart is the same.
- **A text line that reads as a `part:` line is escaped.** Words such as
  `part: X = Y` in a score of named parts, `part: Gtr = Z` with a label
  already taken, or `part:` alone, were written as they read and ended in
  an "importer bug". They are now written as text (`\part: X = Y`).
- **Many named verses import in time proportional to their count.** Each
  new `<lyric name="…">` looked for a free verse number from 1, so a note
  with 30,000 named verses (1.3 MB) took 4.7 seconds and 100,000 took 70.
  The search now starts where the last one stopped: 1.1 and 3 seconds.
  The verses are numbered as before.

### Changed

- **An ending numbered past 999 loses those numbers, with a warning.**
  `<ending number="1-10000000">` took 2 seconds and 1.5 GB and ended in
  an "importer bug" (a call stack overflow); 100,000,000 ran out of
  memory. A chart numbers a pass with at most three digits, so an ending
  now keeps its numbers up to 999, each once, and the import warns
  "ending numbers past 999 left out". Endings up to 999 read as before.
  A number written twice in one ending is read once: `number="2,2,2"`
  is ending 2, where the import wrote the repeat out in played order.

## [0.12.2] - 2026-12-10

### Changed

- **A chart of several parts exports many times faster: its text is
  read once.** The export read the whole chart again for every part and
  every named line, so the time grew with the square of the parts. A
  15-part, 500-bar big-band chart (100 KB) took 8 to 9 seconds and now
  takes under one; a piano and voice chart of 250 bars went from 0.3 to
  0.14 seconds. The MusicXML written is byte for byte the same.
  Requires `barmark` 0.30.0 (`readChart`).
- **The known limit of 0.12.1 is gone.** A chart of 1,500 parts and one
  bar of 4,000 notes took 30 to 40 seconds and up to 720 MB to be
  accepted or refused; it now takes 0.2 to 1.5 seconds and 160 MB.
  3,000 one-bar parts took 24 seconds and take 0.6.
- **`exportMusicXml(chart, { part })` extracts only that part**, where
  it extracted every part and kept one.

## [0.12.1] - 2026-12-10

### Fixed

- **A chart of a few kilobytes can no longer make the export write
  hundreds of megabytes.** The limit on what the export writes again
  counted a slot as one whatever it wrote, and never counted a bar copied
  by `%`, a bar every part plays or the notes a hold carries on: a note
  set of 1,000 pitches played 500 times in play order wrote 62 MB, the
  same bar copied by 5,000 `%` 620 MB, 1,000 `C13` chords played 999
  times 478 MB in 55 seconds (Vercel's Security Review), and one bar of
  5,000 notes that 200 parts all play 124 MB. It now counts what is
  written beyond what the chart writes once: every note (each pitch of a
  note set or voicing, in each value it is written in), every beat, and
  words, syllables, headings and rehearsal marks by their length, in the
  bars written again, in every bar a `%` copies and in a bar every part
  plays, for every part but the first to write it; the notes a hold
  carries on, even in a bar written once; and a lyric staff's syllables
  and breaths, every verse's, and its rhythm by
  its values. The limit is now 250,000 (README, "Limits"): at it an export
  takes about 2 seconds and 450 MB under Bun (380 MB under Node), and the
  chart's own bars written once come on top, growing with the chart's
  length (10,000 bare bars of 32/2, a 41 KB chart: about 60 MB, 3 seconds
  and 370 MB more). The part that would cross the limit is refused before
  it is built; in a chart of parts, the parts before it are built first,
  within the limit. A chart past it
  is refused with `tooLarge` and the diagnostic "the chart would write
  more than 250,000 notes, words and syllables in MusicXML beyond what it
  writes once (bars its repeats, replays and jumps write out, bars a %
  copies, bars every part plays, notes a hold carries on): play, copy or
  hold its busiest bars less, or export one part". Every chart within the
  limit exports exactly as before; the examples count at most 912.
- **The export no longer throws on a chart too large to write.** One bar
  and 130,000 text lines overflowed Node's stack (`RangeError: Maximum call
  stack size exceeded`, on the version before this too), and a chart of
  1,400 bars of 32/2 under two long lyric rows, written once, ran past the
  longest string JavaScript holds (`RangeError: Invalid string length`,
  after 18 seconds and a gigabyte). The text lines are now gathered without
  the stack, and a `RangeError` while writing is answered with `tooLarge`
  and the diagnostic "the chart is too large to write as MusicXML: export
  one part, or split the chart".
- **A lyric staff of many verses over a row of many onsets no longer takes
  verses times onsets to read** (Vercel's Security Review, finding 61): a
  1 MB chart of 10,000 verses over a row of 300,000 breaths is refused in
  about a second (0.7 s under Bun, 1.1 s under Node), where its rhythm
  alone was three billion lookups. Each syllable and breath a lyric staff
  reads is now charged too: 2,000 verses under a bar played 9,990 times
  (a 39 KB chart) took 17.5 seconds to be written and is now refused in
  about one.

## [0.12.0] - 2026-12-09

### Fixed

- **In a file Dorico wrote, a To Coda or D.S. no longer plays one bar
  late.** Dorico writes these at the start of the measure after the jump,
  before any note, meaning "jump before this measure plays"; the import
  made them act at the end of that measure, so the chart played it once
  more (When the Saints, exported from Dorico, played 74 bars instead of
  72). A jump Dorico writes at a measure's start (a D.S., D.C., To Coda
  or Fine `<sound>`, with the words beside it that spell it) now acts at
  the end of the measure before, and Dorico's bold "To Coda" is no longer
  read as a section heading. This applies to Dorico's files only: every
  other program's file is read as before. A chord symbol before the mark
  exempts it, as do a mark in the first measure and one after a measure
  that closes a repeat.

- **A short chart can no longer make the export build millions of
  events.** One dense bar under a large repeat, in a chart MusicXML can't
  hold as written (a jump, a repeat holding a repeat, a replay), was
  written out once per play, events and all, before `maxLength` was ever
  consulted: about 40 KB of chart asked for 100 million events (Vercel's
  Security Review, PR #435; reachable on 0.11.0 too, through a jump after
  a repeat, a repeat holding a repeat, or replays). The bars written out
  again are now counted first, slots, words and syllables, over every part
  and line, and past 1,000,000 the export refuses with `tooLarge` and a
  diagnostic saying what to do (README, "Limits"). No chart that exported
  before within that changes.

- **A `%` no pass plays, written just after a replay heading**, was
  exported as a copy of the replay's last bar. It now copies the bar
  written before it on the page, as the parser reads a `%` (grammar 2.3).
- **The import's self-check no longer reports "never plays" wrongly**
  (an "importer bug" error) in two cases: a file whose play order runs
  past the length the import writes out (a repeat played a hundred
  times), where it now walks the file as far as barmark plays a chart
  (10,000 bars) to find which bars it reaches, so the check stays exact;
  and a file from another program whose
  segno, coda and jumps sit in a part other than the first. The import
  now reads the play order with the jump marks of every part, as the
  chart it writes does, so a file written out in played order also
  follows jumps that only a later part carries.
- **A Segno or Coda with no bar between it and a To Coda or Fine**
  (`| Segno | To Coda |` on a line of its own, or at a line's end) was
  exported with the two in the wrong order, the sign on the next measure
  and the To Coda on the last; the import then dropped them, and a bar
  played that barmark never plays. So was a D.S. straight after its
  Segno with a Fine, To Coda or repeat after it, and a To Coda, Fine or
  jump before the first bar that play comes back to. Such a chart is now
  exported in play order, as other jumps MusicXML can't hold are. A jump
  after a Coda, a D.C. after a Segno, and a D.S. after its Segno that
  changes nothing keep their signs, as before.

## [0.11.0] - 2026-12-02

### Changed

- **Text lines are written once, in the top part.** A text line after a
  heading or at a section's foot was a direction in every part, so an
  engraver showed it once per staff; it is now the score's, like the
  description, headings and jumps (the owner's decision, 2026-12-02). A
  part exported alone (`part`) still writes them, and words on a bar
  stay with their part. The import reads both layouts.
- **The import keeps the `part:` lines** whenever the file has two or
  more parts, or one part whose instrument barmark knows, though every
  bar is tutti (the owner's decision, 2026-12-02). Six guitars playing
  the same chords came back as one bare line, and a lone piano lost its
  name and instrument. A part with no chord symbols from another program
  is still left out, with its warning, and is not named. A one-staff
  part whose instrument its name alone gives (Morning Song's "Piano",
  an "Electric Guitar") comes back without `instrument:`, so it exports
  again on the same staves with the same sound; declared, a piano on one
  staff came back `instrument: piano` and exported on two.
- **A keyboard named but not declared, written on one line, is now drawn
  on one staff** (the owner's decision, 2026-12-02). A part whose name
  makes it a keyboard ("Piano"), with no `instrument:` and one line, was
  a grand staff and is now one staff, its clef chosen by its bars: Morning
  Song's piano is drawn so in the score (`@barmark/score`) and in
  `barmark render --score`. `instrument: piano` on the `part:` line gives
  the grand staff, as does writing the hands as two or more lines. A keyboard that writes its hands as lines is
  marked `<?barmark lines?>` on its first measure, and the import keeps
  the hands apart even where the left hand's rhythm fits the right's
  (`Pno.RH | G{B3 D4 G4} |`, `Pno.LH | {G2} |` came back as one line,
  `G{G2 B3 D4 G4}`). Other programs ignore the mark; their files read as
  before.
- **A melody beside a part's chords comes back as its own line** (the
  owner's decision, 2026-12-02). A one-staff part writing a bare line of
  chords and a melody line (`Fl | C | G |`, `Fl.Mel | {C5} {D5} {E5}
  {F5} | {G5} |`) is marked `<?barmark melody?>`, and the import reads it
  as it reads a singing part, words or none: the chords on the bare line,
  the notes on `Mel`. Unmarked, it came back as the chords voiced with
  the melody's notes (`| C{C5} {D5} {E5} {F5} | G{G5} |`). The melody
  line comes back named `Mel`, whatever it was called.

### Known limits

- **A part's line names don't survive the round trip**, and the export
  doesn't warn: the file doesn't carry them, so a melody line beside the
  chords comes back `Mel` (`Fl.Tune` as `Fl.Mel`), a keyboard's staves
  `RH` and `LH`, and other lines by number (`Fl.Hi` and `Fl.Lo` as
  `Fl.1` and `Fl.2`). The README says so.

## [0.10.2] - 2026-12-02

### Fixed

- **A `%` in a bar no pass plays** is written as the bar before it, its
  one-bar meter too (grammar 2.3), where it was an empty `<measure/>`
  that came back as a bar of rest: `| F | % |` in a section after a
  `D.C. al Fine` now comes back `| F | % |`. Known limit: where a replay
  heading that plays stands between the two, the unplayed `%` is
  written as the replay's last bar, not as the bar written before it.
- **The import's self-check no longer reports a bar the file never
  plays** as an importer bug ("written bar 3 (measure 3) never plays"):
  bars after a `D.C. al Fine`, or between a To Coda's jump and the Coda,
  that no pass plays in the file need not play in the chart either.
- **A file naming thousands of signs that are not there imports in
  linear time.** The play order now reads each measure's marks once and
  finds a jump's sign by lookup, where each jump searched every mark of
  the part again.
- **`--part` keeps the text lines of barmark's own file.** A part
  imported alone lost the chart's description, which the export writes
  in the top part only; the top part's text lines are the score's, and
  now come in whichever part is chosen (its words on bars still don't).
- **A jump back into an earlier section keeps its heading** when the
  import writes the bars out in played order: the D.S. return's bars
  came back under the section the jump was in (`## Chorus`, `| F | Am |`
  for `## Intro`'s Am), and now come back under the heading written
  over them (`## Intro`, `| Am |`). The same holds for a repeat that
  returns across a heading and for a skip forward into the middle of a
  section. Bars before the first heading still can't be named again,
  and a later section of the same name may now be written out in full
  where it was a bare replay heading: it plays the same.

## [0.10.1] - 2026-12-02

### Changed

- The package's npm homepage is its page on barmark.dev,
  <https://www.barmark.dev/packages/musicxml>, which shows this README at the
  version the site installs.
- README: says Barmark for the project and links it to
  <https://www.barmark.dev>; opens with Install and a first example.

## [0.10.0] - 2026-12-01

### Changed

- **A measure's `text` is its bar's number on the page**, the number the
  bar grid shows (barmark's grammar A.7). A replayed section, written out
  in full, counts as its section written again: its measures go on from
  the count, and so does every bar after it. In a chart with `## Verse`
  (4 bars), `## Chorus` (4), a bare `## Verse` and `## Outro` (2), the
  measures' `text` runs 1 to 14, where it ran 1 to 8, 1 to 4 again and 9
  to 10. Passes written out again keep their bars' numbers, as before: a
  repeat written out (a section's `x N` holding repeats, a repeat inside
  a replay, a replay's own `x N`) and a chart written out in play order
  after a jump show a bar's number once per pass. A chart with no replay
  exports exactly as before, and the import reads the export back as
  before.
- **Requires `barmark` 0.27.0**, for the headings' `pageShift`.
- **`fast-xml-parser` 5.12.1** (was 5.12.0), the XML reader behind the
  import. The dependency is pinned exactly, so this is the version an
  install gets.

## [0.9.5] - 2026-11-30

### Changed

- **Works with any `barmark` 0.x from 0.26.0.** The dependency was a
  caret range, which in 0.x stops at the next minor, so every `barmark`
  minor needed a release of this package before the two could be
  installed together as one copy. It is now `>=0.26.0 <1.0.0`. Nothing
  else changes.

## [0.9.4] - 2026-11-29

### Changed

- **Requires `barmark` 0.26.0**, whose minor release a caret range
  would not reach.

## [0.9.3] - 2026-11-19

### Changed

- **Requires `barmark` 0.25.0**, whose minor release a caret range
  would not reach.

## [0.9.2] - 2026-11-14

### Changed

- **Requires `barmark` 0.24.0**, whose minor release a caret range
  would not reach.
- **A harmony with an added flat sixth imports as `(b6)`**, where it
  imported as `(b13)`: a `<degree>` of 6 with alter -1 and type `add`
  reads `F#m(b6)`. A flat thirteenth (`<degree>` 13, alter -1) still reads
  `(b13)`. The export writes degree 6 for `(b6)` (`F#m(b6)` is `minor` with
  one degree), and `Cadd13` and `CΔ9` export and import as their canonical
  `C(13)` and `Cmaj9`. A `major-sixth` harmony with an added flat sixth
  imports as `C(b6,6)` (it was `C6(b13)`: the same two sounds).

## [0.9.1] - 2026-11-12

### Fixed

- **Only 6/8, 9/8 and 12/8 beat in dotted quarters** (barmark's grammar
  2.1). The export treated every meter with a top number above 3 that
  divides by 3 and a bottom number of 8 or more as compound, so 15/8,
  6/16 and 12/16 got a dotted `<beat-unit>` and a `<sound tempo>` three
  times too fast, and re-imported at three times their tempo. The
  meter's beat now comes from barmark's `beatsOf`, as the import's
  already did: `time: 15/8, tempo: 120` writes an eighth at 120 and
  `<sound tempo="60"/>`.

## [0.9.0] - 2026-11-10

### Added

- **An ending across lines exports as one ending** (barmark's grammar
  5.1). Its `<ending type="start">` goes on its first line's first
  measure and its `stop` (or the last ending's `discontinue`) on its last
  line's last measure, the backward repeat's `times` counts every ending,
  and a repeat written out in play order (a line with `x N` inside it)
  plays every line of each ending.

### Changed

- **Requires `barmark` 0.23.0** (an ending may continue onto the lines
  after it, grammar 5.1), whose minor release a caret range would not
  reach.

## [0.8.0] - 2026-11-09

### Added

- **`maxLength`: a budget for the MusicXML written.** `exportMusicXml(text,
  { maxLength })` charges each measure as it is written and stops at the
  first one past the limit, answering `{ ok: false, tooLarge: true }` with
  a diagnostic ("the MusicXML would be longer than N characters"); it never
  builds more than the limit, and never throws. A short chart whose repeats
  are written out can otherwise write gigabytes. Unset, nothing changes.

### Changed

- **Requires `barmark` 0.22.0** (a pickup is bar 0, `ChartParse.pickup`),
  whose minor release a caret range would not reach.
- **Measure numbers follow barmark's numbers; a pickup is measure 0, text
  0.** barmark 0.22 numbers a chart's pickup bar 0 (grammar 2.4: the
  first written bar, in a one-bar meter shorter, by value, than the meter
  in force at the next written bar, which is not itself short). The
  export reads the parser's answer (`ChartParse.pickup`) instead of
  deciding on its own, and each measure's `text` is the bar's `written`
  number: the pickup is `number="0" text="0"` (it was `text="1"`), the
  bar after it `number="1" text="1"`. A pickup into a `time:` line
  (`| [1/4] D |` then `time: 3/4`) shows the 3/4 it leads into, not the
  4/4 before it. A pickup whose length a reader of an implicit
  measure would count another way (`[1/4]` in 6/8 reads back `[2/8]`) is
  measure 0 without `implicit`, keeping its own time signature. Lyric
  rows under the bars stay on their measures.

### Fixed

- **A chart that is only one short bar is not a pickup.** `| [1/4] G |`
  exported a lone measure 0, `implicit`; it is now measure 1 in its own
  1/4.
- **The import's self-check is quiet on a score that opens with a
  pickup.** With barmark 0.22's numbers, importing MuseScore's or
  Dorico's pickup scores reported "importer bug: bar 0 plays, but the
  importer wrote …" and every bar one off, because the self-check
  numbered the importer's bars from 1; it now counts them from the
  parser's first number.
- **A crowded bar exports in linear time.** A bar with thousands of
  syllables, notes or words, inside repeats written out many times, took
  time quadratic in what the bar holds: each onset scanned the bar's whole
  lyric row or syllable list, each slot the bar's words, each value the
  bar's beams and each event a bare line's marks. A 3 KB chart (a
  thousand-syllable lyric row played a thousand times) took about 40
  seconds of the scans alone. Each is now one indexed lookup, and a bar
  line played thousands of times no longer copies its list of passes
  each time. The MusicXML written is unchanged.

## [0.7.2] - 2026-11-09

### Fixed

- **A chord's degrees are not printed when its kind text already spells
  them.** `<kind text="7sus4">` with an added 7, or `text="5(7)"` with a
  subtracted 3, now writes each such `<degree>` with `print-object="no"`,
  so a program that prints the text and then the degrees no longer shows
  `D7sus4(7)` or `G5(7)(no3)`. The degrees are still written, so the
  chord means the same notes to a program that reads kind and degrees
  (and to the import). A kind text that does not name the whole chord
  leaves its degrees printed.
- **A keyboard's lower staff is not drawn in slashes.** A two-staff part
  no longer writes `<measure-style number="1"><slash>`: Verovio applied it
  to both staves and drew the lower staff's whole-bar rest as slashes. Its
  slash notes already carry slash noteheads and no stems.
- **No part inherits the slash style of the part before it.** A part
  after one that left slash style on, and that doesn't start in slashes
  itself, now writes `<slash type="stop"/>` in its first measure (a
  slash-free chart writes no slash element): Verovio carries slash style
  from one part to the next,
  and drew a bass's opening whole-bar rest, after a slashed guitar, as
  four slashes.
- **A pickup is written as a pickup.** A first bar in a one-bar meter
  shorter than the `time:` meter, followed by a bar in that meter
  (`time: 3/4` then `| [1/4] C | D |`), is now measure 0 with
  `implicit="yes"`, under the running time signature, as MuseScore writes
  one; the measures after it are numbered from 1. It used to be measure 1
  with a `<time>` of 1/4 and then the running meter, so Verovio and Dorico
  printed a 1/4 time signature and counted the pickup as bar 1. A first
  bar MusicXML's pickup can't say keeps its own time signature: one whose
  length would read back as another meter in the running meter's beat
  (`[1/4]` in 6/8 reads `[2/8]`), and one followed by another one-bar
  meter (`| [2/4] G | % |`). The import reads either shape back as the
  same pickup.
- **Every lone word "a" in chart text survives Dorico.** A heading's,
  text line's or description's word "a" anywhere, not only at the start,
  is now held to the next word by a no-break space: Dorico read
  Shenandoah's "every note a quarter." as "every note  quarter.", taking
  the "a" for the one in "a tempo". barmark's own "a tempo" stays plain.
- **A part named for an acoustic guitar is one.** A part whose name holds
  "guitar" was always guessed an electric guitar (MIDI program 28), so
  Shenandoah's "Acoustic Guitar" was exported as "Electric Guitar". A
  guitar named acoustic is now barmark's listed acoustic guitar
  (`instrument-name` "Acoustic guitar", program 26), as if `instrument:
  acoustic guitar` named it; `@barmark/midi` takes the same program from
  the same table.
- **The description is written once.** The text before a chart's first
  heading (Shenandoah's description) is now a direction in the top part
  only, like the score's marks, not in every part, where every engraver
  showed it once per part. A part exported alone (`part`) still writes it.
- **A repeat's `×N` stands over the bar it ends.** The count (and "repeat
  as needed") was a direction after the bar's last note, at its closing
  barline, so Verovio and Dorico both drew Peaceful Dreams' `×5` over the
  next bar. It now carries an `<offset>` back to the bar's last beat.

## [0.7.1] - 2026-11-08

### Fixed

- **A tempo on a one-bar meter counts the `time:` meter's beat**
  (Kevin's decision, 2026-11-08, grammar 2.4). `time: 6/8, tempo: 60`
  then a `[2/8]` pickup wrote its metronome as an eighth = 60 and its
  `<sound tempo>` as 30; it is now a dotted quarter = 60 and 90, so the
  pickup plays at the speed of the 6/8 bars and imports back as
  `tempo: 60` (it read back as 20). The same holds for a rit.'s target
  and an `a tempo` on such a bar. A bar no pass plays after a one-bar
  meter is now in the running meter, as written, not the one-bar
  meter's (and so is its tempo). Needs barmark 0.21.0 (`PlayedBar.time`).

## [0.7.0] - 2026-11-08

### Changed

- **Requires `barmark` 0.20.0**, whose minor release a caret range
  would not reach.
- **barmark's two new direction rules reach the export** (grammar 5.2
  and 6, Kevin's decisions of 2026-11-08). A chart whose `al Coda` goes
  on at a `Coda` with no bar after it (none written later, and no later
  replay heading) is now an error, so the export refuses it rather than drop
  the coda sign, which had no measure to go on. And an elided replay that
  a `Fine` or `To Coda` stops early, after the jump, plays up to the stop:
  `## Intro ->` replaying `| E7 | Fine |` after a `D.S. al Fine` now
  exports and round-trips playing E7, as barmark plays it.

## [0.6.4] - 2026-11-07

### Fixed

- **A repeat inside a repeat exports in play order.** `|: D | x2` then
  `| A :|` plays D D A twice, but the export wrote the line's `x2` and
  the outer `:|` as two backward repeats, which MusicXML can't nest: the
  import played it as four bars, MuseScore as five. A `|: … :|` that
  holds a bar line's `x N` (its endings included) is now written out as
  it plays, as a repeated section holding repeats already was; repeats
  with none inside keep their repeat bar lines.
- **A jump through a replay that repeats, or that holds the Fine or To
  Coda, plays as barmark plays it.** A replay is written out as it plays,
  so after a D.C. or D.S. its written-out passes played again where
  barmark plays every repeat once, and its Fine or To Coda, which a
  replay's measures don't carry, was never reached. Such a chart is now
  exported in play order, as one whose repeated section is written out
  already was. So is one with a replay that repeats at all: after the
  jump it plays one pass, and its `->` cuts from that pass.
- **A jump written after a repeat plays after its passes.** `|: A | B :|`
  then `| D.C. |` went out with the D.C. on the repeat's last measure,
  where MuseScore 4.7 (and the import) take it on the first pass: the
  file played A B, then the D.C., where barmark plays the repeat first.
  MusicXML can't say "after the passes" there, so such a chart is now
  exported in play order. A jump written inside the repeat
  (`|: A | B | D.C. :|`), which barmark takes on the first pass, keeps
  its marks.
  Known limit, for every chart written in play order (by the export or
  the import's fallback): bars before the first heading that a jump plays
  again come back under the heading before them, since barmark can't
  write the unnamed section mid-chart. They play the same bars.
- **`|:` and `:|` on a bar line with no bar export.** A bar line of
  directions or `...` alone (`| ... :|`, `|: Segno |`) lost its repeat
  mark, so the file played the repeat from the wrong bar or not at all.
  The `:|` now closes the repeat on the bar before it, the `|:` opens it
  on the bar after.
- **Text lines of bars no pass plays survive the round trip.** A chart
  written in play order (by the export, or by the import's fallback) left
  out the bars after a Fine or To Coda that never play, and the text
  lines among them or after them went too. They now come after the bar
  played last before them in written order, so text written later stays
  later.
- **A text line written twice imports twice.** The import read each
  text line once, to read once the lines the export writes in every
  part, so two lines alike in a row came back as one. It now keeps as
  many as one part writes.

## [0.6.3] - 2026-11-07

### Changed

- The npm description and the README's opening now name the import
  (MusicXML and `.mxl` to a chart) beside the export, with `mxl`,
  `import` and `export` keywords.

### Fixed

- **Dorico's section names import as headings.** The import took only
  bold words above a bar's start as a heading; Dorico writes system text
  with no `font-weight`, so `Intro` and `Verse` came in as quoted words.
  On the first part of another program's file, plain (not italic) words
  above a bar's start are a heading too when they name a section: Intro,
  Verse, Pre-Chorus, Chorus, Bridge, Solo, Interlude, Break, Tag, Outro,
  Ending, Refrain or Instrumental, perhaps numbered or lettered
  (`Verse 2`, `Chorus B`), in any case, with a trailing `:` or `.` left
  out of the heading (`Verse 1:`). `Coda` stays the coda sign's
  direction; bold words are headings as before, and barmark's own files
  are read as before.
- **Dorico's placeholder project info is left out.** Dorico fills empty
  project info with greyed `Project Composer` and `Project Copyright`
  page credits, which came in as `composer:` and `copyright:` lines. In a
  file whose `<software>` is Dorico, those, `Project Lyricist`,
  `Project Arranger` and a `Project Title` title are dropped.
- **A comping part's slashes in a voice of their own stay its rhythm.**
  Dorico writes a guitar's slashes in voice 2 and a voiced bar in voice 1,
  each silent (a `<forward>`) where the other plays, and the import gave
  two lines (`ElGtr.1`, `ElGtr.2`). On one staff, a voice of slashes and
  rests alone whose slashes sound only where the other voice is silent (a
  `<forward>` or a rest) is now read as that voice's rhythm, on one line:
  `| F#m7(b5) / B7{B2 D#3 A3 B3 F#4} -- |`. A rest with the other voice's
  notes or slashes in it is a gap and is dropped, so MuseScore's shape,
  explicit rests in both voices, folds too. Slashes that sound with the
  other voice's notes still make a line of their own.
- **A half-diminished chord imports as `m7(b5)`, not `dim(7)`.** Dorico
  writes `<kind text="m7">half-diminished</kind>` with no `<degree>`; the
  shown `m7` isn't the chord, so its meaning names it. A kind with a
  Harte shorthand of exactly its notes and no `<degree>`
  (half-diminished, diminished-seventh, major-minor and the like) is now
  named by that shorthand (`hdim7` is `m7(b5)`, the grammar's name for
  `ø`), not by its interval list.

## [0.6.2] - 2026-11-07

### Changed

- **Requires `barmark` 0.19.0**, whose minor release a caret range
  would not reach. No export or import change.

## [0.6.1] - 2026-11-07

### Changed

- **Requires `barmark` 0.18.0.**

### Fixed

- **Text lines keep their place through export and import** (issue
  #173). Text before the first heading (such as a `title:` line) came
  back inside the first section, text at a section's foot came back in
  the next section, and text after the last bar came back mid-line, before
  that bar. The export now writes text before a heading ahead of the
  heading's direction, and text at a section's foot or after the last bar
  below that bar, after its notes; the import reads words below the staff
  written before a bold heading as text before it (in the export's own
  files; another program's direction order isn't read as placement), and
  words below after a measure's notes as text after its bar. Text at the foot of a section
  whose passes are written out no longer moves to the section's first bar.
- **Many words in one measure import in linear time.** Words above the
  staff each looked through the whole measure for a `<swing>`, so a file
  with 50,000 words in a bar took minutes; a measure's swing, and the
  text lines ahead of its heading, are now worked out once.

## [0.6.0] - 2026-11-07

Needs `barmark` 0.17.0.

### Added

- **Import: melodies and verses** (barmark's grammar 4.3 and 7.7). A
  part that sings (lyrics, or a `voice.*` instrument sound) comes in as a
  lead sheet: chords on its bare line, the melody with verse 1's
  syllables on `Vox.Mel` (on the bare line when the part has no chords),
  `~` for an elision (`<elision>`, or MuseScore's U+E551 glyph) and `:/`
  for a melisma (`<extend/>`, or a word's first or middle syllable over
  unsung notes, as MuseScore writes one). Later verses are `lyrics N:`
  rows; a section sung again to the same notes with new words is a
  replay heading with its `lyrics:` rows; inside a repeat, verse N stays
  pass N. Each part of a choir keeps its own syllables, the rows being the
  first voice part's. A lyric staff (`<?barmark lyrics?>`, or a one-line
  staff named "Lyrics" with only slashes and words) comes back as lyric
  rows. A rhythm the grammar can't write snaps to the nearest it can,
  with a warning naming the measures. The self-check compares every
  verse's syllables as the chart plays them. Endings that no pass plays
  are now an error rather than an empty chart. Barmark → MusicXML →
  barmark gives a lead sheet back as written.
  Lyrics the import can't place (on a line that doesn't sing, on slash
  notes, a part's later verses with no one to sing them) are a warning
  naming the part and the measures, never dropped silently, and saying
  why: on a line that doesn't sing, on a rest or a tied note, on slash
  notes, or two syllables snapped onto one note. A repeat with
  more stacked verses than passes keeps every verse as a `lyrics N:` row
  and its play count, passing on barmark's "verse N is never sung".
  Lyrics with curly quotes or brackets (`“Ho-`, `[x]`) import cleanly.
  A lyric row's `/` means what barmark reads: where the chart plays a bar
  after a breath (a repeat written out in played order) and nothing is
  held, the row writes `--`, and a bar that only breathes is one `--`. A
  syllable of hyphens alone is no syllable, so it never reads as a breath.
  A lyric row writes its bars on one grid, as many slots a beat as its
  finest bar, so a held syllable keeps its holds (`fear / /` beside
  `grace / that`), except where a hold would sing on a new note or
  follow a breath. A system whose rows sing verse 1 alone writes
  `lyrics:`, however other systems number theirs (an ending's rows stay
  numbered in a chart that numbers its verses). A melody bar playing
  the notes of the bar before it, unsung, is `%` (which copies notes, not
  syllables). A lyric staff's rows stay the voice part's: the chart
  keeps its `part:` lines even where every part plays one tutti line.
  A melisma ends at the held note that carries its own `<lyric>` (our
  `<extend/>` alone, or an extend's `type="stop"`): the unsung note or
  breath after it stays unsung, and a melisma before a repeat's endings
  no longer holds into the first. A word's first or middle syllable holds
  over unsung notes, as MuseScore writes a melisma, only until its verse
  writes such a held note. A lyric row starting with `/` holds on what
  its verse's row before it left held, as barmark reads it, so a verse 2
  melisma held across two systems, or from a repeat's body into the
  second ending that sings it, comes back as written. A melisma holds
  along play order: each ending starts from what the body held, and a
  first ending doesn't hold verse 2, which its pass doesn't sing. With
  nothing held (the verse breathed, or hasn't sung yet) the row's `/` is
  written `--`; where a repeat or ending between the rows leaves it
  unsure what barmark holds, it is `--` too, and a warning names the
  measure.

- **Export: lyrics** (barmark's grammar 4.3 and 7.7). A syllable on a
  note is a `<lyric number="1">` on it, with `syllabic` (single, begin,
  middle or end, from the word's `-`s); `~` writes `<elision>` between
  the syllables on one note; `:/` writes a `<lyric>` of `<extend/>`
  alone on its note, and `<extend type="start"/>` on the syllable it
  holds (which MuseScore keeps), and so does a lyric row's `/` over a
  new note of the melody; a tied note carries its syllable on without a
  mark. A keyboard part's syllables go on the staff that sounds their
  note. A numbered verse is `<lyric number="N">` on the same
  notes: stacked on bars written once, or sung on a repeat's pass N. A
  replay is written out, so its lyric rows go on its own measures. A
  lyric row with no melody under it (no part sings, or the singer writes
  no notes) is a part of its own after the others, "Lyrics": a one-line
  percussion-clef staff of slash notes at the syllables' onsets, held as
  the row holds them, rests where every verse breathes, the syllables on
  the slashes, its instrument at volume 0, and `<?barmark lyrics?>` in
  its first measure so the import can read it back as a lyric row. A
  part exported alone (`part`) leaves it out. Text-line lyrics are words,
  as before.

### Changed

- **Import:** lyrics are no longer text lines under each row, and the
  "lyrics written as text lines" warning is gone; a singing part's melody
  is no longer "left out as a melody". The `lead-sheet` fixture now reads
  `part: Vo = Voice, instrument: voice` with its melody and a `lyrics 2:`
  row.
- **Export:** a part's bare line with its named lines written after it
  (`Vox` over `Vox.Mel`, barmark's amended grammar 7.6) plays with them in
  the same measures. One that writes no notes (chords, `/`, `N.C.`,
  words) is `<harmony>` and its words over the first named line, each
  before the note it falls on (an `<offset>` where none does), with no
  voice of its own: a lead sheet is one voice with chord symbols, a
  piano's hands stay on their staves. One with note sets or voicings is
  the next voice on the upper staff, after the named lines. Where the
  part writes only its bare line, it plays in the first line's place;
  systems without it export as before.

### Fixed

- **Import:** a pickup written as barmark's export writes it (a short
  first bar in its own `<time>`, then the full meter) is a `[1/4]` pickup
  again under `time: 3/4`, not `time: 1/4` then `time: 3/4`; and a pickup
  doesn't count toward a system's four bars.
- **Export:** a lyric row or a `---` line between a repeat's endings no
  longer cuts the repeat's passes short (`times` on the backward
  repeat), as barmark already reads them.
- **Import:** where one labelled system would otherwise run into the
  next (a part stops or enters), a `---` line keeps them apart, instead
  of a text line such as `Gtr tacet` or `Pno enters`. Needs `barmark`
  with `---` (it ends a labelled system).
- **Import:** a melody doubled in thirds (or any two-note melody) in a
  part that writes slashes somewhere is read as a melody, its notes left
  out with the melody warning, instead of as voicings and note sets. In
  another program's file, a bar of a chord part reads as voicings only
  where its attacks land on chord changes or beats; an attack off both
  makes the bar a melody's only when its pitches move from the voicing
  sounding and it isn't a push into the next chord, so re-struck and
  pushed comping keeps its voicings. A melody bar writes its chords
  alone and the warning names it; the part's other bars keep their
  notes.

## [0.5.0] - 2026-11-06

### Added

- **Import:** `importMusicXml(xml, { part? })` reads a MusicXML
  `score-partwise` file (MuseScore, Dorico, Sibelius, Finale, or this
  package's own export) back into a canonical barmark chart: the title
  and credits (typed page credits when the file names no creators),
  chord symbols (by meaning, then display text, else `?` with the
  original kept as words, with a warning), keys (modes as written),
  meters and one-bar meters, tempo, rit. and accel., the feel, headings,
  rehearsal marks, words and text lines, repeats (`x N` on a whole line
  or section), endings and jumps, fermatas, lyrics as text lines,
  replayed sections, parts (merged into tutti lines where they agree),
  and a chord part's voicings, note sets and part lines. Where one
  labelled system would otherwise run into the next (a part stops or
  enters), a text line such as `Gtr tacet` or `Pno enters` keeps them
  apart, since the grammar joins consecutive labelled lines. It returns
  `{ text, diagnostics }` and never throws. A diagnostic is `{ severity,
  message, part?, measure?, measures? }`: `measure` is the first measure
  it is about (the file's `number`), and `measures`, when present, every
  measure its message names, so a program needn't read the message.
  Measure numbers longer than 64 characters and part names longer than
  200 are cut with "…". Each kind of loss is one warning per part with
  a count and the first measures (a loss of the whole score, such as a
  meter, is reported once, with no part), and a file that gives nothing
  (bad XML, `score-timewise`, no chord symbols in another
  program's file) returns empty text and an error. A file with no chord
  symbols names the parts that hold notes (and any words that look like
  chord symbols), and `part` (a part's name, abbreviation or id,
  ignoring case and punctuation) imports one of them as note sets;
  beside parts with chords, the parts of notes alone are named in one
  warning. Marks barmark can't write (dynamics and hairpins, slurs and
  ornaments, grace notes, chord diagrams, a capo, pedal, accents,
  fermatas within a bar) are one warning each; those on the notes alone
  aren't reported for a part whose notes are left out anyway.
  `<other-direction>` text is read as words. Chord symbols marked
  `print-object="no"` (hidden in the program's score) are imported like
  any other: they are still the file's harmony. Chord symbols a program
  exported as plain words stay words, with one warning (a lone root
  letter, a common section label, counts only beside fuller symbols).
  Control characters in the file are dropped, so a score can't put
  escape sequences into a chart or a message; numeric character
  references (`&#233;`, `&#x266d;`) are decoded first. The XML is read
  with fixed bounds: at most 100 elements deep, entities expanding to at
  most 100,000 characters, no external entities. The chart it writes is
  parsed and played back against what it meant to write; any difference
  is an `importer bug` error (the first three, then a count). Tested on
  MuseScore 4 files as well as the export's own.
- **`readMxl(bytes)`** unpacks a compressed `.mxl` to its MusicXML text
  with no dependency (`DecompressionStream("deflate-raw")`: Node 20.12
  or later, Bun, browsers), following `META-INF/container.xml`, else the
  first `.musicxml` or `.xml`. It reads UTF-8, or UTF-16 with a
  byte-order mark. It treats the archive as untrusted: at most 1000
  entries, at most 64 MiB unpacked per entry (checked while inflating),
  every offset checked, ZIP64 and encrypted entries refused. A bad
  archive rejects with an `Error` naming the problem.
- **`decodeXmlBytes(bytes)`** turns a MusicXML file's bytes into text
  (UTF-8, or UTF-16 with a byte-order mark), as `readMxl` does inside an
  archive.
- **A note set's marked root survives:** the root of `{D3 E3! G3 B3}`
  (and of a voicing) is written as a `<?barmark root?>` processing
  instruction on its `<note>`, and read back as `!`. Other programs
  ignore it; nothing sounds or looks different.

### Documentation

- **README: "In Dorico"** notes what Dorico's MusicXML import does with
  credits (they go to Flow 1's information, not the project's), chord
  symbols (always global) and repeat counts, and "What it writes" now
  lists credits.

## [0.4.1] - 2026-11-05

### Fixed

- **A score shows its marks once:** headings, rehearsal marks, tempo,
  rit. and accel., the feel, jumps and a repeat's words are written in the
  top part only, so Dorico no longer shows them over every staff, where
  they ran into the part above (a piano's Ped. brackets). They carry
  `system="only-top"` too, for programs that read it. A part exported
  alone with `part` still writes them all.
- **A heading or text line starting with the word "A"** keeps it in
  Dorico, which reads a leading "a" as the article in "a tempo" and drops
  it ("A" vanished, "A section" showed "section"): a no-break space now
  follows that "A". Other programs show the same text.
- **`x ...` plays once** in notation programs, as barmark plays it: the
  repeat writes `times="1"` (none meant twice).
- **A bar no pass plays** (one between `D.C. al Coda` and `Coda`) keeps
  the meter, key, tempo and feel of the bar before it, rather than 4/4 and
  no key, so the bar after it no longer repeats them as changes.
- **A push across the last ending** into the bar after it is written
  early: the last ending plays on, so it isn't a repeat to stay out of.
- **Values shorter than a 128th** are written as 256th, 512th and
  1024th notes, and anything shorter still takes its true length, so the
  bar adds up.

## [0.4.0] - 2026-11-04

Needs `barmark` 0.16.0.

### Added

- **Instruments from the part line** (barmark's grammar 7.3): a part's
  `instrument:` chooses its clef, staves and playback sound over the
  guess from its name. A transposing instrument is written at its pitch:
  a trumpet in Bb a major second up, an alto sax a major sixth, a tenor
  sax a ninth, with the key signature, the notes and the chord symbols'
  roots and basses all written, and a `<transpose>` taking them back. A
  key that would be written past seven sharps or flats is spelled
  enharmonically: an alto sax in B major writes A♭, not G♯. The
  bass's octave transposition is unchanged.
- **Part lines** (barmark's grammar 7.6): a keyboard's first line goes
  on the upper staff and its second on the lower, as written, with no
  split at middle C; a third and fourth line are second voices on those
  staves, stems down. A one-staff part writes its lines as voices 1–4.
  A staff's line that rests a bar gets a whole-bar rest. A keyboard part
  with no lines is split at middle C as before.
- **Pedal marks** (barmark's grammar 2.9): a press writes a pedal start
  with `damper-pedal="yes"` playback, a release a stop, and a press with
  the pedal down a stop then a start; the pedal lifts where the part falls
  tacet and at the chart's end. The marks go under the lower staff of a
  keyboard.
- **Dotted figures** (grammar 2.2): `C._D` writes a dotted eighth and a
  sixteenth, beamed, with no tuplet; `C_D.` the reverse.
- **`clef:`** fixes a part's clef for the whole part, one staff, with no
  clef changes; `alto` writes a C clef on the third line.

## [0.3.0] - 2026-11-04

### Added

- **Rhythm slashes:** a bar where something sounds anew off the beat (a
  push's early note, a group's member, a triplet) shows its rhythm:
  stemmed slash noteheads, with a chord's `/` holds joined to it, outside
  slash style. `| D / / /_G |` is a half tied to a dotted quarter, then
  an eighth. Bars on the beat keep stemless slashes in slash style.
- **Beams:** eighths and shorter beam within a beat, sixteenths on a
  second level (a lone one hooks); in 4/4 a half bar of plain eighths
  beams as one. Rests, longer values and stemless slashes break a beam.
- **Instruments from the part's name**, on whole words in any case: a
  bass (`Bass`, `Bass Guitar`, `Electric Bass`, … but not `Bassoon` or
  `Bass Voice`) is written an octave up in bass clef with a
  `<transpose>`; a guitar has the treble 8vb clef; a keyboard (`Piano`,
  `Keys`, `Organ`, `Rhodes`, `Synth`, …) is on two staves. Each gets a
  `<score-instrument>` and a General MIDI program (Electric Bass 34,
  Electric Guitar 28, Piano 1), so a program picks a sound. Other parts
  are as before.
- **Keyboards on two staves:** treble and bass, notes split at middle C
  (a note set across it splits, an arpeggio moves between staves),
  slashes and chord symbols on the upper staff, a whole-bar rest on
  the lower where it has nothing to play; voice 1 and voice 5, joined by
  `<backup>`.

### Changed

- **Note values follow the meter:** in 4/4 and 2/2 a value never hides
  the middle of the bar unless it starts the bar and fills whole beats;
  a value off the beat in other meters, and a rest off the beat in any,
  is cut at the next beat. `| {C4} {D4} / {E4} |` writes D4 as two tied
  quarters. In 6/8, 9/8 and 12/8 a value shows its whole beats (a dotted
  quarter tied to an eighth), and 12/8 shows its middle. A hold after a
  triplet's note ties on rather than stretching the triplet past its
  beat, and a chord's hold that opens a bar showing its rhythm ties from
  the bar before.
- **Clefs by bars:** a part is bass when most of its bars sit below
  middle C (a bar of slashes counts as treble), not when most of its
  notes do, so one long pedal note no longer makes a chart of slashes
  bass. A run of two bars or more on the other side, or one bar needing
  more than three ledger lines, changes clef for the run; a bar of rests
  inside a run keeps its clef. A slash sits on its staff's middle line.

What every export sounds is unchanged: a test freezes each example's
and each grammar example's sounding notes and chord symbols.

## [0.2.0] - 2026-11-04

### Added

- **Credits** (barmark's grammar 7.5): each `composer:`, `lyricist:` and
  `arranger:` line is a `<creator>` of that type, in that order, and each
  `copyright:` line a `<rights>`, as Dorico's own export writes them. An
  exported part carries the chart's credits. No `<credit>` page text:
  Dorico ignores it on import, and a program that sets credits from
  `<creator>` would print them twice.

### Fixed

- **`/` holds what was sounding** (grammar 2.3), not always a slash. After
  a note set or voicing it lengthens those notes in the same bar
  (`| {G2} / / {G2} |` is a dotted half and a quarter) and
  ties them over a bar line, so a pedal note `| {D2} | / | / |` sounds
  through; after `--` it stays a rest. Only a chord's hold is a slash.
  Before, a held note set exported as chordless slashes and played
  nothing.

## [0.1.2] - 2026-11-04

### Fixed

- **Slash style stops in a bar with a rest:** a part's tacet bars and a
  bar such as `| G -- -- -- |`. Dorico drew beat slashes over the rest
  and hid it, so a tacet piano read as playing.

## [0.1.1] - 2026-11-04

### Fixed

- **Slashes are written one per beat** (dotted quarters in 6/8, 9/8 and
  12/8), not one note per slot. Dorico ends a slash region after the
  last measure that holds a direction or attributes, and showed every
  later bar as a whole-note slash (a hollow diamond). Beat slashes read
  correctly whether or not a program keeps slash style on. Pushes still
  tie across the bar line, and a slot off the beat grid (a third of a
  4/4 bar) keeps its own value.
- **A repeat played 3 or more times also prints "×N"** above its closing
  bar line, as barmark.dev shows it. Dorico ignores `times` on import
  (and doesn't write it on export), so the count was lost there.

## [0.1.0] - 2026-11-04

### Added

- **`exportMusicXml(text, { part?, title? })`:** a barmark chart as
  MusicXML 4.0 (`score-partwise`) that validates against the MusicXML 4.0
  schema and plays in the chart's play order.
- **Parts:** one part per declared part, each exported as `extractPart`
  gives it, with its tacet bars as measure rests.
- **Chords** as `<harmony>` over slash notes, with degrees that spell the
  exact chord and barmark's own spelling as the kind's text; note sets and
  voicings as real notes.
- **Rhythm:** groups as tuplets, pushes as early tied notes, accents and
  hits as articulations.
- **Order:** repeats, endings and jumps as MusicXML repeats and `<sound>`s;
  replays written out; barmark's written bar numbers shown. Where MusicXML
  can't hold a chart as written (a D.S. or D.C. through a repeated section
  that holds repeats), the chart is written in play order; a push that
  would cross a repeat or a jump stays on the beat, marked "push".
- **Directives and text:** key, time, tempo, rit. and accel., feel,
  headings, rehearsal marks, fermatas, words on bars and text lines.
- **Errors:** a chart with errors, or with no bars, returns its
  diagnostics and no XML; characters XML can't hold are left out.

[Unreleased]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.14.1...HEAD
[0.14.1]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.14.0...musicxml-v0.14.1
[0.14.0]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.13.0...musicxml-v0.14.0
[0.13.0]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.12.3...musicxml-v0.13.0
[0.12.3]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.12.2...musicxml-v0.12.3
[0.12.2]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.12.1...musicxml-v0.12.2
[0.12.1]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.12.0...musicxml-v0.12.1
[0.12.0]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.11.0...musicxml-v0.12.0
[0.11.0]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.10.2...musicxml-v0.11.0
[0.10.2]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.10.1...musicxml-v0.10.2
[0.10.1]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.10.0...musicxml-v0.10.1
[0.10.0]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.9.5...musicxml-v0.10.0
[0.9.5]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.9.4...musicxml-v0.9.5
[0.9.4]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.9.3...musicxml-v0.9.4
[0.9.3]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.9.2...musicxml-v0.9.3
[0.9.2]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.9.1...musicxml-v0.9.2
[0.9.1]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.9.0...musicxml-v0.9.1
[0.9.0]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.8.0...musicxml-v0.9.0
[0.8.0]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.7.2...musicxml-v0.8.0
[0.7.2]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.7.1...musicxml-v0.7.2
[0.7.1]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.7.0...musicxml-v0.7.1
[0.7.0]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.6.4...musicxml-v0.7.0
[0.6.4]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.6.3...musicxml-v0.6.4
[0.6.3]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.6.2...musicxml-v0.6.3
[0.6.2]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.6.1...musicxml-v0.6.2
[0.6.1]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.6.0...musicxml-v0.6.1
[0.6.0]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.5.0...musicxml-v0.6.0
[0.5.0]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.4.1...musicxml-v0.5.0
[0.4.1]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.4.0...musicxml-v0.4.1
[0.4.0]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.3.0...musicxml-v0.4.0
[0.3.0]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.2.0...musicxml-v0.3.0
[0.2.0]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.1.2...musicxml-v0.2.0
[0.1.2]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.1.1...musicxml-v0.1.2
[0.1.1]: https://github.com/kevinpeckham/barmark/compare/musicxml-v0.1.0...musicxml-v0.1.1
[0.1.0]: https://github.com/kevinpeckham/barmark/releases/tag/musicxml-v0.1.0
