# barmark grammar — v0.1 draft (for review)

© 2026 Kevin Peckham. This specification is licensed under
[CC BY 4.0](LICENSE) (https://creativecommons.org/licenses/by/4.0/):
you may share and adapt it, and build implementations of it, with credit:
"Barmark grammar by Kevin Peckham, barmark.dev". The reference code is MIT
([LICENSE](../LICENSE)).

Status: proposal. Clean-sheet redesign, revised 2026-10-31 with the
decisions recorded at the end. It keeps what musicians already write and
drops what the stem-shovel parser did only for historical reasons.
Compatibility with stem-shovel is not a goal; section 10 is a migration
note.

## Design principles

1. **A line's first characters decide what it is.** A parser never guesses
   whether a line is chords or lyrics from the words in it.
2. **One way to say each thing.** Aliases are accepted on input. The
   canonical printer writes exactly one spelling.
3. **Fix traps in the notation, don't just document them.** If a reasonable
   musician would misread a construct, change the construct.
4. **Never fail silently.** Anything a parser cannot read is an *error*,
   with its line number. A slot that can't be read keeps its place as
   unknown harmony (`?`, 2.3) with the author's text; a bar line whose
   structure can't be read is excluded. Anything readable but likely
   unintended is a *warning*.
5. **Write it the way musicians already write it on paper.** Simile `%`,
   beat slashes `/`, repeat barlines `|: :|`, `x2`, `N.C.`.
6. **barmark describes harmony in time.** It does not describe who plays
   what. That is orchestration, and it belongs in text lines.

## At a glance

```
# Example Song
key: D, time: 4/4, tempo: 145

## Intro
| {D2} | / | / | / |

## Verse
|: D | A | Bm | G :|
| Em | / | A | A7 |

## Chorus
| G / D / | A | Bm / / A | G |
| G | A | D / / /_G | / |

## Verse
## Chorus x2

## Bridge
feel: swing
| Em7 | A7(b9) | Dmaj7 | Bm7 |
| G -- -- -- | G -- -- -- | N.C. | ? |
feel: straight

## Outro
| D | A | [2/4] D | ... |
```

Reading it: the intro is a low D pedal note held four bars. The chorus
ends with G pushed to the "and" of 4. The repeated verse and the doubled
chorus are written once and replayed by name. The bridge swings, with two
stop-time hits, a bar with no harmony, and one bar the transcriber hasn't
worked out yet. The song ends on a two-beat bar and a ring-out.

## 1. Lines

Each line is classified by its start, after leading whitespace is ignored:

| Line starts with | It is | Example |
|---|---|---|
| `\|` or `\|:` | a **bar line** | `\| D \| A \|` |
| `# ` | the **title** (once, optional) | `# Wagon Wheel` |
| `## ` | a **section** heading | `## Chorus` |
| `key:` `time:` `tempo:` `feel:` (any case) | a **directive** line | `key: Bm` |
| `part:` (any case) | a **part** the chart is for (before the first bar, 7.3, 7.4) | `part: Electric Guitar 1` |
| `composer:` `lyricist:` `arranger:` `copyright:` (any case) | a **credit** line (7.5) | `composer: Kevin Peckham` |
| a part's label, then `\|` | that part's **bar line**, in a chart with several parts (7.4) | `Gtr \| G \| C \|` |
| `lyrics:` or `lyrics N:` (any case), then `\|` | a **lyric row**: syllables on the beats of the bars above it (7.7) | `lyrics: \| Down / by the \|` |
| `---` alone (three or more hyphens) | a **break**: ends a system (7.4) and means nothing else | `---` |
| `\` | **text**, whatever follows; the backslash is not shown | `\| la la \|` |
| anything else | **text** (lyrics, notes, prose) | `Watch Kevin for the cutoff` |

- Blank lines mean nothing.
- A leading `\` makes the rest of the line text even when it would read as
  something else (`\| la la |`, `\key: G`). The backslash is not shown, and
  printing writes it back. The escaped-pipes warning (9) still applies when
  the rest of the line has `\|`.
- Text lines are kept in the parse tree, so printing round-trips, but they
  have no musical meaning. Text is never scanned for chords, tempos or keys.
- `###` and deeper headings are text.
- Code-fence lines (```` ``` ````) are ignored and their contents are read
  normally. A fence is never required. A barmark file is plain text that any
  editor shows legibly. Outside a fence, markdown previews merge consecutive
  bar lines into one paragraph, so fence a chart (```` ```barmark ````) when
  the markdown preview matters.

Because a line is chords only when it starts with `|`, a typo in a chord
line is always an error. It can never turn the line into lyrics.

## 2. Bars

A bar line is a series of **cells** between pipes. Each cell is one bar,
except `...` (2.3), a rehearsal mark (2.5) and a direction (5.2), which
mark a place between bars.

```
| D | A | Bm | G |
```

- The leading `|` is required. The trailing `|` is required too; if it is
  missing the bar is still read, with a warning.
- How bars are grouped into lines carries no meaning. Four bars per line is
  the recommended phrasing.
- An empty cell (`| |`) is an **error**. Use `/` to hold or `%` to repeat.

### 2.1 Slots

The tokens in a cell are **slots** that divide the bar equally.
Whitespace separates slots, except inside braces (section 4).

| Cell | Meaning (4/4) |
|---|---|
| `\| D \|` | D for the whole bar |
| `\| D A \|` | D for 2 beats, A for 2 beats |
| `\| Am7 / / G7 \|` | Am7 for 3 beats, G7 for 1 beat |
| `\| G / D / \|` | G, then D, 2 beats each (same as `\| G D \|`) |

**Beats.** In simple meters the beat is the bottom number: 4/4 has four
quarter-note beats. In compound meters (6/8, 9/8, 12/8) the beat is the
dotted quarter, the way musicians count them: 6/8 has 2 beats, 9/8 has 3,
12/8 has 4. The same beat is used for `tempo:` and for the slot rule,
except in a bar of a one-bar meter (2.4): there the slot rule counts the
bracketed meter's beat, while `tempo:` still counts the beat of the
running meter, the one `time:` set.

A cell whose slot count neither divides the beat count nor is a multiple
of it is a **warning**. For example, 3 slots in 4/4 gives thirds.

### 2.2 Groups: dividing a slot

Joining slot symbols with `_` makes them **share one slot, divided
equally**. Triplets are three-member groups.

| Cell | Meaning (4/4) |
|---|---|
| `\| C D_E_F \|` | C on beats 1–2; D E F as quarter-note triplets on 3–4 |
| `\| C / / D_E_F \|` | C on beats 1–3; D E F as eighth-note triplets on beat 4 |
| `\| C_D_E \|` | half-note triplets across the bar, deliberately |
| `\| D / / /_G \| / \|` | G pushed to the "and" of 4, held through the next bar |

- Group members may be chords, note sets, `/`, `N.C.`, `?` or `--`.
- Groups do not nest.
- **Dotted figures.** A dot after one member of a two-member group dots
  it: that member takes three quarters of the slot, and its partner one
  quarter.

  | Cell | Meaning (4/4) |
  |---|---|
  | `\| {C4}._{D4} {E4} {F4} {G4} \|` | a dotted eighth and a sixteenth on beat 1 |
  | `\| C._D / / \|` | the same rhythm in chords |
  | `\| {C4}_{D4}. / / / \|` | a sixteenth, then a dotted eighth (a Scotch snap) |

  A member is read whole first, so `N.C.` is no-chord, undotted, and
  `N.C..` a dotted no-chord. A dot in a group of three or more, on a lone
  slot, or on both members is an **error** suggesting `/` holds, and the
  slot is kept as unknown harmony with its text (2.3). The
  dotted spelling and `{C4}_/_/_{D4}` mean the same; each prints as
  written. Swing needs no dots: `feel: swing 75%` (7.1) plays every pair
  of eighths dotted.
- The uneven-slot warning checks only top-level slots. A group says its
  subdivision is deliberate, so `| C_D_E |` does not warn.

### 2.3 Slot symbols

| Symbol | Meaning | Where |
|---|---|---|
| a chord | that harmony (section 3) | any slot |
| `{...}` | exactly these notes (section 4) | any slot |
| `/` | **hold**: whatever was sounding continues (a chord, a note set, no-chord or silence) | any slot |
| `N.C.` | **no harmony**: chord instruments stop, though drums, a riff or a voice may continue | any slot |
| `--` | **silence**: the whole band stops | any slot |
| `?` | **unknown harmony**: there is a chord here, not yet written down (always a warning); also what a slot that can't be read becomes (an error) | any slot |
| `%` | **simile**: repeat the previous bar's contents exactly | alone in a cell |
| `...` | **unmeasured hold**: whatever was sounding continues for an unmeasured span (fermata, ring-out, grand pause). It is not counted as a bar. | alone in a cell |

How the symbols relate:

- A repeated chord name keeps its slot: barmark does not merge `G G` into
  `G`, and players may read it as a re-attack.
- `/` and `%` differ after a bar with more than one slot:
  `| C G | / |` holds G, while `| C G | % |` plays C then G again.
- `N.C.` and `--` differ in who plays. A drum break or a vocal-only line is
  `N.C.`, and a full stop is `--`. Stop-time is `| G -- -- -- |`, and
  `| G / / / |` lets the chord ring.
  A tool that knows only the chord part, such as a chord player writing
  its own rests, writes `N.C.`; only a source that knows the whole band
  stopped writes `--`.
- Silence is a double hyphen so that a single `-` stays free as the jazz
  minor sign (`C-7`). The two can't be silently confused: `C-` is C minor,
  `C--` is an error, and a lone `-` is an error suggesting `--`. An en or em
  dash alone in a slot (`–`, `—`) is accepted as `--`, because many editors
  and phone keyboards turn `--` into a dash automatically.
- `N.C.` and `{E}` differ in what is claimed. `{E}` says the harmony is the
  note E alone. `N.C.` says no harmony, which is right for a riff that moves
  through many notes.
- `?` is valid so charts can be drafted with gaps, and it always warns so
  no gap gets published unnoticed.
- **A slot that can't be read is an error, and keeps its bar.** An unknown
  chord symbol (`CM7`, `CSus4`), a bad note set (`{H}`), a voicing note not
  in its chord, a syllable on a chord name, a lone `-`, a mark that
  can't be read (`<<<C`, `+?`) or a misplaced or bad dot (`C.`,
  `C._D._E`), since a dot never changes the bar count, is reported with its line, token and any
  suggestion, and its whole slot (marks and syllable included) becomes
  unknown harmony that keeps the author's text, so the bar, the line and
  the chart's length stay as written: it plays, counts and converts as
  `?`, with no second error or warning on it. Only a slot is kept this
  way: a member of a `_` group is a slot of its own, and keeps its dot.
  The printer prints the line in canonical form with the text as written
  (8), a renderer draws the line as it draws any other, the slot as
  written and marked as an error with its message, and transposing moves the line's other chords
  but leaves the text as written, with a warning on it, since what can't
  be read can't be moved. A bar line whose **structure** can't be read is
  still excluded, because its bar count is unknown: a stray or misplaced
  `|:` or `:|`, a bad ending or `x N`, a `%`, `...`, direction, `x N` or
  rehearsal mark sharing a cell, an empty cell or group member, a bar line
  with no cell, a misplaced or bad `[n/d]`, or an unclosed quote. It
  prints and transposes exactly as written, and still counts its bars for
  the bar numbers after it.
- A hit lasts its whole slot; for a shorter hit use a smaller slot (`G_--`).
- `N.C.` is the canonical spelling; `NC`, `n.c.` and `N.C` are accepted.
- Renderers draw `...` as a fermata.
- The single character `…` is accepted wherever `...` is (here and in
  `x ...`), because many editors and phone keyboards substitute it.

### 2.4 One-bar meter

A time signature in square brackets at the start of a cell sets the meter
for **that bar only**:

```
| D | A | [2/4] G | D |
```

To change the meter from a point onward, use a `time:` line (section 7).
A `%` after a bracketed bar repeats that bar exactly, meter included:
`| [2/4] G | % | D |` is two 2/4 bars, then a bar in the running meter.
The brackets keep a time signature apart from the `6/9` chord. The value
must be valid for `time:`. A bracket anywhere but the start of a cell is
an **error**.

A one-bar meter changes the bar's length and its slot rule, never its
speed: `tempo:` still counts the beat of the `time:` in force, so a short
or odd bar plays at the tempo around it. In

```
time: 6/8, tempo: 60
| [2/8] E7 | Am | Dm |
```

the `[2/8]` pickup plays at 60 dotted quarters a minute (90 quarter notes
a minute), like the bars after it, not at 60 eighths; a `[3/4]` bar in 6/8
lasts two dotted quarters at that same speed. A `time:` line is different:
after it, `tempo:` counts the new meter's beat (2.1).

The chart's first written bar is a **pickup** when it is in a one-bar
meter shorter than the meter in force at the next written bar, compared
by value, and that next bar is not itself in a one-bar meter shorter
than the `time:` in force (two short bars in a row open no pickup). A
**short bar** is one in a one-bar meter shorter than the `time:` in
force. Fermatas are skipped; a `%` is a written bar.

```
time: 4/4
| [1/4] G | C | D |
```

```
| [1/4] D |
time: 3/4
| G | C |
```

Both open with a pickup: the second into 3/4. `| [2/4] G | % | D |` (two
2/4 bars) and `| [1/4] G | [2/4] C | D |` (two short bars) do not, and
neither does a chart that is only one short bar, a short bar after `...`
or at a later section, or any bar but the first written bar. A pickup
inside `|:` is allowed: every pass plays it. A pickup is bar 0; the bar
after it is bar 1. Every replay of it is bar 0 too.

### 2.5 Rehearsal marks

`@` and a label, alone in a cell, is a **rehearsal mark** on the bar after
it: the boxed letter or number of a printed score.

```
## Verse
| D | A | Bm | G |
| @B | D | A | G | D |
```

- A label is letters and digits: `@A`, `@B2`, `@17`. The `@` keeps a mark
  from reading as a chord.
- A mark is not a bar and takes no time. It marks the next bar written
  after it, on the same line or the next, and goes wherever that bar goes:
  a repeat or a replay plays the mark with its bar.
- A section heading names a section (section 6); a mark names a place,
  often mid-section. A chart may use either or both.
- Errors: a mark that shares its cell (the message suggests a cell of its
  own), `@` with no label or with other characters, a one-bar meter on a
  mark, two marks with no bar between them, and a mark with no bar after
  it.

### 2.6 Words on a bar

Quoted words in a cell sit on the bar, before the slot they precede:

```
| "solo" D | A | D "rit." G | A "fill" |
```

- `"solo"` is on the first bar's D, `"rit."` on the G, and `"fill"`, after
  the last slot, at the end of its bar.
- Words carry **no musical meaning**: `"rit."` slows nothing, and only
  `tempo: rit.` (7.2) does. They are for what a player reads at that
  spot (a cue, a feel, a part).
- Curly quotes are accepted, because many editors and phone keyboards
  substitute them. Words may hold spaces, but not `|` or a quote.
- Words on `%` are on the whole bar; `%` copies the chords of the bar
  before it, not its words.
- Errors: an unclosed quote, empty quotes, and words with no bar to sit
  on (alone in a cell, or with `...`, a mark or a direction).

### 2.7 Accents and hits

A mark before a chord or a note set says how it is played:

| Slot | Meaning |
|---|---|
| `>D` | **accented**: D, played with more weight |
| `^D` | a **hit**: short and accented, the big-band "rooftop"; a choked hit too |

```
| >D / ^G ^G | ^A -- -- -- |
```

- A short note without an accent is a shorter slot, as before
  (`| G_-- |`, 2.3); a mark only adds weight.
- Group members take marks too: `^D_E_F` is a hit on D.
- Only a chord or a note set takes one. On `/`, `N.C.`, `--` or `?` it is
  an **error**.

### 2.8 Pushes

A push brings a slot in early, the way a band anticipates a downbeat:

| Slot | Meaning |
|---|---|
| `<G` | G arrives an **eighth note** early |
| `<<G` | G arrives a **sixteenth note** early |

```
## Intro
| N.C. |
## Verse
|: <D | <G | <A | <Bm :|
## Chorus
| <E | A |
## Verse
## Chorus
```

- Each chord is written in the bar it belongs to. The push takes its time
  from **the slot played just before it, in play order**: the end of the
  bar before, the last bar before a `:|` when a repeat goes back, the end
  of the section before a replay, or the bar a jump leaves from. So the
  verse above pushes into D from the intro the first time and from Bm the
  second, and the replayed verse pushes from the chorus.
- A push mid-bar works the same way: `| C <G |` brings G in an eighth
  before beat 3.
- The push is an eighth or a sixteenth in every meter, 6/8 included.
- A chord, a note set, `N.C.` or `--` can be pushed (`<--` is a pushed
  stop). A push combines with an accent or a hit, the push first:
  `<^D` is a pushed hit.
- Writing the push out (`| C / / /_G | / |`, 2.2) still works and means
  what it says: G attacks on the "and" of 4 and the next bar holds it.
- Errors: a push with nothing played before it (the chart's first slot,
  or the first after `...`; write a short bar before it, 2.4), a push
  longer than the slot it takes its time from, a push on `/`, `%` or
  `?`, a push inside a `_` group, three or more `<`, and a mark written
  before the push (`^<D`; the message suggests `<^D`).

### 2.9 Sustain pedal

A mark before a chord or a note set works the sustain pedal, as a
pianist's part prints "Ped." and "✱":

| Slot | Meaning |
|---|---|
| `+G` | **pedal**: press the pedal at G, or change it (lift and press again) if it is down |
| `*G` | **release**: lift the pedal at G, which then plays without it |

```
| +G{B3 D4 G4} / +C{C4 E4 G4} / | +D{D4 F#4 A4} / / / | *G{B3 D4 G4} |
```

- The pedal stays down across bar lines, in play order, until a `*`, a
  `--`, a bar where the part is tacet, or the end of the chart, each of
  which lifts it.
- The mark comes first, before a push or an accent: `+<G`, `+>G`.
  Group members take it too: `G_+C`.
- In a part with several lines (7.6) the pedal belongs to the part and is
  written on its first line.
- Errors: a pedal mark on `/`, `N.C.`, `--` or `?`, and a mark written
  after a push or an accent (`>+G`; the message suggests `+>G`). A `*`
  with the pedal already up is a **warning**.

## 3. Chord symbols

```
chord      = root quality? extension? sus? tones? bass?
root       = letter accidental?            letter = A–G (uppercase)
accidental = "#" | "b"                     (♯ ♭ accepted)
quality    = "m" | "dim" | "aug" | "5"
extension  = "6" | "6/9" | "7" | "maj7" | "9" | "maj9" | "11" | "13" | "maj13" | "7alt"
sus        = "sus2" | "sus4"
tones      = ( "(" tone ("," tone)* ")" )+  (groups in a row are one list)
tone       = "2" | "4" | "6" | "7" | "9" | "11" | "13"
           | "b5" | "#5" | "b6" | "b9" | "#9" | "#11" | "b13"
           | "5"                           (on a bare root: the power chord)
           | "no3" | "no5"
bass       = "/" root
```

`sus` follows the extension, the way musicians write it: `7sus4`, `9sus4`.

**The parentheses rule (Logic semantics).** The quality and extension
define the chord, and a parenthesis adds exactly the tones listed. An
altered tone (`b5`, `#5`, `b6`, `b9`, `#9`, `#11`, `b13`) **replaces** the
natural tone of the same number if the chord has one; otherwise it adds.
So `b6` replaces the 6 of a sixth chord (`C6(b6)` is C E G A♭, as
`C9(b9)` is C E G B♭ D♭) and adds on any other (`F#m(b6)` is F♯ A C♯ D;
`C13(b6)` keeps its A, a 13 being another number). `b6` and `b13` are
the same note, each its own written form: neither is rewritten to the
other, and written together (`C(b6,b13)`) the second warns that the chord
already contains it. Tones print in degree order, flat before natural
before sharp: `C(b6,9)`, `C(#5,b6)`.
`5` means no third: on a bare root, `(5)` is the power chord, so
`F#(5,7)` is `F#5(7)`; after a quality or an extension it is an
**error**. Groups in a row read as one list, as Logic Pro writes them:
`F#(5)(7)` is `F#5(7)` and `C7(b9)(#11)` is `C7(b9,#11)`.

| Symbol | Pitches |
|---|---|
| `G5(7)` | G D F |
| `C(9)` | C E G D |
| `Am7(b5)` | A C E♭ G (the ♭5 replaces the 5) |
| `C13(b9)` | C E G B♭ D♭ A (the ♭9 replaces the 9) |
| `D/F#` | D major over F♯ |

**Omissions.** `no3` and `no5` in the parentheses leave out the chord's
third or fifth: `C7(no3)` is C G B♭, `Cmaj9(no5)` is C E B D, and they go
with other tones, `C7(b9,no5)`. `(omit3)` and `(omit 3)` are accepted and
print as `(no3)`. A triad with no third is the power chord, so `C(no3)`
and `Cm(no3)` print as `C5`. Leaving out a tone the chord doesn't have
(`Csus4(no3)`, `C7alt(no5)`), one its own parentheses alter
(`C7(b5,no5)`), any other tone (`C7(no7)`) or the same one twice is an
**error**.

**Stacked spellings.** Notation programs print a chord's alterations one
after another with no separator ("D6 add9 omit5"), so charts arrive with
them run together. Two such shapes are accepted, each read as its
comma-separated form with a **warning** whose suggestion is that form:

- items run together inside one parenthesis, each item a valid one on its
  own and each after the first starting with `add`, `omit`, `no`, `b` or
  `#` (an accidental straight after `add` belongs to its tone):
  `D6(omit5add9)` is `D6(omit5,add9)`, `D6(no5add9)` is `D6(no5,add9)`,
  `D6(omit5addb6)` is `D6(omit5,addb6)`, `C7(b9#11)` is `C7(b9,#11)`.
  Digits run together are not split: `C(911)` stays an error.
- a bare `omit` or `no` trailing the chord's name: after the whole
  quality, however it is spelled (`Gm7omit5`, `G-7omit5`, `Gmin7no5`,
  `CΔno3`), and before any parenthesis or slash bass. It joins the
  chord's last parenthesis, or a new one before any slash bass. Anywhere
  else it stays an error (`Cno5maj7`, `Cno3add9`, `C7(b9)no5`).
  `Gadd9omit3` is `Gadd9(omit3)`, `Gadd9omit3(b13)` is `Gadd9(b13,omit3)`,
  `Gomit5` is `G(omit5)` and `Gno5` is `G(no5)`.

**A bare `add`.** `add` before any tone a parenthesis can add is that
tone in the parentheses, bare or inside them (A.5): `Cadd13` is `C(13)`,
`F#maddb6` is `F#m(b6)`. Bare, a tone `add` took on 2026-11-14 (every one
but `2`, `4`, `9` and `11`) is not followed by a digit, nor by a slash
that starts no bass, so `Cadd69` stays an error rather than reading as
`C9(6)`, and `Cadd6/9` is refused as written (`Cadd13/E` reads). And a bare `add` never joins an
accidental to the root: taken out from between a root with no accidental
and an alteration (`Cadd9b13`), it would leave `Cb13`, so the symbol is
an **error**, suggesting the items in one parenthesis, `C(9,b13)` (A.6).
A root's own accidental stays the root's: `Bbadd9` is `Bb(9)`, `Abaddb6`
is `Ab(b6)`; `Bbadd9b13` and `Cmadd9b13`, which don't read, suggest
`Bb(9,b13)` and `Cm(9,b13)`. No suggestion ever changes the written root
or bass: `Cadd9b13bm7` gets none, since `C(9,b13)` then `bm7` would be a
C♭ chord. Refused tones after the `add` take their counterparts in the
suggestion, as in a parenthesis: `Cadd9#4` suggests `C(9,#11)`.

The suggestion is the symbol as written with its items separated (or the
canonical form, if that would not read as the same chord); the canonical
printer writes the canonical form, as for any alias: `D6(omit5add9)`
prints as `D6(9,no5)`. Items that are wrong on their own stay errors once
separated: `C(omit5omit5)` leaves out the 5th twice.

**Alterations without parentheses** (`C7b9`, `Am7b5`, `F#m7b6`: `b5`,
`#5`, `b6`, `b9`, `#9`, `#11`, `b13`) are accepted, but only directly
after an extension. That keeps the root's accidental unambiguous: `Ab5` is
always the A♭ power chord, never A(♭5), `Cb9` is C♭9 and `Cb6` is the C♭
sixth chord, never C with a flat sixth. The canonical form puts
alterations in parentheses. After a quality or `sus` with no extension
(`m`, `dim`, `aug`, `5`, `sus2`, `sus4`, or none) an alteration is an
**error**, suggesting the parenthesised form where that reads with the
root as written and the root's own accidental can't be the alteration's:
`Cmb6` suggests `Cm(b6)`, `Cmb13` `Cm(b13)`, `Abmb6` `Abm(b6)`, `Cdimb9`
`Cdim(b9)`, `Csus4b9` `Csus4(b9)`, and an aliased quality the same in
canonical form (`C-b6` suggests `Cm(b6)`, `C+b6` `Caug(b6)`).

So an altered fifth written before the parenthesis on a chord with no
extension, `F#b5(omit3)`, is an **error** (not a stacked spelling: `Gb5(omit3)`
would be ambiguous). Where the root's own accidental can't be read with
the fifth, the error suggests the fifth in the parentheses:
`F#(b5,omit3)`. Where it can, the error gives no suggestion, and its
message says the symbol is ambiguous only when the fifth reading would
itself read: `Gb5(omit3)` could be `G(b5,omit3)`, so it is said to be
ambiguous; `Gb5(no7)` could not be `G(b5,no7)` either, so it keeps its
plain error.

Appendix A is the full vocabulary: the interval of every building block,
which combinations are valid, every accepted alias, and the machine output.
An unknown chord symbol is an **error**, and its slot is kept as unknown
harmony with the symbol as written (2.3), so its bar still plays.

## 4. Note sets

Braces give a harmony as **exact notes** instead of a name. Use them for a
single note (a pedal or unison riff), for a voicing nobody can name, or
for a voicing whose register matters.

```
| {E} | {E} | D | A |              the note E alone
| {C E F# B} | G |                 a chord given by its notes
| {E1} | / | D | A |               low E (a 4-string bass's open string)
| {C3 G3 E4} | {B2 F#3 D4} |       exact voicings
```

- Braces hold one or more note names: a letter, an optional accidental, an
  optional octave number. A brace group is one slot.
- **Notes are written low to high, and the first note is the bass.**
- **A note set has no root unless one is marked.** barmark never names one
  on its own. A linter may suggest a name ("`{C E G Bb}` is `C7`"), but the
  printer keeps what the author wrote. Writing notes instead of a name is a
  choice, not an error.
- **`!` after a note marks it as the root**, when the author knows the root
  but the voicing doesn't put it in the bass. The first note is still the
  bass; `!` only adds the root. At most one `!` per set.

```
| {D E! G} |               root E, bass D: E minor 7 with no fifth, over D
| {D3 E3! G3 B3} |         with octaves, the ! follows the octave
```
- `{}` is an **error**, and so is more than one `!` in a set.

### 4.2 Voicings

A chord name followed directly by a note set gives the chord and **exactly
how it is voiced**:

```
| Cmaj7{E3 G3 B3 C4} | Dm7{F3 C4 E4} | G13{F2 B2 E3} |
```

- The name is what the chord is; the braces are the notes played, low to
  high, by the rules of note sets (octaves optional, every note or none).
- Every note must be in the chord, the slash bass included. A note that
  isn't is an **error** ("B♭ is not in Cmaj7"). A voicing may leave tones
  out, as voicings usually do.
- The name keeps its own meaning everywhere: its Harte label, its numeral,
  how it is drawn. Renderers draw the name and may speak or show the notes.

### 4.1 Octaves

Octave numbers are allowed **only inside braces**. In a chord name a
number is an extension (`C7`, `C13`), so it can't also be an octave.

- Scientific pitch notation: middle C is **C4**. This matches the MIDI and
  ISO convention; some manufacturers call it C3, and barmark does not.
- The number belongs to the letter: `B#3` sounds as C4, and `Cb4` sounds as
  B3.
- Octaves are **sounding pitch**. Guitar and bass are written an octave
  above where they sound; a guitar's low E string is `{E2}`.
- Within one brace group, every note has an octave or none does. Mixing is
  an **error**. The range is 0–8; anything outside it is an **error**.
- With octaves, the pitches define the order. Notes written out of
  ascending order are a **warning**, and the canonical form prints them
  ascending. Without octaves, written order is the voicing, and a repeated
  note is a **warning**.

### 4.3 Syllables

A syllable sung on a note follows its note set after a colon:

```
time: 3/4
| {G4}:maz- / {B4}:ing_{G4}:/ | {B4}:grace / {A4}:how |
```

- **The syllable** runs from the colon to the next space, `_`, `|`, `{`
  or straight quote `"` (the quote: Claude's recommendation), and may hold
  any other character: `don't`, `o'er`, `¿qué?`, `yeah...`, and curly
  quotes and brackets, `“Ho-`, `ly”`, `[x]` (Claude's recommendation):
  inside a syllable they open no words and no one-bar meter. A `{` straight after a
  syllable is an **error**; a space goes before the next note (Claude's
  recommendation). A dot directly after the brace is the
  rhythm's (2.2), so a dotted note with a syllable is `{C4}.:maz-`; a dot
  after the colon is the syllable's.
- **A trailing `-`** says the word continues: `{G4}:maz-` then
  `{B4}:ing` sing "mazing". A syllable with no trailing `-` ends its word.
  (MusicXML's `syllabic` begin, middle, end and single come from these.)
- **A note with no syllable is unsung**: an "ooh", a vocalise, a lick on
  the voice staff. **`:/` holds the syllable before it** over a new note,
  a melisma: `{B4}:ing_{G4}:/` (MusicXML's `<extend>`). A `/` slot (a tie)
  holds its syllable without a mark. A hold can't begin or continue a
  word, so `:/-` is an **error**; a `:/` with no syllable before it to hold
  reads here, and is checked in play order.
- **`~` joins two syllables on one note**, an elision: `{C4}:the~end`
  (MusicXML's `<elision>`).
- A note set of two or more notes takes one syllable (a choir's divisi
  sing the same word).
- `%` copies the notes of the bar before it, not its syllables, as it
  doesn't copy words (2.6).
- A `:|` straight after a syllable closes the repeat (`{C4}:la:|`): the
  syllable ends at the `|`.
- A syllable goes **only on a note set**. On a chord name, a voicing
  (`Cmaj7{E3 G3}:la`; write the notes alone), `/`, `--`, `N.C.` or `?` it
  is an **error**, and so is an empty syllable (`{C4}:`, or `~` with
  nothing on one side) and `:/-`.

## 5. Repeats

`x N` repeats **whatever its line denotes.**

| Written | Plays |
|---|---|
| `\| D \| A \| x2` | that bar line twice |
| `## Chorus x2` | that section twice |
| `\|: ... :\|` across one or more lines | the enclosed bars twice |
| `\|: ... :\| x3` | the enclosed bars three times |
| `\| D \| A \| x ...` | that line an unmeasured number of times: a fade-out, or a vamp until cue |

- **`x ...` is an open repeat.** It goes wherever `x N` can go (a bar line,
  `:|`, or a heading), and the music plays at least once with the number of
  passes unknown. As the last thing in a chart it means the song ends while
  still repeating (a fade or a cut). Anywhere else it is a vamp, and the band
  moves on when cued. The cue is orchestration, so it goes in a text line.
  An open repeat may contain counted ones: a section marked `x ...` can hold
  a line marked `x2`.
- `x ...` repeats a whole loop, while a `...` cell holds a single chord.
  `| E7 | / | x ...` followed by `| A | ... |` is a vamp, a cue, and a final
  chord that rings.
- `X` and `×` are accepted for `x` (`X2`, `×2`, `× ...`), because charts
  are typed all three ways. The canonical form is a lowercase `x`. Other
  spellings (`2x`, `(x2)`) are errors that suggest `x2`.
- N is a whole number, at least 2. The spec sets no upper limit, and
  tools may warn above 8.
- `|:` must open a bar line and `:|` must close one. They pair within one
  section. An unpaired mark is an **error**, and nothing is half-repeated.
- First and second endings are bar lines of their own (5.1).

### 5.1 Endings

The bars a repeat plays on particular passes (first and second endings,
voltas):

```
## Verse
|: C | F | G | C |
|1 G | G7 :|
|2 G | C |
```

This plays `C F G C G G7`, then `C F G C G C`.

- A bar line that starts with pass numbers is an **ending**: `|1`, `|2`, a
  range `|1-3`, or a list `|1,3`.
- Endings follow the bars of a `|: … :|` repeat, one after another; only
  text, credit, lyric-row (7.7) and `---` lines may come between them. Every ending but the last closes with
  `:|`, which goes back to `|:`. The last does not: it plays and moves on.
- The repeat plays as many passes as its highest ending number. Each pass
  plays the bars from `|:` to the first ending, then that pass's ending:
  `|1-3 … :|` then `|4 …` plays four passes. Every pass from 1 to the
  highest has exactly one ending, the highest is at least 2, and its
  ending comes last. The endings give the count, so `x N` on an ending, or
  on a line it continues onto, is an **error**.
- An ending mark anywhere but the start of a bar line is an **error**
  (`| C |1 D |`), and so is an ending that does not follow a repeat. An
  ending before the last that reaches the next ending with no `:|`
  (`|1 G |`, `| A |`, `|2 E |`) is one error, on its first line: it goes
  back with `:|`. When no ending follows, nothing continues: `|1 G |` then
  `| A :|` with no `|2` is the repeat with too few passes and a `:|` with
  no `|:`, as before, and so is a `:|` after the last ending.
- A replay of the section plays its endings too, and after a jump (5.2)
  the repeat takes its last ending, skipping every line of the others.
  Machine output numbers the bars of every ending as written (A.7), as a
  printed score does: above, bars 1–4, then 5–6, then 7–8; in the chorus
  below, bars 1–4, then 5–9, then 10. A line an ending continues
  onto carries the ending's passes as `continues` (A.7).

**An ending before the last may continue onto the lines after it.** An
ending of a repeat that another ending follows, not closed by `:|` on its
own line, continues through the plain `|` lines after it, up to its `:|`
or the next ending:

```
## Chorus
|: C | F | G | C |
|1 G | A | B | C |
| D :|
|2 E |
```

The first ending is five bars, `G A B C D`, so a chart keeps four bars a
row.

- Only an ending that another ending follows continues, and only one of
  a repeat whose `|:` pairs with it (5): endings with no `|:` before them
  continue nothing. The last ending has no `:|` and ends at its own line,
  so the lines after it play once, as before.
- A line it continues onto is a plain bar line: it opens with `|`, not
  `|:` or another ending. Text, credit, lyric-row (7.7) and `---` lines
  may sit between its lines, a blank line means nothing, and a rehearsal
  mark is a cell on a continuation line like any other.
- Any other line ends it there: a heading (which ends the section), a
  directive line, a line opening with `|:`, or a bar line that can't be
  read. So a time change or a repeat inside an ending is not possible. A
  directive line that ends an ending which would otherwise have continued
  is an **error** naming the directive, beside the errors that follow.

### 5.2 Directions

Lead sheets jump with words: *D.S. al Coda*, *D.C. al Fine*. barmark writes
them where the score does, each alone in a cell between two bars:

```
## Verse
| Segno | C | F | G | To Coda | C |
| Am | F | G | C | D.S. al Coda |
## Coda
| Coda | F | G | C | ... |
```

This plays the verse, goes back to the segno, plays `C F G`, goes on at
the coda at `To Coda`, and plays to the end.

| Cell | Meaning |
|---|---|
| `Segno` (`𝄋` accepted) | where `D.S.` goes back to |
| `Coda` (`𝄌` accepted) | where `al Coda` goes on |
| `To Coda` | after the jump: go on at `Coda` |
| `Fine` | after the jump: the end |
| `D.C.`, `D.C. al Fine`, `D.C. al Coda` | the jump: back to the chart's first bar, then play to the end, to `Fine`, or to `To Coda` |
| `D.S.`, `D.S. al Fine`, `D.S. al Coda` | the same, back to `Segno` |

- A direction is a mark between bars. It takes no time and is not counted
  as a bar, like `...`. It must be alone in its cell.
- The words match in any case, with spaces collapsed; the canonical
  spelling is the table's. A near miss (`D.S al Coda`) is an **error**
  that suggests the spelling.
- The jump is taken the first time it is reached, and only once. Until
  then, `To Coda` and `Fine` do nothing.
- **After the jump, every repeat plays once**: `|: :|` takes its last
  ending, and `x N` on a bar line or a heading plays one pass, as lead
  sheets mean. A chart that wants the repeats again writes them out.
- After the jump, bars keep their written numbers (A.7), and each section
  the return passes through is another occurrence of it.
- A chart has at most one jump (`D.C.` or `D.S.`), and at most one each of
  `Segno`, `Coda`, `To Coda` and `Fine`. `D.S.` needs a `Segno` before it,
  `al Fine` a `Fine`, and `al Coda` a `To Coda` and a `Coda` after it. A
  `Segno`, `Coda`, `To Coda` or `Fine` that no jump uses is an **error**.
- The `Coda` an `al Coda` goes on needs a bar after it: a bar written
  later in the chart, or a later heading that replays one (a coda that is
  the last chorus, `## Chorus` alone). A `Coda` with no bar after it is an
  **error**, since `To Coda` would have nowhere to go on (and MusicXML no
  measure to carry the sign).
- This is the one exception to "the written order is the play order"
  (section 6), and it stays visible: the jump is written where it happens.

## 6. Sections

- `## Name` begins a section. It continues until the next `##`.
- **A section with no bar lines replays the most recent section with that
  name.** A section is written once and referenced by name after that. A
  section holding only lyrics or notes (verse 2's words, for example)
  replays the changes; lyric rows under its heading give the replay its
  words (7.7). A bare replay of a section written `## X xN` plays
  it once; `## X xN` again plays it N times.
- Names match case-insensitively with whitespace collapsed; otherwise the
  match is exact. `## Verse 2` does not match `## Verse`. An empty section
  that matches nothing is an **error**, and there is no intentionally empty
  section: write its bars under it, or leave the heading out. A replay looks
  only backward, so a heading whose bars are written later in the chart is
  the same error, and its message gives the line where they are written.
- A heading may carry any label, including numerals that tie it to outside
  data (`## II - Verse`). Matching uses the full text.
- **Elision.** `->` at the end of a replay heading cuts the replay's last
  bar as written: the next section's first bar lands where that bar would
  have been.

  ```
  ## Chorus ->
  ## Outro
  | G | C | G | ... |
  ```

  `->` is allowed only on a replay heading. A written-out section just leaves
  the bar out, because line length means nothing. It cuts exactly one bar,
  the last bar written in the section it replays, and with `x N` only from
  the last pass (`## Chorus x2 ->`). If play stops before that bar (a
  `Fine` or `To Coda` in the replay, after the jump, 5.2), the cut bar is
  never reached: the replay plays up to the stop and nothing is cut. A
  stop right after the cut bar still cuts it, since the bar is reached.
  If the cut
  occurrence comes first, write it out short and write the full version later
  under the same name: replays use the most recent section with that name.
  `→` is accepted for `->`.
- Bars before the first heading belong to an unnamed section.
- The written order is the play order, except for the one jump a
  direction makes (5.2). A replay heading stands for the bars it replays, so a directive written under it takes effect after the replay,
  at the next section's first bar. To change the replay itself (the last
  chorus up a step), write the directive before its heading.

  ```
  key: E
  ## Chorus      (in E)
  key: F
  ## Outro       (in F)
  ```

## 7. Directives

```
key: D, time: 4/4, tempo: 145, feel: swing
```

| Directive | Values | Default |
|---|---|---|
| `key:` | a root plus optional `m` (`D`, `Bm`, `F#m`; `B minor` accepted), or a root and a mode: `A mixolydian`, `E dorian` | none (key unknown) |
| `time:` | `n/d` where d is 2, 4, 8 or 16 | `4/4` |
| `tempo:` | beats per minute from 1 to 999, counting the beat (2.1) of the meter `time:` set, a one-bar meter's bar included (2.4): `145` (`145 bpm` accepted). In 6/8, `tempo: 60` is 60 dotted quarters a minute. Or a gradual change (7.2): `rit.`, `accel.`, either `to` a tempo, or `a tempo`. | none (tempo unknown) |
| `feel:` | `straight`, `swing`, `shuffle`, `swing 16`; the last three with an optional amount (`swing 58%`, 7.1) | `straight` |

- **Modes.** `key:` accepts `major`, `minor`, and the seven church modes
  (`ionian`, `dorian`, `phrygian`, `lydian`, `mixolydian`, `aeolian`,
  `locrian`), in any case. `key: D` means D major, because that is what
  musicians mean. A converter that doesn't know the mode leaves `key:` out
  rather than guess.
- Directives before the first bar set the starting values.
- A directive after bars takes effect **at the next bar**, never
  retroactively.
- Several directives may share a line, separated by commas. Naming the same
  directive twice on one line is an error.
- Tempo is optional. A chart without one is complete; tools that need time
  ask for it.
- The four names are a closed set with no aliases. A text line starting
  with a near miss (`meter:`, `bpm:`, `groove:`) gets a warning suggesting
  the right name, and `title: X` one suggesting the title `# X` (1): a
  chart's title is its `#` line, not a directive. `part:` (7.3) and the
  credits (7.5) are lines of their own, not one of these.

### 7.1 Feel

Feel matters to barmark in one place: **where off-beat subdivisions land.**

| Value | Meaning |
|---|---|
| `straight` | subdivisions are even |
| `swing` | swung eighths: the second eighth of each beat lands at ⅔ of the beat (2:1) |
| `shuffle` | the same timing as `swing`; kept as written because musicians mean a different groove |
| `swing 16` | swung sixteenths: each eighth's second sixteenth lands at ⅔ |

- Swing moves only off-beat subdivisions. Groups of three are already
  triplets and are unaffected.
- A swung 4/4 and a 12/8 describe the same timing; write whichever the band
  reads more easily.
- Any other value is an **error**. Feels that move no chord (half-time,
  double-time, laid back) belong in a text line.
- `feel:` names the groove, and may state how far it swings. The bare word
  means the triplet feel; a percentage, where the swung note lands, states
  another amount. Tools that hold a continuous swing should write the
  percentage rather than round to the word.

**Swing amounts.** `swing`, `shuffle` and `swing 16` may each take an
amount after one space: `feel: swing 58%`, `feel: shuffle 62.5%`,
`feel: swing 16 55%`.

- The amount is where the swung note lands, as a percentage of the pair it
  belongs to (the beat's two eighths, or for `swing 16` the eighth's two
  sixteenths): 50% is even, 66.7% is the triplet feel, 75% the dotted feel.
  This is the drum-machine convention (MPC) musicians already know.
- From 50% to 75%, inclusive; a whole number or one decimal place; the `%`
  is required. Anything else is an **error**: `swing 80%`, `swing 66.75%`,
  `swing 58`, an amount with no kind (`feel: 58%`), and an amount on
  `straight` (the message suggests `swing` with that amount).
- `swing 66.7%` means exactly `swing`, and prints as `swing`, so the bare
  word stays the canonical spelling of the classic feel. Every other
  amount prints as written (`58.0%` as `58%`); `swing 50%` stays as
  written rather than becoming `straight`, because the band wrote a groove
  name.
- A later `feel:` replaces the whole feel: `feel: shuffle` after
  `feel: swing 58%` means a shuffle at the triplet feel.

### 7.2 Gradual tempo changes

```
## Outro
| D5 | % | % | % | x5
tempo: rit. to 90
| D5 | % | % | % |
| D5 | ... |
```

| Written | Means |
|---|---|
| `tempo: rit.` | slowing down from the next bar; the end tempo is open |
| `tempo: rit. to 90` | slowing down, to arrive at 90 |
| `tempo: accel.`, `tempo: accel. to 160` | the same, speeding up |
| `tempo: a tempo` | back to the steady tempo the change started from |

- **Spellings.** `rit`, `ritardando`, `rall` and `rallentando` all mean
  `rit.`; `accelerando` means `accel.`. The period is optional, case
  doesn't matter, and `to 90 bpm` is accepted. Canonical: `rit.`,
  `accel.`, `a tempo`.
- **Extent.** A change runs from the next bar until the next `tempo:`
  line (a number, another change, or `a tempo`) or the end of the chart.
  A replayed section plays its change again.
- **Shape.** A chart says only which way and, optionally, where to. How
  the tempo moves inside the change (steadily, or slowing more and more,
  as a ritardando usually does) is the players' and is never written.
- **The steady tempo stays.** Bars inside a change keep `tempo:` as the
  steady tempo the change started from; `a tempo` returns to it.
- **Warnings.** `a tempo` with no change in force; `rit. to` a tempo that
  isn't slower than the steady one, or `accel. to` one that isn't faster.

### 7.3 Part

`part:` names the part a chart is written for: the staff a score was read
from, or the instrument a chart is for.

```
# Morning Song
part: Gtr = Electric Guitar 1
key: G
```

- `part: Electric Guitar 1` gives the name. `part: Gtr = Electric Guitar
  1` also gives a short **label**: no spaces, before the `=`.
- **A line of its own.** The name runs to the end of the line, so it may
  hold commas (`part: Guitar, rhythm`). Runs of spaces print as one.
- **Instrument and clef.** After the name, after a comma, a part may name
  its `instrument:` and its `clef:`, in either order; the canonical form
  writes the instrument first:

  ```
  part: Tpt = Trumpet, instrument: trumpet in Bb
  part: Ld = Lead, clef: bass
  ```

  `instrument:` takes a name from the list below, in any case, and tells
  a converter how to notate the part: its clef, how far above sounding
  pitch it is written, its staves and its playback sound. A chart is
  always written at sounding pitch (concert pitch); the instrument changes
  only how a converter writes the part. Without `instrument:` a converter
  may guess from the part's name.

  | Instrument | Clef | Written | Staves | GM program |
  |---|---|---|---|---|
  | `piano` | treble + bass | sounding | 2 | 1 |
  | `electric piano` | treble + bass | sounding | 2 | 5 |
  | `organ` | treble + bass | sounding | 2 | 17 |
  | `synth` | treble + bass | sounding | 2 | 81 |
  | `acoustic guitar` | treble 8vb | sounding (the clef carries the octave) | 1 | 26 |
  | `electric guitar` | treble 8vb | sounding (the clef carries the octave) | 1 | 28 |
  | `electric bass` | bass | octave up | 1 | 34 |
  | `double bass` | bass | octave up | 1 | 33 |
  | `trumpet in Bb` | treble | major 2nd up | 1 | 57 |
  | `alto sax` | treble | major 6th up | 1 | 66 |
  | `tenor sax` | treble | major 9th up | 1 | 67 |
  | `trombone` | bass | sounding | 1 | 58 |
  | `flute` | treble | sounding | 1 | 74 |
  | `violin` | treble | sounding | 1 | 41 |
  | `cello` | bass | sounding | 1 | 43 |
  | `voice` | treble | sounding | 1 | 53 |

  `clef:` is `treble`, `bass`, `treble 8vb` or `alto`, in any case. It
  fixes a one-staff part's clef for the whole part, over the instrument's
  and over any a converter would choose by bars. It sets no octave: note
  sets carry their octaves (4.1).
- **Before the first bar.** A part names the whole chart, not the bars
  after it. A `part:` after a bar line is an **error**. A second `part:`
  makes a chart of several parts (7.4).
- A converter writes the name where its format names a part: MusicXML's
  `<part-name>` (the label, if any, as `<part-abbreviation>`) and a MIDI
  track name. Without `part:` it chooses its own.
- Errors: no name (`part:`, `part: Gtr =`), no label before `=`, another
  directive after it on the line (`part: Guitar, key: G`) or before it
  (`key: G, part: Guitar`), an instrument not on the list (the message
  names the near ones: `instrument: bass` suggests `electric bass` and
  `double bass`), a clef not on the list, `clef:` on a two-staff
  instrument (a keyboard's staves are treble and bass), and an attribute
  named twice. An `instrument:` line of its own, with no `part:`, is a
  near miss (a warning), as is `parts:`.

### 7.4 Several parts

A chart may carry several players, a guitar and a piano say, written as
**systems**: a row per part, sharing bars as a score's system does.

```
# Morning Song
part: Gtr = Electric Guitar 1
part: Pno = Piano
key: G

## Intro
| G | C | G | D |

## Verse
Gtr | G   | C | G  | D |
Pno | G/B | C | Em | D |
Gtr | G   | C | D  | G |

## Chorus
|: C | G | D | G :|
```

The intro and the chorus are **tutti**: an unlabelled bar line, which
every part plays. The verse's first system has both parts; in its second,
the piano is **tacet**: it isn't written, so it rests.

- **Declaring parts.** Two or more `part:` lines make a multi-part chart,
  in **score order** (the order of systems' rows and of machine output).
  Each needs a label: `part: Electric Guitar 1` beside another part is an
  **error** suggesting `part: Label = Electric Guitar 1`. Two parts may
  not share a label in any case; they may share a name (`Gtr1`, `Gtr2`,
  both Guitar). A label can't start with `|`, `#`, `@` or a digit, so a
  labelled line never reads as anything else.
- **Labelled bar lines.** A declared label, a space, then a bar line
  (`|`, `|:` or an ending `|1`) is that part's bar line. Labels match in
  any case and print as declared. `Gtr| G |` is an **error** suggesting
  the space. In a single-part chart a labelled line is the same as an
  unlabelled one. A line that reads as a bar line after a word that is not
  a declared label (`Bass | E | A |`) is text, with a **warning**; lyrics
  with a pipe that don't read as a bar line stay quiet.
- **Systems.** Consecutive labelled bar lines (blank lines ignored) in
  which no label repeats are one system. A label written again starts the
  next system; any other line (text, a heading, a directive, an
  unlabelled bar line, a lyric row (7.7), or `---`) ends one. `---` is the way to end a system
  without writing any of those, as when the next system's parts are the
  same ones. Lines within a system may come in any
  order; the canonical form sorts them into score order.
- **Tutti and tacet.** An unlabelled bar line in a multi-part chart is a
  system of its own that every part plays. A part not written in a system
  is tacet for its bars.
- **One timeline.** Bar numbers, keys, meters, tempi, feels, sections,
  replays, repeats, endings and the jump belong to the chart, so every
  part's bar 9 is the same bar. Directives stay on their own lines,
  between systems. A replay brings back every part, tacets included.
- **Structure is written on every line.** Repeat marks (`|:`, `:|`,
  `x N`, `x ...`), the ending, fermatas (`...`), rehearsal marks,
  directions and one-bar meters shape the timeline, so every line of a
  system writes the same ones in the same places, and each part's line
  reads correctly on its own. Every line also writes the same number of
  bars. A line that differs from the one most of the system's lines agree
  with (the first, when none has a majority) is an **error**, and its
  part is tacet for that system until it is fixed. A repeat may open in a system and close
  on a later system or a tutti line.
- **A part's own.** Chords, note sets, holds, `N.C.`, `--`, `?`, words,
  accents, hits and pushes belong to their part. `%` copies the bar
  written before it for the same part, and a leading `/` holds what that
  part played, both in written order as in 2.3; on a tutti line each part
  resolves its own (`| % |` after a system where the guitar played D and
  the piano Em repeats each). After a bar where the part was tacet, both
  are **errors**. A push borrows from the part's slot before it, in play
  order, tacet or not.
- **A labelled line excluded for an error** (its structure can't be read,
  2.3) stays in its system, with its own error only; its part is tacet
  there. A line with an unreadable slot is not excluded: it plays, the
  slot as unknown harmony.
- **One part at a time.** A part extracted from the chart is an ordinary
  single-part chart: the tutti bars, its own bars, and each tacet stretch
  as bars of `N.C.` (not `--`: the rest of the band still plays), each
  as long as the bar it stands for, a one-bar meter included: where the
  playing line writes `| [2/8] G | % |`, the extract has
  `| [2/8] N.C. | [2/8] N.C. |`.

### 7.5 Credits

Four lines name who wrote, set and owns a chart:

```
# Peaceful Dreams
composer: Kevin Peckham
lyricist: Kevin Peckham
arranger: Jane Doe
copyright: © 2026 Kevin Peckham
copyright: All rights reserved.
```

- **Names.** `composer:`, `lyricist:`, `arranger:` and `copyright:`, in
  any case. A closed set with no aliases.
- **A line of its own,** like `part:`. The value runs to the end of the
  line, so it may hold commas (`composer: Lennon, McCartney`); runs of
  spaces print as one. A directive later on the line is part of the
  value: `composer: A, key: G` credits "A, key: G", with a warning.
- **Anywhere.** A credit names the whole chart wherever it is written:
  before the bars, between sections or at the foot. It takes no time and
  changes no bar, directive, part or number. Between a system's lines it
  ends the system, as text does.
- **Repeatable.** Each line is one entry, in written order: two
  `composer:` lines are two composers, and two `copyright:` lines a
  copyright notice of two lines.
- **Text.** A credit is not parsed: names are not split and no © is
  added.
- A converter writes the credits where its format keeps them: MusicXML's
  `<creator type="composer">` (and `lyricist`, `arranger`) and `<rights>`.
- Errors: no value (`composer:`); the line stays text. Warnings: a text
  line starting with a near miss and a colon, with the right name
  suggested: `author:`, `writer:` and `music:` (composer), `words:` and
  `lyrics:` (lyricist), `arr:` and `arranged:` (arranger), `rights:` and
  `©:` (copyright). `lyrics:` warns only when no bar line follows it:
  `lyrics: | la |` is a lyric row (7.7).

### 7.6 Part lines

A part may write up to four **lines** of music that play at the same
time: a pianist's two hands, or a guitarist's melody over a bass.

```
# Morning Song
part: Pno = Piano, instrument: piano
part: Bs = Bass, instrument: electric bass

## Verse
Pno.RH | G{B3 D4 G4} | C{C4 E4 G4} | D{D4 F#4 A4}   | G{B3 D4 G4} |
Pno.LH | {G2}        | {C3}        | {D3} / {F#2} / | {G2}        |
Bs     | {G1}        | {C2}        | {D2}           | {G1}        |
```

- **A line label** is a declared part's label, a dot, and a name of
  letters and digits (`Pno.RH`, `Pno.LH`, `Gtr.2`). The names are the
  author's; nothing declares them. They match in any case and print as
  first written. A declared label that holds a dot (`part: Gtr.1 = …`)
  is matched whole first.
- **In a system.** Line labels join systems as part labels do (7.4): a
  system is a run of labelled lines in which no label repeats, so
  `Pno.RH` and `Pno.LH` in one system play together.
- **A bare line, then its lines.** A part's named lines written after
  its bare line join it in a system, as a lead sheet writes its chords on
  `Vox` and its melody on `Vox.Mel` under them (7.7). The bare line is
  then the part's first line, in every system, and is listed first among
  its lines with the name `""` (A.7). A bare line written after its
  part's named lines starts a new system, so `Pno.RH`, `Pno.LH`, then
  `Pno` play one after the other; and each line still appears once in a
  system: a second bare line, or a second `Vox.Mel`, starts a new one. A
  bare line counts toward the four lines. `---` keeps a bare line and the
  named lines after it apart. Once a part writes its bare line beside its
  named lines, the bare line is its own line in every system, so in a
  system where only the bare line is written the named lines rest, and a
  `%` or `/` on a named line after it has nothing to copy (an error, as
  below).
- **Otherwise** a bare line, and a tutti line, play as the part's first
  line; its other lines rest there. A part that never writes its bare
  line before its named lines may write them in different systems, as
  before.
- **The first line carries the harmony.** The part's first line in a
  system, in score order (below), may hold anything a bar holds. Its other lines
  hold **notes only**: note sets, `/`, `--`, `%`, words, accents, hits and
  pushes. A chord symbol, a voicing, `N.C.` or `?` on another line is an
  **error** suggesting a note set, or a voicing on the first line; so is a
  pedal mark (2.9), which belongs to the part. A slot there that can't be
  read has its own error (2.3), not this one.
- **Each line its own.** `/` holds what that line played and `%` copies
  that line's bar before, in written order (2.3). After a system where
  the line wasn't written, both are errors.
- **A line not written** in a system where its part plays rests there; a
  part with no line in a system is tacet, as in 7.4.
- **Structure** is written on every line, as 7.4 asks of a system's lines.
- **Score order** within a part is the order of its lines in the first
  system that writes two or more of them, then any others in the order
  they first appear. So an intro the left hand plays alone (`Pno.LH`)
  leaves the right hand first, as the next full system writes it. The
  canonical form sorts a system's lines into score order, a bare line
  first, and a converter puts the first line on the upper staff.
- **At most four lines per part**; a fifth is an **error**.
- A single-part chart may use lines too, with its `part:` line: lines
  need a label to hang on.
- A converter puts a two-staff instrument's first line on the upper staff
  and its second on the lower, a third and fourth as second voices on
  those staves; a one-staff instrument writes its lines as voices on its
  staff. Two rhythms on one staff, a held note under a moving line, are a
  third line: `Pno.RH2 | {D4} / / / |`.

### 7.7 Lyrics

A **lyric row** writes the words on the beats of the bar line above it,
its bars divided the way a chord row's are:

```
        | Am7                      | D9                       |
lyrics: | I_got roll-_in' on_the / | beat_and -- I_keep it_up |
```

- **The row.** `lyrics:`, or `lyrics N:` for verse N (from 1; any case),
  then a bar line. Its cells divide their bars as a chord row's slots do
  (2.1, 2.2): `/` holds the syllable before, `_` splits a slot, and `--`
  is a breath, where nothing is sung. **Every other token is a
  syllable**, read as on a note (4.3): a trailing `-` continues the word
  and `~` joins elided syllables (`the~end`). An empty bar, an empty
  syllable (`a__b`, `a~`) and `/-` are **errors**; so is a straight
  quote `"` or a brace, since a row holds syllables only (Claude's
  recommendation). Curly quotes and brackets are characters of a
  syllable (`“Ho- ly”`, `[x]`; Claude's recommendation). The
  verse number is MusicXML's `<lyric number="N">`; 0, or a number past
  9007199254740991 (which would not print back as written), is an
  **error**.
- **No structure.** A row writes no repeat marks, endings, rehearsal
  marks, directions, fermatas, one-bar meters, `%`, `...` or words:
  those are the bar line's, and in a row `Fine`, `x2`, `@A` and `%` are
  syllables. A fermata, mark or direction isn't a bar, so the row has no
  cell for it.
- **What it covers.** A row covers the bar line just above it, or in a
  chart of several parts the system above it (7.4), whose parts share its
  bars. Several rows may follow one bar line, one per verse. A row has
  the same number of bars as what it covers; a different count is an
  **error**, and so is a row with no bar line above it (after text, a
  directive, a heading or `---`).
- **Under a replay heading** (6), rows cover the replayed section's
  written lines (or systems) in order, one row per line, each with that
  line's bar count; each verse's rows start again at the section's first
  line. A row with no line left to cover is an **error**. A replay
  without rows sings the words it was written with.

  ```
  ## Verse
          | C             | F         | G           | C |
  lyrics: | Down / by the | riv- / er | wait- / ing | / |
          | Am          | F          | G         | C  |
  lyrics: | morn- / ing | comes / a- | gain / to | me |

  ## Verse
  lyrics: | Out / on the | o- / cean | sail- / ing | / |
  lyrics: | home / is | where / I will | find / my | way |
  ```

- **Verses.** The syllables on the singing line's notes (4.3) are verse
  1; a numbered row is its verse, and an unnumbered row is verse 1.
  - **Outside a repeat**, every verse is sung on its bars each time they
    play: verses stacked on bars written once don't change the play
    order.
  - **Inside a repeat** (`|: :|`, or `x N` on a bar line or a heading),
    verse N is sung on pass N, counting the passes of the innermost
    repeat; a repeat's endings count its passes too, so a second ending
    holds only verse 2's words. Bars whose only verse is verse 1 (their
    notes' syllables, or an unnumbered row) sing it on every pass; a lone
    `lyrics N:` row (N from 2) sings on pass N only. Bars with several
    verses, or a lone verse N, sing none on a pass with no verse of its
    number. An open repeat's passes are unknown (5), so it sings every
    verse.
  - **A jump's pass back** (D.C., D.S.) is not a pass: its repeats play
    once (5.2) and sing pass 1's words.
  - **Under a replay heading**, a line with rows sings those rows alone,
    in place of its notes' syllables and the rows written under it; a
    line without one sings the words it was written with.
- **Every syllable is written once.** Over the same bars, `lyrics 1:` or
  an unnumbered row under notes that carry syllables (number it from 2),
  an unnumbered row among numbered ones, and a verse written twice are
  **errors**, and the row sings nothing. A replay's rows replace the
  words, so they may lie under notes with syllables.
- **Who sings.** Syllables on a part's notes are that part's: in a choir
  chart each part sings its own verse 1. The lyric rows belong to the
  singer: the first part with `instrument: voice` (7.3), else the first
  part with syllables on its notes. Each part sings on the first of its
  lines (7.6, in score order) whose notes carry syllables, else the
  first with notes: in a lead sheet, the melody line under the bare
  chord line. A chart that declares no part sings its own notes'
  syllables. With no one singing, a row's words are the chart's, sung or
  spoken over the band, on no melody. Only the singer's syllables make a
  row over them verse 2 or later; another part's extract has its own
  syllables and leaves the singer's rows out.
- **Against the melody**, each of a row's syllables lands on the note
  that starts at its beat. One where the singing line starts no note is a
  **warning**, since MusicXML hangs a syllable on a note. So is a `:/`
  with no syllable sung before it, in play order, to hold. A row's `/`
  where the singing line starts a new note holds the syllable before it
  over that note, as `:/` does (4.3, a melisma); over a tie, after a
  breath, or where no note starts, it only holds. A row starting with `/`
  (Claude's ruling) holds on what its verse last sang, in play order, as a
  word held across a line break, unless the verse breathed (`--`) since.
  Before its verse has sung anything there is nothing to hold: the `/`
  sings nothing, and over a new note warns as a `:/` with nothing before
  it does.
- **Verses the passes miss.** A numbered verse no pass sings (`lyrics 3:`
  under bars played `x2`) is a **warning** on its row, and so is a pass
  that sings nothing where other passes sing (pass 3 of an `x3` over two
  verses), on the bar line. So are syllables on notes that no pass sings
  (verse 1 on a second ending), on their bar line (Claude's
  recommendation).
- **A row ends the system** it follows, as any line but a labelled bar
  line does (7.4).
- `lyrics:` followed by anything but a bar line is text, and warns as a
  near miss of `lyricist:` (7.5).

## 8. The canonical form

A canonical printer writes:

- single spaces inside pipes, and the trailing `|`
- canonical chord spellings (Appendix A) with ASCII `#` and `b`.
  Typography (♯ ♭, superscripts, small caps for N.C.) is the renderer's job.
- the fewest slots per cell: `| G / D / |` prints as `| G D |`, and
  `| -- -- |` as `| -- |`. Only a slot with no attack of its own merges
  (`/`, a repeated `--`, a repeated `N.C.`); a repeated chord name stays
  (`| G G |`), and so does `| ? ? |`. A group never absorbs the holds after
  it (`| D_E_F / |` stays: merging would move the triplet), and a cell is
  never reduced to a slot count that is uneven for its meter
  (`time: 3/4` keeps `| G / / D / / |`)
- note sets with octaves in ascending order
- one blank line before each `##`, except that consecutive headings (a run
  of replays) stay together; other blank lines are the author's, with runs
  collapsed to one
- text lines, and any line with an error, exactly as written (trailing
  whitespace trimmed), so a re-read reports the same errors; for a bar
  line, that is one excluded for its structure (2.3) or with an error
  beyond its slots. A bar line whose only errors are its unreadable slots
  (2.3), one each, prints in canonical form, each such slot's text as
  written
- code-fence lines as written
- endings as `|1`, `|1-3`, `|1,3`: passes in order, runs of three or more
  as a range (`|1,2,3` prints as `|1-3`, `|1,2` as written); an ending
  over several lines keeps its lines as written
- directions in the spelling of 5.2's table (`d.s. al coda` prints as
  `D.S. al Coda`, `𝄋` as `Segno`)
- omissions after the tones a chord adds (`C7(no5,b9)` prints as
  `C7(b9,no5)`), a voicing straight after its chord's name, and a slot's
  marks with the push first (`<^D`)
- rehearsal marks as written (`@B`), and words in straight quotes, each
  before the slot it precedes (`| “solo”  D |` prints as `| "solo" D |`);
  a cell keeps the slots that words are placed before, so words never
  move
- directives lowercased, comma-separated, in the order key, time, tempo,
  feel; `part:` as `part: Label = Name`, or `part: Name`; a credit as
  its name lowercased, one space after the colon, and its value with
  runs of spaces collapsed, where it was written
- a system's lines in score order, labels as declared and padded to the
  widest label, and cells padded so the system's pipes line up; tutti
  lines have no label column; a single-part chart's labelled lines print
  unlabelled. A system holding a line printed as written is neither
  sorted nor padded
- a lyric row as `lyrics:` or `lyrics N:`, its slots as written (never
  reduced: its holds place the syllables), under the bar line or system
  it covers with labels padded and pipes lined up, the wider of a column's
  cells setting its width; a row's cell spans a fermata, mark or
  direction after its bar, and an unlabelled bar line is indented to the
  row's pipes (7.7). A row under a replay heading has nothing above it to
  line up with and prints single-spaced

Canonicalizing changes spelling only. It never rewrites one chord as a
different chord with the same notes (`aug7` stays `aug7`; `7(#5)` stays
`7(#5)`).

Printing preserves meaning: the printed chart plays the same bars with the
same directives and sections and reports the same errors (formatting
warnings such as a missing `|` may disappear), and `print` is stable when
applied twice.

**Generators.** A tool that writes charts from timed chords writes one
slot per beat and canonicalizes (`printChart`). A beat the chord holds
through is `/`, and a chord that crosses a bar line continues as `/` in
the next bar. The printer reduces each cell to the fewest even slots and
keeps what cannot reduce:

| Written | Printed (4/4) |
|---|---|
| `\| C / / / \|` | `\| C \|` |
| `\| C / G / \|` | `\| C G \|` |
| `\| C / G D \|` | `\| C / G D \|` |
| `\| C / / / \| / / G / \|` | `\| C \| / G \|` |

- "Beat" is the beat of 2.1, so a 6/8 bar has 2 slots (`| C / |` prints as
  `| C |`). A grid of six eighths reduces correctly too:
  `| C / / G / / |` in 6/8 prints as `| C G |`.
- A length that is not a whole number of beats needs a finer even grid,
  one slot per eighth (`| C / / G / / / / |`: C for a beat and a half),
  or a `_` group (`| C /_G / / |`, G on the "and" of 2). Both print as
  written.
- A section with no bars is left out, heading and all: an empty `##`
  heading replays an earlier section (section 6), and one that matches
  nothing is an error.

## 9. Errors and warnings

| Kind | Situation |
|---|---|
| error | unknown or rejected chord symbol (with a suggestion where one exists) |
| error | empty cell `\| \|`, or empty note set `{}` |
| error | a lone `-` in a slot (suggests `--` for silence) |
| error | `%` or `...` sharing a cell with other slots or inside a group |
| error | unpaired `\|:` or `:\|` |
| error | an ending mark not at the start of a bar line, an ending that does not follow a `\|: … :\|` repeat, endings that miss or repeat a pass, a last ending that closes with `:\|` or an earlier one that does not (on its own line or the lines it continues onto), `x N` on an ending or a line it continues onto, a directive line inside an ending |
| error | a direction that is not alone in its cell, or a near miss of one (suggests the spelling) |
| error | a rehearsal mark that is not alone in its cell (suggests a cell of its own), `@` without a label of letters and digits, a meter on a mark, two marks with no bar between them, a mark with no bar after it |
| error | an unclosed quote, empty quotes, words with no bar to sit on (words on a rehearsal mark's cell with a slot suggest the mark a cell of its own) |
| error | `no3` or `no5` that leaves out a tone the chord doesn't have or alters, any other omission, an omission written twice |
| error | a voicing note that is not in its chord |
| error | a syllable on anything but a note set (a chord name, a voicing, `/`, `--`, `N.C.`, `?`), an empty syllable or an empty side of `~`, a `{` straight after a syllable |
| error | an accent or a hit on anything but a chord or a note set |
| error | a push with nothing played before it, longer than the slot before it, on `/`, `%` or `?`, inside a group, of three or more `<`, or after its accent (`^<D`) |
| error | a second `D.C.` or `D.S.`, or a second `Segno`, `Coda`, `To Coda` or `Fine`; `D.S.` with no `Segno` before it; `al Fine` with no `Fine`; `al Coda` without a `To Coda` and a `Coda` after it; the `Coda` of an `al Coda` with no bar after it; a `Segno`, `Coda`, `To Coda` or `Fine` that no jump uses |
| error | empty section that references no earlier section (the message suggests writing its bars or removing the heading, or names the line where a later section of that name is written) |
| error | `->` anywhere but the end of a replay heading |
| error | `/` or `%` with nothing before it |
| error | `part:` with no name or no label before `=`, after the first bar, or sharing its line with another directive |
| error | a credit with no value (`composer:`) |
| error | a part without a label in a chart of several, two parts with one label, a label starting with `\|`, `#`, `@` or a digit, no space between a label and its `\|` |
| error | a lyric row with no bar line above it, a bar count other than what it covers, no line left to cover under a replay heading, an empty bar, an empty syllable, `/-`, a quote or a brace, or verse 0 or past 9007199254740991 (7.7) |
| error | over the same bars: `lyrics 1:` or an unnumbered row under notes that carry syllables, an unnumbered row among numbered ones, a verse written twice (7.7) |
| error | lines of a system with different bar counts or different structure (7.4); `%` or a leading `/` after the part was tacet; parts playing one bar in different meters (a `%` copying a one-bar meter) |
| error | invalid directive value (`time: 4/3`, `tempo: fast`, `rit. to fast`, `feel: lazy`, `feel: swing 80%`, `feel: swing 58`, `feel: straight 55%`) |
| error | `[n/d]` not at the start of a cell, or with an invalid meter |
| error | a note set mixing octave and no octave, or an octave outside 0–8 |
| error | more than one root mark `!` in a note set |
| warning | `?` (unknown harmony) |
| warning | `tempo: a tempo` with no rit. or accel. in force; `rit. to` a tempo not slower than the steady one, or `accel. to` one not faster |
| warning | missing trailing `\|` (on a bar line or a lyric row) |
| warning | top-level slot count uneven for the meter |
| warning | `x N` with N > 8 |
| warning | note set with octaves out of ascending order; repeated note without octaves |
| warning | a tone in parentheses that the chord already has (`C7(7)`, `C(b6,b13)`) |
| warning | a stacked spelling: items run together in a parenthesis (`D6(omit5add9)`) or a bare `omit`/`no` (`Gadd9omit3`), suggesting the comma-separated form (3) |
| warning | a text line that looks like an old-style label (`Chorus:`, `[Chorus]`), an old bare chord line, a bar line written with escaped pipes (`D \\| A \\|`), a misnamed directive (`meter:`, `bpm:`), `title:` (suggesting the `#` title) or a misnamed credit (`author:`, `words:`), with a suggested fix |
| warning | a credit with a directive after its value on the line (`composer: A, key: G`) |
| warning | a bar line after a word that is not a declared part label (`Bass \| E \|`), or after a chord, its leading `\|` left off (`G \| C \|`, suggesting `\| G \| C \|`) |
| warning | a lyric row's syllable where the singing line starts no note; a `:/` with no syllable sung before it in play order; a numbered verse no pass sings; a repeat's pass that sings nothing where other passes sing (7.7) |
| warning | a chart with text but no bar line at all (reported once, at the first text line), so a chart in another format never reads as empty |

Every message gives the line number and quotes the offending token. An
error on a slot (an unknown or rejected chord symbol, a bad note set,
voicing or syllable, a lone `-`, a mark that can't be read, a misplaced or
bad dot) keeps the slot
as unknown harmony with its text (2.3); any other error on a bar line
excludes the line.

## 10. Migrating from stem-shovel charts

| Old | New |
|---|---|
| `\| Am7 Am7 Am7 G7 \|` | `\| Am7 / / G7 \|` (a converter rewrites old repeated names to `/`; in barmark a repeated name may read as a re-attack) |
| `\| G \| \| \|` (empty = hold) | `\| G \| / \| / \|` |
| `/` alone = repeat bar | `%` (`/` alone now means hold) |
| `D A Bm G` (bare line) | `\| D \| A \| Bm \| G \|` |
| `D \\| A \\| Bm \\| G` (pipes escaped by an editor) | `\| D \| A \| Bm \| G \|` |
| `[Chorus]`, `Chorus:` | `## Chorus` |
| `Key: D · 4/4 · 145 bpm` in prose | `key: D, time: 4/4, tempo: 145` |
| `N.C.` meaning silence | `--` (`N.C.` now means no harmony only) |
| `CM7`, `C2` | `Cmaj7`, `Csus2` or `C(9)` |
| `G5(7)` read as G7 | `G5(7)` = G D F |
| `Structure:` line (proposed) | empty `##` sections that replay |

A mechanical converter can do every row except two: N.C., which needs a
human to say whether the band was silent, and the structure line.

## Decisions log (2026-10-31)

| Question | Decision |
|---|---|
| Markdown rendering | No fence required. The whole file is parsed and fences are transparent. |
| Endings (voltas) | Deferred to v0.2; the syntax is reserved now as an error. |
| One-bar meter | `[n/d]` at the start of a cell. `time:` keeps "from here on". |
| Alterations | `C7b9`/`Am7b5` accepted after an extension. Canonical uses parentheses. Altered tones replace their natural counterpart. |
| Directive names | `key` / `time` / `tempo` / `feel`, closed set, no aliases. |
| Compound meters | 6/8, 9/8, 12/8 count dotted-quarter beats for `tempo:` and the slot rule. |
| Single notes and named-by-notes chords | Brace note sets, low to high, first note is the bass, no root. |
| Octaves | Inside braces only. Scientific pitch, middle C = C4, sounding pitch. |
| Triplets and subdivisions | `_` groups share one slot equally. No nesting. |
| Feel | `feel:` directive: straight, swing, shuffle, swing 16. |
| N.C. | No harmony, not silence. Maps to Harte `N`. |
| Unknown harmony | `?`, valid, always a warning. Maps to Harte `X`. |
| Silence and stops | `--` slot symbol: the whole band stops. En/em dash accepted. |
| `-` as a minor alias | Kept (`C-7` = `Cm7`), because silence is `--`. |
| Pushes | v0.1 had no mark; pushes were written with groups (`/_G`). Superseded 2026-11-03, see "Push marks". |
| Root in a note set | `!` after the note: `{D E! G}`. Optional; the first note stays the bass. |
| Modes | `key:` accepts a mode name (`A mixolydian`). A bare root means major. |
| Elision | `->` at the end of a replay heading cuts its last bar as written. Written sections omit the bar. |
| Fades and vamps | `x ...`: an open repeat. Machine output records the count as open. |
| Canonical printing | Spelling and layout only. Lines with errors and text lines print as written (since 2026-11-10, a bar line whose only errors are unreadable slots prints canonically, the slots' text as written: 2.3, 8); a repeated chord name is kept. |
| Repeat spellings | `x`, `X` and `×` all accepted; canonical `x`. |
| `%` after a one-bar meter | `%` repeats the previous bar exactly, its `[n/d]` included. |
| Appendix A's provisional calls | Approved by Kevin: `C2`/`C4` are rejected with `Csus2` or `C(9)` suggested, and a note set's Harte label uses the bass as root when none is marked. |
| Section form and chord parts | Machine output gains `form` on each section occurrence and `parts` on each chord (A.7), for renderers and hosts such as stem-shovel's section timeline. No change to what any chart means. |
| Charts with no bar lines | Decided by Kevin (2026-11-01, issue #1): a chart with text but no bar line warns once, at its first text line, and a text line with escaped pipes (`\\|`) that reads as a bar line once unescaped warns with that bar line as its fix. A legacy stem-shovel chart had parsed to 0 bars and 0 warnings, like an empty file. Empty charts and charts of only a title and directives stay silent. |
| Logic Pro's parentheses | Decided by Kevin (2026-11-01): groups in a row are one list (`C7(b9)(#11)` = `C7(b9,#11)`), and `(5)` on a bare root is the power chord (`F#(5)(7)` = `F#5(7)`, F♯ C♯ E). Both are aliases: the canonical form keeps one group and the `5` quality, and no chart that read before changes meaning. `(5)` after a quality or an extension stays an error. |
| Directives under a replay heading | Decided by Kevin: they take effect after the replay, because the heading stands for its bars (written order is play order). Before, the parser applied them to the replay. |
| Gradual tempo changes | Decided by Kevin (2026-11-01): `tempo:` also takes `rit.`, `accel.` (each optionally `to` a tempo) and `a tempo`. A change runs from the next bar to the next `tempo:` or the end; its shape is never written; machine output marks every bar inside one (7.2, A.7). |
| `(addN)` in parentheses | Decided by Kevin (2026-11-02, issue #62): `(add2)`, `(add4)`, `(add9)` and `(add11)` are aliases of `(2)`, `(4)`, `(9)` and `(11)`, alone or in a list (`C(b9,add11)` = `C(b9,11)`), because chord players and DAWs spell `Am(add9)` that way. Only the four tones `addN` already takes: `add13` and `add#11` stay errors, in or out of parentheses. Superseded 2026-11-14, see "`add` before any tone". |
| Custom swing ratios | Decided by Kevin (2026-11-02, issue #66): first not planned, then reopened the same day with the evidence of Stem Shovel's chart export, whose swing is a continuous amount that `swing` alone could only round to 2:1 or nothing. Decided: `swing`, `shuffle` and `swing 16` take an optional amount (`swing 58%`), where the swung note lands, from 50% to 75% inclusive (MPC style); `shuffle` takes one on the same scale; the `%` is required. The bare word is 66.7% and prints as the word, so no chart that read before changes meaning or form (7.1). |
| Endings | Decided by Kevin (2026-11-03, issue #70): an ending is a bar line that starts with its passes (`\|1`, `\|2`, `\|1-3`, `\|1,3`), following a `\|: … :\|` repeat; the highest pass gives the count (5.1). The ending is its line, as `x N` repeats its line (amended 2026-11-10 below: an ending before the last may continue onto further lines). Rejected: inline marks as ABC writes them (`… \|1 G :\|2 C \|`), because nothing marks where the last ending ends; and no syntax, because a score's correction editor loses the printed bars and a renderer the brackets. An ending marks a line, not a bar or a slot, so accents are no longer decided with endings. |
| Directions | Decided by Kevin (2026-11-03, issue #70): `Segno`, `Coda`, `To Coda`, `Fine` and the jumps `D.C.`/`D.S.` (each alone or `al Fine`/`al Coda`) are cells, marks between bars that take no time (5.2). One jump per chart for now, taken once; after it every repeat plays once, `\|: :\|` taking its last ending. Rejected: direction lines (`jump: D.S. al Coda`), which cannot sit mid-line where scores put a segno; and no syntax with converters rewriting jumps as replays, which would split sections at arbitrary bars. The one exception to written order being play order. |
| Rehearsal marks | Decided by Kevin (2026-11-03, issue #70): `@` and a label of letters and digits, alone in a cell, marks the bar after it (2.5). Rejected: `[B]`, which reads too much like the one-bar meter `[2/4]` and could be taken as a chord; `@` is distinct from both. |
| Words on a bar | Decided by Kevin (2026-11-03, issue #70): quoted words in a cell sit before the slot they precede (2.6), with no musical meaning. Rejected: words as a cell of their own between bars, which loses the slot. |
| Omissions | Decided by Kevin (2026-11-03): `no3` and `no5` as tones in the parentheses, `(omit3)` accepted (3, A.5). A triad with no third prints as the power chord. Harte marks them with `*` (`C:7(*3)`). |
| Voicings | Decided by Kevin (2026-11-03): a chord name followed by a note set (4.2); every note must be in the chord. Rejected: no new syntax, where a bare note set loses the chord's name. |
| Accents and hits | Decided by Kevin (2026-11-03): `>` accents a chord or note set, `^` makes it a hit, short and accented (2.7). A short note without an accent stays a shorter slot. |
| Push marks | Decided by Kevin (2026-11-03): `<` an eighth early, `<<` a sixteenth, written on the chord in its own bar; the push takes its time from the slot played just before it in play order (2.8). This is what written-out pushes (`/_G`) could not do: a pushed downbeat inside a repeat, a replay or after a jump. Rejected: a tie into the next bar (`/_G~ \| G`), which writes every chord twice and still can't serve a replay; and a warning only. |
| Part | Decided by Kevin (2026-11-03, issue #70): `part:` names the chart's part, with an optional label (`part: Gtr = Electric Guitar 1`), once, before the first bar, on a line of its own (7.3). MusicXML requires a `<part-name>` on every part, so a converter otherwise invents one. The instrument (MusicXML's `<instrument-sound>`, a MIDI program) is separate and waits for the converters. The `Label = Name` form is chosen so several parts can follow. |
| Several parts | Decided by Kevin (2026-11-03): one `part: Label = Name` line per part; a bar line starting with a label belongs to that part, and consecutive labelled lines form a system sharing the timeline (7.4). A part missing from a system is tacet; an unlabelled line is tutti. A system's structure (repeats, endings, marks, directions, fermatas, one-bar meters) is written on every line and checked, so each part's line reads alone. A renderer draws a tutti line as one row and a tacet part as an empty row; an extracted part writes tacet as `N.C.`. Rejected: structure written once, which makes a part's line wrong read alone. |
| Part line order | Decided by Kevin (2026-11-04): score order comes from the first system writing two or more of a part's lines, and the harmony line in each system is the first in score order, not in written order. Found in review: with first-appearance order, an LH-only intro made the LH the first line, so `format` sorted LH above RH, turning the RH's chords into errors, and MusicXML swapped the hands. Rejected: declaring the order on the `part:` line (an attribute to learn for a rare case) and keeping first appearance (the author would have to write the RH first). |
| A bare line beside named lines | Decided by Kevin (2026-11-06): a part's named lines written after its bare line join it in a system, the bare line its first line, named `""` and first in score order; a repeated bare or named line still starts a new system, and the bare line counts toward the four (7.6). Found building verses: the spec's lead sheet (`Vox` chords over `Vox.Mel`) read as two systems played one after the other. Only a bare line written first joins (review ruling; Claude's recommendation; so a chart that read before keeps its meaning): a bare line after its part's named lines starts a new system, as before, and the printer keeps such a pair as written. Before, a bare line and named lines of one part could not share a system. Rejected: naming the chords line (`Vox.Ch`), which a lead sheet from MuseScore or Dorico doesn't have. |
| Part lines | Decided by Kevin (2026-11-04): up to four lines per part, labelled `Pno.RH` with nothing declared (7.6), joining systems as parts do; the first line carries the harmony and the others notes only, so a converter never has to choose between chord symbols. Rejected: lines declared on the `part:` line, chord symbols on any line, and two parts for two hands (a score program shows them as two instruments). |
| Sustain pedal | Decided by Kevin (2026-11-04): `+` before a chord or a note set presses or changes the pedal and `*` lifts it (2.9), marked where it happens as a printed part marks it; `--`, a tacet bar and the end lift it too. Rejected: a pedal line of its own (`Pno.Ped`), and a directive that changes the pedal with every chord, which can't say a held pedal. |
| Dotted figures | Decided by Kevin (2026-11-04): a dot after one member of a two-member group, `C._D` (3:1) or `C_D.` (1:3) (2.2), so a dotted figure needs no beat split into four. Rejected: no shorthand, and swing written as figures (`feel:` states it). |
| Instruments and clefs | Decided by Kevin (2026-11-04): `instrument:` and `clef:` after the name on the `part:` line (7.3), the instrument from a closed list of 16 that tells converters the clef, written transposition, staves and playback sound; an unknown name is an error with near suggestions. Charts stay at concert pitch. Rejected: free-form instrument names (a converter could not know what to write), an `instrument:` line of its own, and an octave hint (note sets carry their octaves). |
| Credits | Decided by Kevin (2026-11-04): `composer:`, `lyricist:`, `arranger:` and `copyright:`, each a line of its own, allowed anywhere and repeatable, one entry per line (7.5). Before, credits were text, so a renderer or converter could not use them. Rejected: composition year, work number, opus, flow number and other information, which nothing reads (Dorico imports no Project Info from MusicXML but the title) and MusicXML has no standard place for; text still holds notes. |
| `---` ends a system | Decided by Kevin (2026-11-06): a line of only `---` (three or more hyphens) ends a labelled system and means nothing else (1, 7.4), so a converter can end a system where labels alone would join the next one to it. Rejected: cue lines ("X tacet", "X enters"). |
| A leading backslash | Decided by Kevin (2026-11-06): a line starting with `\` is text, and the backslash is not shown (1). The escaped-pipes warning (9) stays when the rest of the line still has `\|`. Before, a line starting with `\` was text with the backslash kept. |
| A bare replay of `## X x2` | Decided by Kevin (2026-11-06): it plays once; `## X x2` again plays it twice (6). This is what the parser already did; now written down and tested. |
| Syllables on notes | Decided by Kevin (2026-11-06): a syllable follows its note set after a colon, `{G4}:maz-` (4.3); a trailing `-` continues the word, and it runs to a space, `_`, `\|` or `{`, holding any other character. Only a note set takes one: on a chord name, a voicing, `/`, `--`, `N.C.` or `?` it is an error. A dot after the brace is the rhythm's (`{C4}.:maz-`). Before, a colon in a slot was an error, so no chart that read changes meaning. |
| A syllable's edges: a quote, a brace and `:/-` | Claude's recommendation (2026-11-06): a quote also ends a syllable, as it ends any slot (the words read apart, 2.6); a `{` straight after a syllable is an error, since a note with no space before it has no reading; and a hold can't begin or continue a word, so `:/-` is an error (4.3). |
| Unsung notes and held syllables | Decided by Kevin (2026-11-06): a note with no syllable is unsung (MusicXML writes no `<lyric>`); `:/` holds the syllable before it over a new note, a melisma (`<extend>`), and a tie holds it without a mark (4.3). |
| Elisions, and `%` on a voice line | Decided by Kevin (2026-11-06, Claude's recommendation): `~` joins two syllables on one note (`{C4}:the~end`, MusicXML's `<elision>`), and `%` copies a bar's notes, not its syllables, as it doesn't copy words (4.3). |
| Lyric rows | Decided by Kevin (2026-11-06): `lyrics:` then a bar line writes syllables on the beats, its bars divided as a chord row's (7.7): `/` holds, `_` splits a slot, `--` is a breath, and a syllable reads as on a note (trailing `-`, `~`), so rap and spoken word are placed by beat with no melody. `lyrics N:` numbers verse N. `lyrics:` followed by anything else stays the `lyricist:` near miss (7.5). Before, a `lyrics:` line was text with that warning. |
| What a lyric row covers | Claude's recommendation (2026-11-06): the bar line just above it, or in a chart of several parts the system above it, with the same bar count (an error otherwise); under a replay heading, the replayed section's written lines (or systems) in order, one row per line, each verse's rows starting again at the first line. A row with no bar line above it is an error, and a row ends the system it follows (7.7). |
| A lyric row writes no structure | Claude's recommendation (2026-11-06): every token but `/`, `--` and `_` is a syllable, `Fine`, `x2`, `@A` and `%` included; repeat marks, endings, marks, directions, fermatas, one-bar meters and words are the bar line's, and a fermata, mark or direction has no cell in the row. A quote or a brace in a row is an error, as a row holds syllables only (7.7). |
| Curly quotes and brackets in a syllable | Claude's recommendation (2026-11-06, Task 8 review): a syllable ends only at a space, `_`, `\|`, `{` or a straight quote `"`, so a curly quote (`“ ” „ ‘ ’`) or a `[` inside one is a character of it: `{C4}:“Ho-`, `{C4}:[x]` and a row's `“Ho- ly”` read as written. Outside a syllable curly quotes still enclose words (2.6), and only a `[n/d]` at a cell's start is a meter. Found importing lyrics: ordinary quoted words read as unclosed words or a misplaced meter. One chart that read changes: a curly-quoted word written straight after a syllable (`{C4}:la“soft”`) read as the syllable `la` and the words “soft”, and now joins the syllable (`la“soft”`); the others were errors. No released barmark reads either, as a colon in a slot was an error there. |
| Lines between endings | Decided by Kevin (2026-11-06): a `---` between endings keeps the repeat, as text and credit lines do (5.1), since `---` ends a system and means nothing else; a lyric row under an ending does too (following from it; Claude's recommendation), as it only writes words on its ending's bars. Before, either ended the repeat, with false errors. |
| A lyric row's canonical form | Claude's recommendation (2026-11-06): its slots as written, never reduced; under its bar line or system, labels padded and pipes lined up, the wider of a column's cells setting its width, so a long syllable widens the bar line's cell too, and an unlabelled bar line is indented to the row's pipes, as the design's example writes it. A row under a replay heading prints single-spaced (8). |
| Verses | Decided by Kevin (2026-11-06): syllables on notes are verse 1 and `lyrics N:` is verse N. Numbered rows stack verses anywhere: outside a repeat they don't change the play order, and inside one verse N is sung on pass N. By section, rows under a replay heading give the replay its words, and a replay without them sings the words it was written with (7.7). Before, verses were text lines. |
| Verses in play order | Claude's recommendation (2026-11-06): an unnumbered row is verse 1; a pass is the innermost repeat's, an ending's pass included; bars with a single verse sing it on every pass (amended by Kevin below: only a lone verse 1 does), and bars with several sing none on a pass with no verse of its number; an open repeat sings every verse; a jump's pass back is no pass, so its repeats sing pass 1's words; a replay's rows replace the words line by line (7.7). |
| A lone numbered verse in a repeat | Decided by Kevin (2026-11-06): only verse 1 (the notes' syllables, or an unnumbered `lyrics:` row) sings on every pass when a bar has one verse; a lone `lyrics N:` row (N from 2) sings on pass N only, and the other passes warn that they sing nothing (7.7). So `\|: {C4}:a \| {D4} :\|` over `lyrics 2: \| b \| c \|` sings nothing in its second bar on pass 1. Before (Claude's recommendation, unreleased), a lone verse of any number sang on every pass. |
| Every syllable written once | Claude's recommendation (2026-11-06): over the same bars, `lyrics 1:` or an unnumbered row under notes with syllables, an unnumbered row among numbered ones, and a verse written twice are errors, and the row sings nothing; a replay's rows may lie under notes with syllables, since they replace the words (7.7). |
| Each part's syllables are its own | Claude's recommendation (2026-11-06, after review): syllables on a part's notes are that part's verse 1, so a choir chart's parts each sing their own words, and only the singer's syllables make a row over them verse 2 or later; lyric rows stay the singer's (7.7). |
| Verses the passes miss | Claude's recommendation (2026-11-06, after review): a numbered verse that no pass sings, and a repeat's pass that sings nothing where other passes sing, warn (7.7), so a verse lost to a pass count is never silent. |
| A row's start, and notes no pass sings | Claude's recommendation (2026-11-06, final review): a lyric row starting with `/` holds its verse's last syllable, in play order, when the verse hasn't breathed since, so a verse holds a word across a line break; before the verse has sung anything it sings nothing and warns as a `:/` with nothing before it does (a held syllable there had nothing to hold, and MusicXML an `<extend>` with no start). Syllables on notes that no pass sings (verse 1 on a second ending) warn on their bar line, as a numbered verse no pass sings does (7.7), so no syllable is lost silently. |
| A row's hold over a new note | Decided by Kevin (2026-11-06, Task 7 review): a lyric row's `/` where the singing line starts a new note is the held syllable `:/` would write there (4.3, 7.7), so a row's melisma gets MusicXML's `<extend>` and the renderer's extender line; over a tie, after a breath or where no note starts it sings nothing. Before, a row's hold wrote no extension. |
| Who sings, and against what | Claude's recommendation (2026-11-06): the first part with `instrument: voice`, else the first with syllables on its notes, sings on its first line with syllables, else its first with notes (a lead sheet's melody line); with no singer a row's words are the chart's. A row's syllable where the singing line starts no note warns, as MusicXML hangs syllables on notes, and so does a `:/` with nothing sung before it in play order. Another part's extract leaves the singer's rows out (7.7). |
| Written bar numbers | Machine output gains `written` on each played bar (A.7), the bar's number as written, so a host can speak a printed score's measure numbers (issue #70: a correction editor for a score read). No change to what any chart means. |
| Written numbers of unplayed bars | Decided by Kevin (2026-11-28): machine output gains `firstWritten` on each bar line (A.7), the written number of its first bar, so a host numbers and pairs every written bar, played or not, without recounting from the lines (render had to, and its copy of the counting rules differed from the parser's). No change to what any chart means. |
| Bar numbers on the page | Decided by Kevin (2026-11-30): a chart's bar numbers, as a host draws them, count the bars on the page: a replay heading that plays stands for its section written again, so the numbers after it go on from there and never repeat (a redrawn Verse showed its first numbers again, which read as a mistake). Machine output gains `pageShift` on each section heading (A.7). `written` and `firstWritten` keep their meaning, the bar as written; a repeat still counts its bars once. No change to what any chart means. |
| `title:` | Kevin's ruling (2026-11-07, issue #173): `title: X` is a text line with a warning suggesting `# X`, as `meter:` suggests `time:` (7). No new syntax: a chart's title stays its `#` line, there is no `subtitle:`, and the printer prints the line as written. A converter doesn't read it as a title either; MusicXML carries it as text like any other line. |
| What `->` cuts | Decided by Kevin (2026-11-08): `->` cuts the replay's last bar as written, from the last pass with `x N` (6); when a `Fine` or `To Coda` stops play before it, after the jump, the bar is never reached and the replay plays up to the stop. Found by the MusicXML round trip's property test: `## Intro` holding a `Fine`, replayed as `## Intro ->` after a `D.S. al Fine`, played nothing. Rejected: cutting the last bar played, which can cut a bar before a `Fine` and leave nothing. |
| Tempo in a one-bar meter | Decided by Kevin (2026-11-08): a one-bar meter keeps the tempo unit of the `time:` in force; `tempo:` counts the beat of the running meter `time:` set, so a short or odd bar never changes speed (2.4). In `time: 6/8, tempo: 60` a `[2/8]` pickup plays at 60 dotted quarters a minute, and a `[3/4]` bar lasts two of them. After a `time:` line the tempo counts the new meter's beat, as before (2.1). Rejected: the bracketed meter's own beat, which changes speed at a pickup. Machine output gains `time` on a played bar in a one-bar meter (A.7), and an extracted part's tacet stand-in for a `%` takes the meter of the bar it copies (7.4). |
| A `Coda` with no bar after it | Decided by Kevin (2026-11-08): an **error** (5.2, 9); the `Coda` an `al Coda` goes on needs a bar after it: a bar written later in the chart, or a later heading that replays one (the last chorus as the coda). It gives `To Coda` nowhere to go on, and MusicXML has no measure to carry the sign. Before, it parsed, played nothing after `To Coda` and the export dropped the sign. Rejected: a warning, which would leave the jump going nowhere. |
| Pickup | Decided by Kevin (2026-11-09): the chart's first written bar is a pickup when it is in a one-bar meter shorter, by value, than the meter in force at the next written bar, and that next bar is not itself in a one-bar meter shorter than the `time:` in force, so two short bars in a row open no pickup (2.4); it is bar 0, so bar 1 is the first full bar, as notation numbers it. Before, the pickup was bar 1 and the MusicXML export already wrote measure 0. `index`, the play position, does not change, so saved timing maps keep working. Machine output gains `pickup` on the parse (A.7). Rejected: renumbering `index` too (every saved map would answer one bar off with an unchanged hash); a literal 0 in the bar-grid gutter. |
| An unreadable slot keeps its bar | Decided by Kevin (2026-11-10): "Barmark should not be dropping lines for a chord it can't read." Any slot that can't be read (an unknown chord symbol such as `CM7`, `CSus4`, `C69` or `C−7`, a bad note set such as `{H}`, a mark that can't be read) is still an **error**, with the same message, line, token and suggestion, so `check` still fails; but it keeps its bar as unknown harmony carrying the author's text (principle 4, 2.3, 3, A.7), which prints, renders and stays through transposition as written. Only a bar line whose structure can't be read (a stray or misplaced `\|:` or `:\|`, an unclosed or bad `_` group, a bad ending or `x N`, a rehearsal mark sharing a cell) is still excluded, because there the bar count itself is unknown. Found by porting a listening tool: a chart with `CM7` lost its whole line and played shorter than the recording. Rejected: a warning (an unreadable chord must not publish unnoticed), and keeping only unknown chord symbols (a bad note set or mark loses a line just the same). Two further rulings the same day: **transpose moves the readable chords** on a line that holds an unreadable slot (`key: C`, `\| C \| CM7 \| G \|` to D is `\| D \| CM7 \| A \|`), leaving the text as written with a warning on it, so such a line also prints in canonical form (8) and only a line excluded for its structure prints as written; and **a misplaced or bad dot** (`\| C. \|`) is the slot's error, not the structure's, since a dot never changes the bar count. |
| Stacked spellings | Decided by Kevin (2026-11-10, stem-shovel issue 16): notation programs print alterations run together ("D6 add9 omit5"), so charts arrive as `D6(omit5add9)`, `Gadd9omit3` and `F#b5(omit3)`. **Accepted, with a warning** whose suggestion is the comma-separated spelling: items run together inside one parenthesis (`D6(omit5add9)` is `D6(omit5,add9)`, and `D6(no5add9)` likewise; generally two or more valid items with no separator, each after the first starting with `add`, `omit`, `no`, `b` or `#`), and a bare `omit`/`no` trailing the chord's name, after the whole quality however it is spelled and before any parenthesis or slash bass (`Gadd9omit3` is `Gadd9(omit3)`, `Gomit5` is `G(omit5)`, `Gno5` is `G(no5)`, `CΔno3` is `CΔ(no3)`; `Cno5maj7` and `Cno3add9` stay errors) (3, A.5). The canonical printer writes the canonical form as for any alias (`D6(9,no5)`). **Not accepted:** an altered fifth before the parenthesis on a chord with no extension (`F#b5(omit3)`), since 3 keeps `Ab5` always the A♭ power chord and `Gb5(omit3)` would be ambiguous; it stays an error, now suggesting `F#(b5,omit3)` where the root carries no accidental that could be the fifth's, and, where it does, giving no suggestion and saying it is ambiguous only when the fifth reading would itself read (`Gb5(omit3)` as `G(b5,omit3)`; not `Gb5(no7)`) (A.6). Before, all three shapes were errors, and since the same day's ruling each kept its bar as unknown harmony. Rejected: splitting digits run together (`C(911)`), which reads no notation program's output and would guess. |
| An ending across lines | Decided by Kevin (2026-11-10, stem-shovel issue #16, ask 6): an ending not closed by `:\|` on its own line continues through the plain `\|` lines after it, up to its `:\|` or the next ending, so `\|1 G \| A \| B \| C \|` then `\| D :\|` is a five-bar first ending and a chart keeps four bars a row (5.1). The last ending has no `:\|` and still ends at its own line, which keeps the grammar unambiguous. Claude's rulings the same day, conservative where open: only an ending another ending follows continues, so with no ending after it nothing continues and the errors are as before (a `:\|` after the last ending stays a stray `:\|`, and the repeat still plays); text, credit, lyric-row and `---` lines may sit between an ending's lines, as between endings, and a rehearsal mark is a cell on a continuation line; only an ending of a paired repeat continues; a heading, a directive line, a `\|:` line or a bar line that can't be read ends the ending, so a time change or a repeat inside an ending is not possible, and a directive line that stops an ending continuing is an error naming it, beside the errors after it; `x N` on a continuation line is an error, as on the ending's own line; an ending before the last that reaches the next ending with no `:\|` is one error on its first line, where before it was two. Machine output gains `continues` on a continuation line (A.7); the canonical form keeps the lines as written. A chart that read cleanly before reads the same. Rejected: continuing the last ending to the section's end, which would make every line after the endings part of them. |
| The flat sixth | Decided by Kevin (2026-11-13): a user wrote `F#m(♭6)`, `F#maddb6` and `F#maddb13`, meaning F♯ A C♯ D, and barmark refused all three. `b6` is a tone a parenthesis can add, with its own canonical spelling: `F#m(b6)` prints `F#m(b6)`, never rewritten to `(b13)`, nor `(b13)` to it. What follows from the existing rules (the design's calls, 2026-11-14): as an altered tone it replaces the 6 of a sixth chord (`C6(b6)` is C E G A♭) and adds on any other; after an extension it needs no parentheses (`F#m7b6`); `C(b6,b13)` warns that the chord already contains the second. A Harte label with `b6` now converts to `(b6)` (`C:min(b6)` is `Cm(b6)`), where it became `(b13)`; naming a set of notes still writes `(b13)`, `b6` a plain tone there as `2`, `4` and `6` are (3, A.1, A.6). Claude's ruling the same day, about the flat sixth only: a Harte label with a flat sixth is never given a sixth-chord name with its sixth replaced when another name has the same notes, so `C:maj(b6,9)` is `C(b6,9)`, not `C6/9(b6)`; `C:maj6(b6)` stays `C(b6,6)`, both notes. Labels without a flat sixth convert as before (`C:7(b9,13)` is `C13(b9)`). |
| `add` before any tone | Decided by Kevin (2026-11-14), superseding the 2026-11-02 "`(addN)` in parentheses": `add` is an alias before every tone a parenthesis can add (`2 4 6 7 9 11 13 b5 #5 b6 b9 #9 #11 b13`), bare or in the parentheses, alone or in a list: `Cadd13` is `C(13)`, `Cadd#11` is `C(#11)`, `F#maddb6` and `F#m(addb6)` are `F#m(b6)`, `F#maddb13` is `F#m(b13)`, `Am(b9,add13)` is `Am(b9,13)`, and, by the existing rules, run together `D6(omit5addb6)` reads as `D6(b6,no5)` with the stacked-spelling warning (3, A.5). `(b2)`, `(#2)` and `(#4)` stay refused (Kevin, 2026-11-14: no user has asked), each now suggesting `(b9)`, `(#9)` or `(#11)`; by the design's call `(b7)` likewise suggests `(7)`, and a suggestion is offered only when it reads with the root and bass as written (A.6). Claude's rulings the same day: bare, a tone `add` newly takes is not followed by a digit (`Cadd69` stays an error, never `C9(6)`; `Cadd27` still reads `C7(2)` as before); and a bare `add` never joins an accidental to the root: `Cadd9b13`, which read as the C♭ chord `Cb13(9)`, is an error suggesting `C(9,b13)` (3, A.6); an alteration after any quality or sus with no extension suggests the parenthesised form (`Cdimb9` suggests `Cdim(b9)`). |
| `Δ9` and `Δ13` | Decided by Kevin (2026-11-14): `Δ9` and `Δ13` are `maj9` and `maj13`, with whatever follows (`CΔ9(#11)`, `DΔ9/F#`), as `Δ` and `Δ7` are `maj7` (A.5). `Δ11` stays refused: `maj11` is not a barmark chord, so there is nothing for it to be an alias of. |
| The delta after `m`, `Maj9` and `ma9`, and the triangle signs | Decided by Kevin (2026-11-18): more of the major seventh's spellings that jazz charts use. `Maj` and `ma` before 9 as before 7: `CMaj9` and `Cma9` are `Cmaj9`. The delta after the minor quality is the minor-major seventh and ninth: `CmΔ`, `CmΔ7` and `C-Δ` are `Cmmaj7`, `CmΔ9` is `Cmmaj9`. The triangle `△` (U+25B3), which notation fonts print, is the delta `Δ` (A.5). Claude's rulings the same day, following from those: the increment sign `∆` (U+2206), which a Mac's Option-J types and which looks the same, and the small triangle `▵` (U+25B5) are the delta too, read wherever `Δ` is, so an error quotes the `Δ` as it does `b` for `♭`; `Maj13` and `ma13` are `maj13`, as `Δ13` is; `CminΔ` is `Cmmaj7`, as `min` is `m` everywhere; `ma` is not an alias after `m`, `-` or `min` (`Cmma7` stays an error), so `Cma7` can never be read as a minor chord. Still refused, because there is nothing for them to be aliases of: `Δ11`, `Maj11` and `ma11` (`maj11` is not a barmark chord), and `mΔ13`, which gives the error `Cmmaj13` gives (`m` with `maj13` is not a valid combination, A.3). `CM7` keeps its "one shifted letter" rejection. `Maj` after the minor quality stays an error: Kevin decided on 2026-11-09 that barmark does not read `CmMaj7` (the listen design, §13), and `C-Maj7`, `CminMaj7` and `CmMaj9` follow it. No chord that read before changes. |

## Open questions

- More than one jump in a chart (5.2 allows one).
- Dynamics (`mf`, crescendos): note lines until real charts need them.
- Not planned as syntax (Kevin, 2026-11-01): a capo (a note line), ChordPro
  inline chords (barmark places chords in bars, not over words), and
  numerals as input. Transposition and a numerals view are tools: a
  library function and a renderer option, both reading `key:`.

---

## Appendix A — chord vocabulary

This appendix is normative. In the reference implementation the tables
below are one data file that both the parser and this page read, and every
row is a conformance test.

### A.1 Intervals

Intervals are written as scale degrees above the root: `1 b2 2 b3 3 4 b5 5
#5 b6 6 bb7 b7 7 b9 9 #9 11 #11 b13 13`. A chord's pitches are spelled from
the root's letter, so B♭m gives D♭, never C♯.

### A.2 Building blocks

| Block | Intervals |
|---|---|
| (no quality) | 1 3 5 |
| `m` | 1 b3 5 |
| `dim` | 1 b3 b5 |
| `aug` | 1 3 #5 |
| `5` | 1 5 |
| `sus2` | replaces the third with 2 |
| `sus4` | replaces the third with 4 |
| `6` | adds 6 |
| `6/9` | adds 6 9 |
| `7` | adds b7 (on `dim`, adds bb7) |
| `maj7` | adds 7 |
| `9` | adds b7 9 |
| `maj9` | adds 7 9 |
| `11` | adds b7 9 11 |
| `13` | adds b7 9 13, and 11 on a minor chord |
| `maj13` | adds 7 9 13 |
| `7alt` | adds b7, removes 5; altered fifth and ninth are left to the player |

**The eleventh rule.** A natural 11 and a major third never sound together.
So `C13` omits the 11 and `Cm13` includes it, which is the standard
convention. By the same rule, `C11` omits the third. (Approved
2026-10-31.)

### A.3 Valid combinations

| Quality | Allowed extensions | `sus` allowed |
|---|---|---|
| (none) | `6` `6/9` `7` `maj7` `9` `maj9` `11` `13` `maj13` `7alt` | with none, `7`, `9`, `13` |
| `m` | `6` `6/9` `7` `maj7` `9` `maj9` `11` `13` | no |
| `dim` | `7` | no |
| `aug` | `7` `maj7` | no |
| `5` | none (add tones in parentheses) | no |

Any other combination is an **error**.

### A.4 Common symbols, spelled on C

| Symbol | Pitches | Symbol | Pitches |
|---|---|---|---|
| `C` | C E G | `C9` | C E G B♭ D |
| `Cm` | C E♭ G | `Cmaj9` | C E G B D |
| `Cdim` | C E♭ G♭ | `Cm9` | C E♭ G B♭ D |
| `Caug` | C E G♯ | `C11` | C G B♭ D F |
| `Csus2` | C D G | `Cm11` | C E♭ G B♭ D F |
| `Csus4` | C F G | `C13` | C E G B♭ D A |
| `C5` | C G | `Cm13` | C E♭ G B♭ D F A |
| `C6` | C E G A | `Cmaj13` | C E G B D A |
| `Cm6` | C E♭ G A | `C9sus4` | C F G B♭ D |
| `C6/9` | C E G A D | `C7(b9)` | C E G B♭ D♭ |
| `C7` | C E G B♭ | `C7(#9)` | C E G B♭ D♯ |
| `Cmaj7` | C E G B | `C7(#11)` | C E G B♭ F♯ |
| `Cm7` | C E♭ G B♭ | `C7(b13)` | C E G B♭ A♭ |
| `Cmmaj7` | C E♭ G B | `C7alt` | C E B♭ + altered tones open |
| `Cdim7` | C E♭ G♭ B𝄫 | `C(9)` | C E G D |
| `Cm7(b5)` | C E♭ G♭ B♭ | `C5(7)` | C G B♭ |
| `Caug7` | C E G♯ B♭ | `C/E` | C E G, bass E |
| `C7sus4` | C F G B♭ | `C/Bb` | C E G B♭, bass B♭ |

### A.5 Aliases

Accepted on input, printed canonically:

| Accepted | Canonical |
|---|---|
| `min`, `-` | `m` |
| `maj` alone (`Cmaj`) | nothing (`C`) |
| `°` | `dim` |
| `°7` | `dim7` |
| `+` | `aug` |
| `+7` | `aug7` |
| `sus` | `sus4` |
| `Maj7`, `ma7`, `Δ`, `Δ7` | `maj7` |
| `Δ9`, `Δ13`, `Maj9`, `ma9`, `Maj13`, `ma13`, with whatever follows (`CΔ9(#11)`, `DΔ9/F#`, `CMaj9(#11)`) | `maj9`, `maj13` (`Cmaj9(#11)`, `Dmaj9/F#`) |
| `Δ`, `Δ7`, `Δ9` after `m`, `-` or `min` (`CmΔ`, `C-Δ7`, `CminΔ9`), with whatever follows | `mmaj7`, `mmaj9` (`Cmmaj7`, `Cmmaj9`) |
| `∆` (the increment sign, a Mac's Option-J), `△`, `▵` | `Δ` (`C∆7` is `Cmaj7`, `Cm△` is `Cmmaj7`) |
| `ø`, `ø7` | `m7(b5)` |
| `m(maj7)`, `minmaj7` | `mmaj7` |
| `add` before any tone a parenthesis can add (`add9`, `add13`, `addb6`, `add#11`), bare or in the parentheses, alone or in a list (`Cadd13`, `F#maddb6`, `(b9,add11)`); bare, a tone other than `2`, `4`, `9`, `11` not followed by a digit (3) | the tone in the parentheses (`C(13)`, `F#m(b6)`, `(b9,11)`) |
| `7b9`, `m7b5`, `m7b6` (alteration after an extension) | `7(b9)`, `m7(b5)`, `m7(b6)` |
| groups in a row (`(b9)(#11)`, Logic Pro) | one group (`(b9,#11)`) |
| `(5)` on a bare root (`F#(5)`, `F#(5,7)`) | `5` (`F#5`, `F#5(7)`) |
| `(omit3)`, `(omit 3)`, `(omit5)`, `(omit 5)` | `(no3)`, `(no5)` |
| items run together in a parenthesis (`D6(omit5add9)`, `C7(b9#11)`; Dorico and other notation programs), with a warning suggesting `D6(omit5,add9)` | one list (`D6(9,no5)`, `C7(b9,#11)`) |
| a bare `omit`/`no` after the quality (`Gadd9omit3`, `Gomit5`, `Gno5`), with a warning suggesting `Gadd9(omit3)`, `G(omit5)`, `G(no5)` | in the parentheses (`G5(9)`, `G(no5)`) |
| `(no3)` on a triad (`C(no3)`, `Cm(no3)`) | `5` (`C5`) |
| `♯`, `♭` | `#`, `b` |

### A.6 Rejected, with a suggestion

| Input | Why | Suggestion |
|---|---|---|
| `M`, `M7`, `CM` | one shifted letter from `m` | `maj7`, or `C` |
| `C2`, `C4` | means sus2 in some traditions and add9 in others | `Csus2` or `C(9)` |
| lowercase root (`d`) | ambiguous with prose | `D` |
| double accidentals (`Cbb`) | never needed for a root | the enharmonic root |
| German `H` | ambiguous with B | `B` |
| an altered fifth before the parenthesis on a chord with no extension (`F#b5(omit3)`) | an alteration without parentheses goes only after an extension (3) | `F#(b5,omit3)`; none where the root's accidental could be the fifth's, said to be ambiguous only when the fifth reading would itself read (`Gb5(omit3)`, as `G(b5,omit3)`; `Gb5(no7)` keeps its plain error) |
| any other alteration after a quality or `sus` with no extension (`Cmb6`, `Cmb13`, `Cdimb9`, `Csus4b9`) | the same (3); `Cb6`, `Ab9`, `Bb13` are chords on flat roots, never an error | `Cm(b6)`, `Cm(b13)`, `Cdim(b9)`, `Csus4(b9)`; none where the root's accidental could be the alteration's |
| `(b2)`, `(#2)`, `(#4)` (`F#m(b2)`, also `addb2`) | not tones a parenthesis can add | `(b9)`, `(#9)`, `(#11)` (`F#m(b9)`) |
| `(b7)` | tone `7` is already the flat seventh | `(7)` |
| several in one list (`C7(b2,#4)`) | as above | each replaced (`C7(b9,#11)`); none when the symbol would still not read (`C(b2,x)`) |
| a bare `add` between a root with no accidental and an alteration (`Cadd9b13`, `Cadd13b9`) | taking the `add` out would join the alteration's accidental to the root (`Cb13`) (3) | the items in one parenthesis (`C(9,b13)`, `C(b9,13)`), when that reads with the root and bass as written, refused tones replaced by their counterparts (`Cadd9#4` suggests `C(9,#11)`); none for `Cadd9b13bm7` |
| a bare `add` and an alteration that don't read on another root or quality (`Bbadd9b13`, `Cmadd9b13`) | the alteration goes in the parenthesis with the `add`'s tone (3) | `Bb(9,b13)`, `Cm(9,b13)` |

### A.7 Machine output

Each slot parses to one record:

| Field | Meaning |
|---|---|
| `kind` | `chord`, `notes`, `nc`, `unknown`, `silence` |
| `root` | spelled root: the chord's root, the `!` note of a note set, or empty for an unmarked set |
| `intervals` | the chord's intervals, after every rule above |
| `pitches` | spelled pitch classes, or pitches with octaves for note sets |
| `bass` | spelled bass note: the slash bass, the first note of a set, otherwise the root |
| `alteredOpen` | true for `7alt` |
| `elided` | on a section occurrence: true when `->` cut its last bar (false when play stopped before that bar) |
| `form` | on a section occurrence: which distinct section it plays, numbered from 0 in order of first appearance; a replay shares its written section's number, so hosts can label form (A, B, A, B, C) |
| `parts` | on a chord: the canonical root, quality, extension, sus, tones (in canonical order) and bass its spelling is built from; empty for a note set |
| `tempo` | on a played bar: the steady tempo, or empty when unknown |
| `time` | on a played bar in a one-bar meter (2.4): the meter of the `time:` in force, whose beat `tempo` counts; absent on any other bar |
| `tempoChange` | on a played bar inside a rit. or accel.: its `kind` (`rit` or `accel`), `from` (the steady tempo) and `to` (the target, or empty when open); empty outside one |
| `swingPercent` | on a played bar and a directive: the swing amount in force (50 to 75), or empty for the bare word (66.7) and for `straight` |
| `written` | on a played bar: its number as written, 0 for a pickup (2.4), else counting each written bar once in written order from 1 (`%` included, `...` not). A repeat or replay plays its bars under the numbers they were written with, and a bar line excluded for an error in its structure (2.3) still counts its bars, so the numbers after it hold |
| `firstWritten` | on a bar line in the parse tree, and on a bar line excluded for an error: the written number of its first bar (0 for the pickup), as `written` counts, whether or not any pass plays it; every line of a system that has one has the same; absent on a line that writes no bar, and on a line of a system whose bars the numbering does not count (a one-line system whose line is dropped, a system whose reference line writes none, a system with no reference line whose counted line is a dropped bar line), and on a line past the lines a part of a many-part chart reads (the parser's expansion limit) |
| `pageShift` | on a section heading in the parse tree: what to add to the `firstWritten` of the bar lines drawn under it for their bars' numbers on the page, where a replay heading that a pass plays counts as its section written again in its place; absent when 0, and on a heading no bar line is drawn under (one with no bars of its own that no pass plays as a replay) |
| `pickup` | on the parse: true when the chart's first written bar is a pickup (2.4), written bar 0; `opensWithPickup` gives the same from the played bars |
| `rehearsal` | a cell in the parse tree that is a mark (2.5), with its `label`; on a played bar, the label of the mark just before it, or absent |
| `words` | on a cell and a played bar: each `text` with `at`, the slot it sits before (the slot count for after the last), or absent when none |
| `ending` | on a bar line in the parse tree: the passes an ending plays on (`[1]`, `[1, 2, 3]`), or empty |
| `continues` | on a bar line in the parse tree that an ending continues onto (5.1): that ending's passes; absent on every other line |
| `direction` | a cell in the parse tree that is a mark between bars (5.2): `segno`, `coda`, `to coda`, `fine`, or a `jump` with `to` (`start` for `D.C.`, `segno` for `D.S.`) and `al` (`fine`, `coda`, or empty when it plays to the end) |
| `repeat` | on a bar line, section or repeat bracket in the parse tree: a count, or `open` for `x ...` |
| `text` | on an `unknown` slot that can't be read (2.3): the slot as written (`CM7`, `+?`), a dotted member's dot left off; absent for a written `?` |
| `harte` | the Harte label: `C:7(b9)`, `N` for N.C. and silence (`--`), `X` for `?`; a tone the chord leaves out is marked `*` (`C:7(*3)`) |
| `voicing` | on a chord slot: the note set written after its name (4.2), or absent |
| `articulation` | on a chord slot: `accent` (`>`) or `hit` (`^`), or absent |
| `push` | on a chord, `N.C.` or `--` slot: `eighth` (`<`) or `sixteenth` (`<<`), or absent |
| `pedal` | on a chord slot: `press` (`+`) or `release` (`*`), or absent; `pedalStates` gives whether the pedal is down at the end of each slot, in play order |
| `dotted` | on a group member: `true` when dotted (2.2), or absent; `memberShares` gives each member's share of the slot |
| `lineName` | on a labelled bar line: the part's line it is (`RH`), as first written; absent on a bare line |
| `lines` | on a declared part: its line names in score order, present when it writes lines, with `""` first for a bare line written beside them (7.6); on a played bar's part entry (and an extracted part's bar), one entry per line playing there (`name`, `line`, `slots`, `words`), the part's `slots` being its first playing line's |
| `part` | on the parse: the chart's one part, its `name`, `label`, `instrument` and `clef` (each absent when not written), or empty when it names none or several (deprecated: use `parts`) |
| `credits` | on the parse: `composer`, `lyricist`, `arranger` and `copyright`, each a list of the credit lines' values in written order, empty when none is written |
| `parts` | on the parse: every declared part in score order; on a played bar of a multi-part chart, one entry per part (its `line`, `slots` and `words`), or empty where that part is tacet |
| `lyrics` | on a played bar: one entry per verse and part it sings (7.7), in verse order then score order, with its `verse`, the `part` singing (absent when no part sings) and its `syllables`, each with `at` (its onset in whole notes from the bar's start), the `syllable` and `note` (true when a note of the singing line starts there); absent when none |
| `sings` | on each declared part that sings (7.7): the line whose notes carry its syllables, `""` for its bare line; absent when it writes no notes |
| `tacet` | on a played bar of a multi-part chart: true when the first part is tacet there (its slots then read `N.C.`) |
| `source` | the symbol as written |

The bass note counts among the chord's pitches: `C/Bb` contains B♭. For
note sets, the Harte label uses the marked root when there is one
(`{D E! G}` → `E:1(b3,b7)/b7`). Otherwise it uses the bass, because Harte
requires a root: `{C E F# B}` → `C:1(3,#4,7)`. That is a representation, not
a claim about the chord's name.
