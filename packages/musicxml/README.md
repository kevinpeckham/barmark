# @barmark/musicxml

Export [Barmark](https://www.barmark.dev) chord charts to MusicXML 4.0, so a
chart opens in MuseScore, Dorico, Sibelius or Finale with the same bars,
chords, repeats, sections and parts, and plays in the chart's play order.
And import the other way: a MusicXML or compressed `.mxl` score from any of
them comes back as a chart (`importMusicXml`, `readMxl`; see [Import](#import)).

## Install

```sh
npm install @barmark/musicxml
```

## Use

```ts
import { exportMusicXml } from "@barmark/musicxml";

const result = exportMusicXml(text); // or exportMusicXml(text, { part: "Gtr" })
if (result.ok) save("chart.musicxml", result.xml);
else console.error(result.diagnostics);
```

Options: `part`, the label of one part to export alone, and `title`, a
title for a chart that has none. `exportMusicXml` never throws. A chart with an error returns
`{ ok: false, diagnostics }` and no XML; otherwise `{ ok: true, xml,
diagnostics }`, where the diagnostics are warnings.

**Limits.** `maxLength` caps the MusicXML written, in characters (unset,
none). Whatever it is set to, the export writes at most 250,000 notes,
words and syllables beyond what it writes once (`MAX_WRITTEN_OUT` in
`budget.ts`), over every part and line: the bars it writes a second time or
more, where MusicXML can't hold the chart's repeats, replays or jumps; the
bars a `%` copies; a bar every part plays (free only in the export's first
part line to write it, paid by every other part and line, a first part's
bare line beside its named lines too); and the notes a hold carries on,
even in a bar written once. Every note counts, each pitch of a note set or
voicing in each value it is written in, as do words, syllables, headings
and rehearsal marks by their length, and a lyric staff each syllable and
breath of every verse it reads and its rhythm by its values. A chart that needs more is refused with `{ ok: false, tooLarge:
true }` and a diagnostic saying to play, copy or hold its busiest bars less
or export one part. The part that would cross the limit is refused before
it is built; in a chart of parts, the parts before it are built and written
first, within the limit. The examples count at most 912 and a 15-part
big-band chart of 500 bars with tutti bars 63,331.

At the limit an export takes about 2 seconds and 450 MB on our machine
under Bun (the standalone `barmark` binary; under Node, 380 MB), and writes
up to 76 MB of MusicXML. The chart's own bars, written once, are not
counted but for their holds, and come on top: what they take grows with
the chart's own length. 10,000 bare bars of 32/2 (a 41 KB chart) take
about 60 MB, 3 seconds and 370 MB more; with a chart at the limit, 115 MB,
4 seconds and 590 MB in all; a 125 KB chart of bars under long lyric rows,
written once, 95 MB, 4.5 seconds and 490 MB. Under Node, a chart too large
to write at all (a string longer than JavaScript holds) is refused with
`tooLarge` and a diagnostic saying to export one part or split the chart.
Bun holds longer strings, so under Bun (the `barmark` binary) such a chart
is written out: a 1.2 MB chart of bars under long lyric rows, written once,
gives 593 MB of MusicXML at about 3 GB. Anyone exporting charts that are
not their own should pass `maxLength`.

Every part is extracted before anything is counted, from one reading of
the chart: 1,500 parts and one bar of 4,000 notes take 0.2 to 1.5 seconds
and about 160 MB, accepted or refused (30 to 40 seconds and up to 720 MB
before 0.12.2, when each part read the text again).

The [`barmark` command](https://www.npmjs.com/package/@barmark/cli) does
the same from a terminal: `barmark export --musicxml chart.md --out
chart.musicxml`.

## Import

```ts
import { decodeXmlBytes, importMusicXml, readMxl } from "@barmark/musicxml";

// bytes: the file's contents (a Uint8Array); UTF-8, or UTF-16 with a byte-order mark
const xml = file.endsWith(".mxl") ? await readMxl(bytes) : decodeXmlBytes(bytes);
const { text: chart, diagnostics } = importMusicXml(xml); // or { part: "Piano" }
```

`importMusicXml` reads a `score-partwise` file into a canonical Barmark
chart: chord symbols, credits, keys, meters, tempo, sections, repeats,
endings and jumps, words, parts, and the voicings, note sets and part
lines of parts whose notes act as chords. The parts keep their `part:`
lines whenever the file has two or more, or one whose instrument Barmark
knows, even where they all play the same; a lone part Barmark can't name
an instrument for is written bare. A one-staff part whose instrument is
the one its name alone gives the export (a "Piano", an "Electric
Guitar") comes back named but not declared (`part: Pno = Piano`), so it
exports again on the same staves with the same sound. Where the name
doesn't give it, the instrument is declared (`instrument: organ` on a
part named "Lead"), and the staves can then change on the way back: a
one-staff organ exports again on the organ's grand staff. A part's line
names are not in the file, so they come back as the import names them:
a melody line beside the chords as `Mel` (`Fl.Tune` comes back
`Fl.Mel`), a keyboard's two staves as `RH` and `LH`, other lines by
number (`Fl.Hi` and `Fl.Lo` come back `Fl.1` and `Fl.2`). The export
doesn't warn about it. A part that sings (it has
lyrics, or a `voice.*` instrument sound) keeps its melody: its chords on
its bare line (`Vox |`), its notes with verse 1's syllables on a melody
line (`Vox.Mel | {G4}:maz- / {B4}:ing |`, or the bare line when it has no
chords), `~` for an elision and `:/` for a melisma, MuseScore's ways of
writing both included. So does a part of Barmark's own export marked
`<?barmark melody?>` (a melody line beside its chords, `Fl |` and
`Fl.Mel |`, with or without words); unmarked, a one-staff part's notes
under its chord symbols are their voicings. Later verses are `lyrics N:` rows under each
system; a section sung again to the same notes with new words is a replay
with its `lyrics:` rows. In a choir each part keeps its own syllables. A
lyric staff (the export's, or MuseScore's one-line "Lyrics" staff of
slashes) comes back as lyric rows. A rhythm Barmark can't write snaps to
the nearest it can, with a warning naming the measures; another part's
melody is still left out, its chords kept. A chord symbol Barmark can't name
(a Tristan chord) comes in as `?`, its original kept as words on the bar.
It never throws: what couldn't come over is in `diagnostics`, one warning
per kind and part, and a file that gives nothing returns empty `text` and
an error. A file with no chord symbols names the parts that have notes;
`part` (a part's name, abbreviation or id, ignoring case and punctuation)
imports one of them as note sets. The tests read real MuseScore 4 files as
well as the export's own. `readMxl` unpacks a compressed `.mxl` (it needs
`DecompressionStream("deflate-raw")`: Node 20.12 or later, Bun or a
browser) and rejects a damaged or oversized archive with an `Error`.

**Limits.** An ending keeps its numbers up to 999, each once, and the
import warns about the rest. A name is spelled with at most three sharps or
flats at concert pitch: past that a chord symbol comes in as `?` and a note
is spelled by its sound; a key needs one at most on its tonic, so one past
that (an alto sax in G♭ major, B𝄫 at concert pitch) is respelled as the key
twelve fifths away (A major), its chord symbols on that key's nearest
chromatic roots, their notes with them, and single notes as written,
moved with the key,
and one still past after that is left out, with a warning when it is the
key the chart would write; a note
outside octaves 0 to 8 (as spelled) is left out with a warning. A part with more than four lines is read as its first line or the
line that sings, so the empty lines between high staff numbers make no
lines of their own. Lyric rows give every verse a cell in each bar of
its system or replay, and each verse is charged as barmark charges it, a
unit a bar each time the bar is played again (every play, for a replay),
from the file's play order. The rows keep within six of the parser's ten
work units for each bar a stream may play (30,000 for a singer with
chords and a melody, fewer with more parts), so barmark never stops for
the verses the import keeps while the chart's bars and passes take at
most three units a bar (they can take four; one unit short, a chart of
thousands of one-bar sections each replayed can still stop). Past it a system or replay keeps its lowest
verses that fit and leaves the rest unsung, with a warning naming the
bound and each measure once. A replay that sings its section's words is
charged to the section's rows before they are written; one that sings
other words always keeps its lowest verse, set aside first.

## What it writes

A `score-partwise` file, one part per `part:` (a chart with none is one
part, "Chart"), at concert pitch except where an instrument transposes:

- **Chords** are `<harmony>` symbols over slash notes, with Barmark's own
  spelling shown and `<degree>`s that make the exact chord, unprinted
  (`print-object="no"`) where the spelling already says them. Barmark
  never invents a melody.
- **Note sets and voicings** (`{C E G}`, `Cmaj7{E3 G3 B3}`) are real
  notes; a part whose notes sit low gets a bass clef. A marked root
  (`E3!`) is kept as a `<?barmark root?>` processing instruction on its
  note, which other programs ignore and the import reads back as `!`.
- **Instruments:** a part's `instrument:` gives its clef, staves and
  playback sound; a transposing one (trumpet in B♭, alto and tenor sax)
  is written at its pitch with a `<transpose>`. `clef:` fixes a clef,
  alto included. Without either, the instrument is guessed from the
  part's name ("Acoustic Guitar" is Barmark's acoustic guitar); a
  keyboard guessed from its name ("Piano") gets two staves only when the
  part writes two or more lines, else one.
- **Part lines** (`Pno.RH`, `Pno.LH`): a keyboard's hands on its two
  staves, a third and fourth line as second voices, the part marked
  `<?barmark lines?>` so the import reads its staves back as its hands
  and not as one line split between them; a one-staff part's lines as
  voices, a melody line beside a bare line of chords (`Fl |`,
  `Fl.Mel |`) marked `<?barmark melody?>` so the import reads it back as
  that line and not as the chords' voicings.
- **Pedal:** `+` and `*` are pedal marks with playback, under a
  keyboard's lower staff.
- **Rhythm:** slots, groups (as tuplets, or a dotted figure), holds, silences (rests), `N.C.`,
  accents, hits and pushes (an early, tied note, as played).
- **Order:** repeats, `x N`, endings, `Segno`, `Coda`, `To Coda`, `Fine`,
  `D.C.` and `D.S.` are MusicXML repeats and jumps, so playback follows
  the chart. A replayed section is written out in full; so is a repeated
  section that holds repeats of its own. Each measure's `text` is
  the bar's number on the page, as the bar grid numbers it (grammar
  A.7): its written number (`PlayedBar.written`), counted on past each
  replayed section, which counts as its section written again: a
  replay's measures and the bars after it go on from the count. Passes
  written out again (a repeat written out, a replay's own `x N`, the
  chart written out in play order after a jump) keep their bars'
  numbers, so a number can come once per pass. A chart that opens
  with a pickup (`ChartParse.pickup`, grammar 2.4: `| [1/4] G | C |` in
  4/4) numbers it measure 0, `text` 0, and the bars after it from 1. The
  pickup is `implicit`, under the time signature it leads into, where a
  reader counting that meter's beat reads its length back the same; else
  (`[1/4]` in 6/8, which would read back `[2/8]`) it keeps its own time
  signature, still measure 0.
- **Directives:** key, time, tempo (a metronome mark), rit. and accel.,
  and the feel (MusicXML 4.0 swing).
- **Lyrics:** syllables on notes (`{G4}:maz-`) are `<lyric>`s on their
  notes with `syllabic`; `~` is an `<elision>`, `:/` an `<extend>`, a
  tie carries its syllable on. Verse N (`lyrics N:`, or pass N of a
  repeat) is `<lyric number="N">` on the same notes; a replay's words go
  on its written-out measures. A lyric row with no melody under it is a
  part of its own, "Lyrics": a silent one-line staff of slash notes at
  the syllables' onsets, marked `<?barmark lyrics?>` in its first
  measure. MusicXML doesn't say which pitch a one-line staff's line is,
  and engravers differ: the slashes are written at B4, which is on the
  line in Dorico and two steps below it in MuseScore 4 (Verovio's line
  is lower still; `@barmark/score` moves the slashes onto it).
- **Text:** section headings, rehearsal marks, words on bars, and every
  text line (free-text lyrics, `###` notes) as words, so nothing written is lost.
  In a score of several parts, the description (the text before the
  first heading), every other text line, headings, rehearsal marks,
  tempo, feel and jumps are written once, over the top part; words on a
  bar stay with their part.
- **Credits:** the title as the work's title; composers, lyricists,
  arrangers and copyright lines as the file's creators and rights.

## In Dorico

Checked in Dorico Elements 6.2.31, whose MusicXML import handles a few
things its own way:

- **Credits land on the flow, not the project.** The title becomes the
  project's title, but composer, lyricist, arranger and copyright go to
  Flow 1's information, which the default first page doesn't print. In
  File → Project Info, copy Flow 1's fields to the project.
- **Chord symbols are global.** Dorico imports every chord symbol as a
  global one, shown on every staff set to show chord symbols, keeping
  the first part's chord where parts differ. No import setting changes
  this; parts that play different chords need local chord symbols added
  in Dorico.
- **Repeat counts aren't read.** A repeat played more than twice is also
  printed as words ("×3"), since Dorico ignores the count in the file.

Not yet: ChordPro and MIDI.

## License

MIT
