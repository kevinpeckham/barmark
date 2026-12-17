/** The help text, one block for the command and one per subcommand. */

export const HELP = `Usage: barmark <command> [options]

Commands:
  check <paths…>       Report each chart's errors and warnings
  export <file>        Write a chart as MusicXML, MIDI or a lyric sheet (--musicxml, --midi, --lyricsheet)
  format <paths…>      Print or rewrite charts in standard form
  import <file>        Read a MusicXML score or a MIDI file as a chart
  key <file>           Read a chart's key from its chords
  part <label> <file>  Print one part of a chart of several
  render <file>        Write a chart as a standalone HTML page (--score: a full score)
  transpose <file>     Print a chart in another key

Options:
  --help               Show help (also: barmark <command> --help)
  --version            Show the versions of the CLI and its libraries

Exit codes: 0 done, 1 the charts have problems, 2 usage.
`;

/** Each command's own help: `barmark <command> --help`. */
export const COMMAND_HELP: Record<string, string> = {
	check: `Usage: barmark check <paths…> [options]

Report each chart's errors and warnings. Folders mean every *.chart.md
inside them; - reads stdin.

  --strict                 Warnings fail too (exit 1)
  --format text|github|json
                           text: path:line: severity: message (default)
                           github: annotations on a pull request
                           json: an array of { file, diagnostics }
`,
	export: `Usage: barmark export (--musicxml | --midi | --lyricsheet) <file> [options]

The chart as MusicXML 4.0, for MuseScore, Dorico, Sibelius or Finale: one
part per declared part, playing in the chart's order. Or as a MIDI file
of its play order, for a DAW or a practice player; what MIDI can't hold
goes to stderr as file: bar N: warning: message. Or as a lyric sheet, a
text file in ChordPro's format (usually .cho) for any app that reads
it; what it can't hold goes to stderr as file: warning: message. A chart
with errors is not exported; problems go to stderr.

  --musicxml               Export MusicXML
  --midi                   Export a Standard MIDI File (needs --out)
  --out <file>             Write to a file instead of stdout
  --lyricsheet             Export a ChordPro lyric sheet
  --part <label>           Export only this part
  --diagrams guitar        With --lyricsheet: add guitar chord diagrams
`,
	format: `Usage: barmark format <paths…> [options]

Charts in standard form. With one chart and no option, prints it.

  --write                  Rewrite each chart that changes, and list it
  --check                  List each chart that would change; exit 1 if any
`,
	render: `Usage: barmark render <file> [options]

A standalone HTML page of the chart's bar grid, with the Edwin font
embedded. With --score, a page of the full engraved score instead
(Verovio, built in): open it in a browser, and print to PDF from there.
A chart that won't engrave writes nothing; the reason goes to stderr.

  --out <file>             Write to a file instead of stdout
  --theme auto|light|dark  Colors (default auto: follows the reader's system)
  --part <label>           Draw only this part
  --score                  The full score instead of the grid
  --width <px>             With --score: the width to engrave at, 320 to
                           40000 (default 900)

The grid only:
  --numerals nashville|roman
                           Show chords as degrees of the key
  --bar-numbers written|played|off
                           played: each row's place in play order, a number
                           a pass (1 · 5), ~ after a vamp (default written:
                           each bar on the page once, as a band counts)
  --no-bar-numbers         Hide bar numbers (as --bar-numbers off)
  --rehearsal-letters      Letter each section A, B, C… (none when the chart marks its own)
  --no-wrap                Keep each row on one line
  --columns shared|row     row: each row sizes its own bars, so a busy bar widens
                           only its own row (default shared: bar lines line up
                           down each section)
  --diagrams guitar        Show a strip of guitar chord diagrams above the grid
  --left-handed            With --diagrams: mirror the diagrams for a left hand
  --diagnostics            List the chart's problems below it
  --font-url <url>         Link the font instead of embedding it
`,
	import: `Usage: barmark import <file> [options]

A MusicXML score (.musicxml, .xml or compressed .mxl; from MuseScore, Dorico, Sibelius, Finale…) as a chart.
Chord symbols become chords; what the chart can't carry over goes to
stderr as file: measure N (Part): message. A MIDI file (.mid or .midi)
too: chords named from its notes (a file that is one line of notes, a
bass line or a melody, is written as those notes), lyrics as lyric rows;
its messages as file: bar N (track T): message. Exits 0 when a chart
came out, even with warnings; 1 when none did or the file is bad. Does
not read stdin.

  --out <file>             Write to a file instead of stdout
  --part <name>            MusicXML: import one part alone, its notes as note sets
  --tracks <list>          MIDI: the tracks that carry the harmony, or that a
                           line of notes is read from, by number or name,
                           comma-separated (default: chosen)
  --chords                 MIDI: read chords from a file that is one line of
                           notes, instead of writing its notes
  --read-key               MIDI: when no key signature is kept, read the key
                           from the chords and write it when the read is
                           clear (not for a file written as one line of notes)
`,
	key: `Usage: barmark key <file> [options]

The key a chart's chords are in, read as barmark's keyFromChart reads it.
Changes nothing; - reads stdin. One fact a line:

  - The key, clear or unsure (unsure names the key it could be taken
    for). With several keys, the home key, the one held longest.
  - When the chords move through more than one key: each, from the
    played bar its ten-second window starts in (about bar N: within a
    few bars of the change), each clear or unsure; twelve at most.
  - The keys the chart's key: lines declare, and whether they agree:
    every key read matches one declared (however it is spelled), or
    a clear read matches none, or only unsure ones miss (not settled).
    A declared mode other than major or minor cannot be confirmed.

Exits 0 whether or not they agree, and for a chart with no chord
symbols. Problems go to stderr; a chart with errors exits 1.

  --json                   The read as JSON: keys, home, homeMargin,
                           homeRunnerUp and margin as barmark gives them,
                           declared ({ bar, key }, every change) and
                           agrees (true, false, or null: not settled,
                           a modal key, nothing declared or nothing read)
`,
	part: `Usage: barmark part <label> <file> [options]

One part of a chart of several, as a chart of its own: its own bars, the
bars every part plays, and N.C. where it rests. Problems go to stderr.

  --out <file>             Write to a file instead of stdout
`,
	transpose: `Usage: barmark transpose <file> (--to <key> | --semitones <n>) [options]

The chart in another key. Problems go to stderr.

  --to <key>               The new key, e.g. E or Bb
  --semitones <n>          Move by a whole number of semitones, e.g. -2
  --out <file>             Write to a file instead of stdout
`,
};
