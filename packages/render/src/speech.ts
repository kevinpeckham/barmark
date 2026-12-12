/**
 * Spoken names: how a screen reader reads a chart as music. Built from the
 * parsed structure, never from the symbol's text.
 */
import {
	type ChordParts,
	type ChordRecord,
	type Direction,
	degreeOf,
	type Key,
	type SimpleSlot,
	type Slot,
	type Syllable,
} from "barmark";
import type { CellModel, DiagramEntry, PlayedNumber } from "./types.js";

const NUMBERS: Record<string, string> = {
	"1": "one",
	"2": "two",
	"3": "three",
	"4": "four",
	"5": "five",
	"6": "six",
	"7": "seven",
	"9": "nine",
	"11": "eleven",
	"13": "thirteen",
};
const QUALITY: Record<ChordParts["quality"], string> = {
	"": "",
	m: "minor",
	dim: "diminished",
	aug: "augmented",
	"5": "five",
};
const EXTENSION: Record<NonNullable<ChordParts["extension"]>, string> = {
	"6": "six",
	"6/9": "six nine",
	"7": "seven",
	maj7: "major seven",
	"9": "nine",
	maj9: "major nine",
	"11": "eleven",
	"13": "thirteen",
	maj13: "major thirteen",
	"7alt": "seven altered",
};
const SUS: Record<NonNullable<ChordParts["sus"]>, string> = { sus2: "sus two", sus4: "sus four" };
const GROUPS: Record<number, string> = {
	2: "duplet",
	3: "triplet",
	4: "quadruplet",
	5: "quintuplet",
	6: "sextuplet",
};

const number = (n: string) => NUMBERS[n] ?? n.split("").join(" ");
const ACCIDENTAL: Record<string, string> = {
	"#": " sharp",
	"##": " double sharp",
	b: " flat",
	bb: " double flat",
};

/** `F#` → "F sharp", `E1` → "E one". */
function speakPitch(label: string): string {
	const m = /^([A-G])(##|bb|#|b)?(-?\d+)?$/.exec(label);
	if (!m) return label;
	const octave =
		m[3] === undefined
			? ""
			: ` ${m[3].startsWith("-") ? "minus " : ""}${number(m[3].replace("-", ""))}`;
	return `${m[1]}${ACCIDENTAL[m[2] ?? ""] ?? ""}${octave}`;
}

/** `b9` → "flat nine"; a natural tone is added: `9` → "add nine". */
const LEFT_OUT: Record<string, string> = { no3: "no third", no5: "no fifth" };

function speakTone(tone: string): string {
	if (LEFT_OUT[tone]) return LEFT_OUT[tone];
	const m = /^(#|b)?(\d+)$/.exec(tone);
	if (!m) return tone;
	return `${m[1] ? (m[1] === "#" ? "sharp" : "flat") : "add"} ${number(m[2] ?? "")}`;
}

function speakParts(p: ChordParts): string {
	return [
		speakPitch(p.root),
		QUALITY[p.quality],
		p.extension ? EXTENSION[p.extension] : "",
		p.sus ? SUS[p.sus] : "",
		...p.tones.map(speakTone),
		p.bass ? `over ${speakPitch(p.bass)}` : "",
	]
		.filter(Boolean)
		.join(" ");
}

/** A note set: "note E", "notes D, E (root), G". */
function speakNotes(record: ChordRecord): string {
	const labels = record.canonical
		.replace(/^\{|\}$/g, "")
		.split(/\s+/)
		.filter(Boolean);
	const spoken = labels.map((l) =>
		l.endsWith("!") ? `${speakPitch(l.slice(0, -1))} (root)` : speakPitch(l),
	);
	return `${spoken.length === 1 ? "note" : "notes"} ${spoken.join(", ")}`;
}

/** "five", "flat seven": a root's degree in a key. */
function speakDegree(root: string, key: Key): string {
	const d = degreeOf(root, key);
	if (!d) return "";
	const accidental = ACCIDENTAL[(d.alter < 0 ? "b" : "#").repeat(Math.abs(d.alter))] ?? "";
	return `${accidental.trim()} ${number(String(d.degree))}`.trim();
}

/** A chord's name; with a key, its degree first: "five, A seven". */
export function speakChord(record: ChordRecord, key?: Key): string {
	if (record.kind === "notes" || !record.parts) return speakNotes(record);
	const degree = key ? speakDegree(record.parts.root, key) : "";
	return `${degree ? `${degree}, ` : ""}${speakParts(record.parts)}`;
}

/**
 * The notes of a bar's chord symbols, as a focused bar describes them: each
 * chord as a bar says it, then its notes as the parser spells them, in slot
 * order: "C seven: C, E, G, B flat; F over A: F, A, C".
 */
export function speakChordNotes(records: ChordRecord[], key?: Key): string {
	return records
		.map((r) => `${speakChord(r, key)}: ${r.pitches.map(speakPitch).join(", ")}`)
		.join("; ");
}

/** A diagram with no shape, shown in its frame and said in its label. */
export const UNPLAYABLE = "not playable in standard tuning";
/** A written voicing the diagram replaced with the name's shape, shown under the name and said in its label. */
export const VOICING_REPLACED = "written voicing doesn't fit standard tuning";
/** What a diagram can't show, said after its strings. */
const CAVEAT = {
	shell: ", altered tones not shown",
	"voicing-replaced": `, ${VOICING_REPLACED}`,
} as const;

/**
 * A chord diagram aloud: the chord as a bar says it (its degree first when a
 * key is passed, its written voicing after), then its strings low to high,
 * whatever the hand: "A minor: muted, open, 2, 2, 1, open". One with no
 * shape says why: "C major seven, written voicing: not playable in
 * standard tuning". A voicing the diagram replaced is not said as voiced: the
 * strings do not play those notes.
 */
export function speakDiagram(entry: DiagramEntry, key?: Key): string {
	const name = speakChord(entry.chord, key);
	if (!entry.shape) return `${name}${entry.voicing ? ", written voicing" : ""}: ${UNPLAYABLE}`;
	const shown = entry.caveat !== "voicing-replaced";
	const voiced =
		entry.voicing && shown ? `${name} voiced ${entry.voicing.pitches.join(" ")}` : name;
	const strings = entry.shape.frets.map((f) => (f < 0 ? "muted" : f === 0 ? "open" : String(f)));
	return `${voiced}: ${strings.join(", ")}${entry.caveat ? CAVEAT[entry.caveat] : ""}`;
}

const PUSHED = { eighth: "pushed", sixteenth: "pushed a sixteenth" } as const;

/** A chord with its voicing and articulation: "accented D", "G short hit", "C major seven voiced E3 G3". */
function speakChordSlot(slot: Extract<Slot, { kind: "chord" }>, key?: Key): string {
	const name = speakChord(slot.chord, key);
	const voiced = slot.voicing ? `${name} voiced ${slot.voicing.pitches.join(" ")}` : name;
	if (slot.articulation === "accent") return `accented ${voiced}`;
	return slot.articulation === "hit" ? `${voiced} short hit` : voiced;
}

const PEDALLED = { press: "pedal", release: "pedal up" } as const;

export function speakSlot(slot: Slot, key?: Key): string {
	const unpushed = speakUnpushed(slot, key);
	const said = "push" in slot && slot.push ? `${unpushed} ${PUSHED[slot.push]}` : unpushed;
	const dotted = "dotted" in slot && slot.dotted ? `${said} dotted` : said;
	return slot.kind === "chord" && slot.pedal ? `${PEDALLED[slot.pedal]} ${dotted}` : dotted;
}

/** "triplet: C, D, E"; a dotted figure is its members: "C dotted, D". */
function speakGroup(members: SimpleSlot[], key?: Key): string {
	const said = members.map((m) => speakSlot(m, key)).join(", ");
	if (members.some((m) => m.dotted)) return said;
	return `${GROUPS[members.length] ?? `group of ${members.length}`}: ${said}`;
}

function speakUnpushed(slot: Slot, key?: Key): string {
	switch (slot.kind) {
		case "chord":
			return speakChordSlot(slot, key);
		case "hold":
			return "hold";
		case "nc":
			return "no chord";
		case "silence":
			return "stop";
		case "unknown":
			return slot.text === undefined ? "unknown chord" : `unreadable: ${shortUnread(slot.text)}`;
		case "group":
			return speakGroup(slot.members, key);
	}
}

/**
 * How much of an unreadable slot's text is drawn and said. The longest
 * chord or note set a chart plausibly writes is about 30 characters
 * (`{Bb2 F3 D4 A4 C5 E5}`, `C7(b9,#11,b13)/Bb`), so 64 keeps every
 * real one, typo and all, and is enough to know a longer one by. Each `%`
 * and replay draws the slot again: a token of 100,000 characters copied
 * 5,000 times asked for a billion characters.
 */
const UNREAD_SHOWN = 64;

/** An unreadable slot's text as drawn and said: whole up to 64 characters, else the first 64 (never half of a surrogate pair) and "…". */
export const shortUnread = (text: string): string =>
	text.length > UNREAD_SHOWN
		? `${text.slice(0, UNREAD_SHOWN).replace(/[\uD800-\uDBFF]$/, "")}…`
		: text;

/** A run longer than is shown, between spaces, quotes, colons or the mark of a run already shortened. */
const LONG_RUN = new RegExp(`[^\\s":…]{${UNREAD_SHOWN + 1},}`, "g");

/** The last message shortened, and what it became: a replay asks again for the same one, its title and its spoken error both. */
let shortened: [string, string | undefined, string] = ["", undefined, ""];

/** An unreadable slot's message with its text, and any long piece of it the message quotes, shortened as the text is. */
export function shortUnreadMessage(message: string, text: string | undefined): string {
	const [m, t, short] = shortened;
	if (m === message && t === text) return short;
	const whole =
		text && text.length > UNREAD_SHOWN ? message.split(text).join(shortUnread(text)) : message;
	shortened = [message, text, whole.replace(LONG_RUN, (run) => shortUnread(run))];
	return shortened[2];
}

/** "segno", "to coda", "dal segno al coda", "da capo al fine". */
function speakDirection(d: Direction): string {
	if (d.kind !== "jump") return d.kind;
	return `${d.to === "start" ? "da capo" : "dal segno"}${d.al ? ` al ${d.al}` : ""}`;
}

/** A bar's number: as written (null when it has none), or its played numbers, one a pass. */
export type BarName = number | null | readonly PlayedNumber[];

const about = (p: PlayedNumber) => `${p.approximate ? "about " : ""}${p.bar}`;
const aboutBar = (p: PlayedNumber) => `${p.approximate ? "about " : ""}bar ${p.bar}`;

/**
 * Played numbers aloud: "bar 1", "bar 1 and bar 5", "bars 1, 5 and 9",
 * "bars 9 to 37, 8 times"; after a vamp "about bar 11", and with every pass
 * after it "about bars 2, 3 and 4"; the pickup first, "pickup, then bar 2";
 * "bar" when no pass plays it.
 */
function playedLabel(passes: readonly PlayedNumber[]): string {
	const [first, ...rest] = passes;
	const last = rest.at(-1);
	if (!first) return "bar";
	if (first.bar === 0) return rest.length ? `pickup, then ${playedLabel(rest)}` : "pickup";
	if (!last) return aboutBar(first);
	if (passes.every((p) => p.approximate))
		return `about ${barsLabel(passes.map((p) => ({ bar: p.bar, approximate: false })))}`;
	if (rest.length === 1) return `${aboutBar(first)} and ${aboutBar(last)}`;
	return barsLabel(passes);
}

/** Two passes or more as one list: "bars 9 and 10", "bars 1, 5 and 9", "bars 9 to 37, 8 times". */
function barsLabel(passes: readonly PlayedNumber[]): string {
	const [first, second, third] = passes;
	const last = passes.at(-1);
	if (!first || !second || !last) return "bar";
	if (passes.length === 2) return `bars ${about(first)} and ${about(last)}`;
	if (third && passes.length === 3)
		return `bars ${about(first)}, ${about(second)} and ${about(third)}`;
	return `bars ${about(first)} to ${about(last)}, ${passes.length} times`;
}

/** What a bar is called aloud: "pickup" for bar 0, "bar" with no number, else "bar 9"; played numbers as `playedLabel` says them. */
export function barLabel(barNumber: BarName): string {
	if (typeof barNumber === "object" && barNumber !== null) return playedLabel(barNumber);
	if (barNumber === 0) return "pickup";
	return barNumber === null ? "bar" : `bar ${barNumber}`;
}

/** "bar 9: G, hold, D, hold"; a pickup (bar 0) says "pickup"; a fermata is held until cued. With `numerals`, each chord's degree comes first. */
export function speakBar(barNumber: BarName, cell: CellModel, numerals = false): string {
	if (cell.kind === "fermata") return "fermata: hold until cued";
	if (cell.kind === "direction") return speakDirection(cell.direction);
	if (cell.kind === "rehearsal") return `rehearsal ${cell.label}`;
	const bar = barLabel(barNumber);
	if (cell.simile === true) return `${bar}: each part repeats its bar before`;
	const meter = cell.meter ? `, in ${cell.meter.n}/${cell.meter.d}` : "";
	const cut = cell.cut ? ", cut on this pass" : "";
	const words = (at: number) =>
		(cell.words ?? []).filter((w) => w.at === at).map((w) => `“${w.text}”`);
	const slots = cell.slots.map((s, i) =>
		[...words(i), speakSlot(s, numerals ? cell.key : undefined)].join(" "),
	);
	const spoken = [...slots, ...words(cell.slots.length)].join(", ");
	return `${bar}${meter}: ${spoken}${cut}`;
}

/** A verse's syllables as words: "maz-ing"; elided syllables apart, a held one silent. */
function speakSyllables(syllables: Syllable[]): string {
	let words = "";
	for (const s of syllables)
		if (s.kind === "sung") words += `${s.parts.join(" ")}${s.continues ? "-" : " "}`;
	return words.trim();
}

/**
 * The words on a bar, each verse's: `sung “maz-ing”` (or `words “…”` in a
 * lyric row on no melody), or with several verses `verse 1 “maz-ing”,
 * verse 2 “grace that”`. Empty when nothing is sung there.
 */
export function speakVerses(
	verses: { verse: number; syllables: Syllable[] }[],
	numbered: boolean,
	label: "sung" | "words",
): string {
	return verses
		.map((v) => ({ verse: v.verse, words: speakSyllables(v.syllables) }))
		.filter((v) => v.words)
		.map((v) => `${numbered ? `verse ${v.verse}` : label} “${v.words}”`)
		.join(", ");
}
