/** Reads a MusicXML score-partwise into parts, lines and marks at exact positions. */
import { type Credits, type Key, MAX_LINES, type Meter, parseMeter } from "barmark";
import { pushAll } from "../arrays.js";
import { MODE_FIFTHS } from "../measure-xml.js";
import { cmp, type Frac, frac, minus, pickupMeter, plus, ZERO } from "../rhythm.js";
import { writtenPitch } from "../written.js";
import { moveLeadJumps } from "./lead.js";
import type { Losses } from "./losses.js";
import { pitchName, type Respell } from "./spell.js";
import { child, children, textOf, type XNode } from "./tree.js";

export type Attack = {
	at: Frac;
	length: Frac;
	kind: "notes" | "slash" | "rest";
	pitches: Pitch[];
	tieIn: boolean;
	tieOut: boolean;
	fermata: boolean;
	lyrics: Lyric[];
	/** Under a respelled key, the respelling its pitches were named by (`keyOf`); none otherwise. */
	respell?: Respell;
};

/** A spelled pitch: a name and its octave as spelled. */
type Spelled = { name: string; octave: number };

/**
 * A note's pitch. Under a respelled key it carries both its spellings,
 * as read and moved twelve fifths by the respelling's step: alone it is
 * written as `name` (`soundingPitch`), in a chord symbol's voicing with
 * the chord's choice (`voicedPitches`).
 */
export type Pitch = Spelled & { root: boolean; spellings?: { plain: Spelled; moved: Spelled } };

/**
 * A `<lyric>` on a note: its verse, where it falls in its word, its
 * syllables (several when elided; none for a held note's lyric, which has
 * only an `<extend>`), and whether an extend holds it over the notes after.
 */
export type Lyric = {
	verse: number;
	syllabic: "single" | "begin" | "middle" | "end";
	parts: string[];
	extend: boolean;
};

/** A `<harmony>` where it falls; `respell`, under a respelled key, the respelling its names are read by (`keyOf`). */
export type HarmonyMark = { at: Frac; node: XNode; respell?: Respell };

export type Mark = {
	at: Frac;
	kind: "words" | "rehearsal" | "segno" | "coda" | "metronome" | "sound" | "swing";
	placement: "above" | "below" | null;
	bold: boolean;
	/** In a direction of the whole score (MusicXML's `system`), as the export writes headings, tempo and jumps. */
	system: boolean;
	text: string;
	node: XNode;
	/** Written at offset 0 before any note, rest, harmony or forward of its measure, as Dorico writes a jump (`lead.ts`). */
	lead?: boolean;
	/** A lead jump, To Coda or Fine that acts on entering its measure, before it plays: the measure before closes a repeat (`lead.ts`). */
	enter?: boolean;
};

export type ReadMeasure = {
	number: string;
	/**
	 * The measure's `text` attribute, null when it has none: in barmark's own
	 * export, the bar's number on the page (grammar A.7; the export's
	 * `Measure.shown`), not its written number. The chart the import writes
	 * numbers its own bars, so only the tests read it.
	 */
	shown: string | null;
	length: Frac;
	implicit: boolean;
	time: Meter | null;
	/** A bar of its own meter: a `<time>` that reverts on the next measure, or an implicit pickup in the running meter's beat unit; null when it is neither, or the length isn't expressible. */
	oneBar: Meter | null;
	key: Key | null;
	/** A `<key>` here whose tonic a chart can't write (`key:` takes one sharp or flat) even respelled, left out. */
	keyLost?: true;
	repeatStart: boolean;
	repeatEnd: { times: number } | null;
	ending: { numbers: number[]; start: boolean; stop: boolean; discontinue: boolean } | null;
	fermataEnd: boolean;
	marks: Mark[];
	harmonies: HarmonyMark[];
	/** One line per place in the design's staff/voice table; an empty list rests the measure. */
	lines: Attack[][];
};

export type ReadPart = {
	id: string;
	name: string;
	abbreviation: string | null;
	instrumentName: string | null;
	midiProgram: number | null;
	staves: number;
	/** The part's `<instrument-sound>` (`voice.vocals`), null when none. */
	sound: string | null;
	/** A lyric row's staff (barmark's `<?barmark lyrics?>`, or MuseScore's copy of one): its words come in as lyric rows. */
	lyricStaff: boolean;
	/** barmark's marks on the part's first measure (`<?barmark lines?>`: `"lines"`); none in another program's file. */
	marks?: string[];
	/** Distinct staff/voice pairs seen; more than four cannot be lines. */
	voices: number;
	transpose: { chromatic: number; octave: number; diatonic: number | null };
	measures: ReadMeasure[];
	/** The measures holding marks barmark can't write, by kind; the part's import reports them. */
	unread: Record<LeftOut, string[]>;
	/** Meters barmark can't write: losses of the whole score, reported once (`reportMeters`). */
	meterLosses: MeterLoss[];
};

/** A meter barmark can't write, in a measure (`at`, its index in the part). */
export type MeterLoss = { measure: string; at: number; message: string };

const KEY_LOST = "keys whose tonic a chart can't write left out";

/**
 * Keys left out (`keyLost`), where the chart would have written them: the
 * score's key at a measure is the first part's that has one there, so a
 * key left out is a loss only when no part before has a key at that
 * measure, and only in a part the chart imports.
 */
export function reportKeys(parts: ReadPart[], imported: Set<ReadPart>, losses: Losses): void {
	const count = parts.reduce((n, p) => Math.max(n, p.measures.length), 0);
	for (let i = 0; i < count; i++) {
		const decides = parts.find((p) => p.measures[i]?.key || p.measures[i]?.keyLost);
		const m = decides?.measures[i];
		if (decides && m?.keyLost && imported.has(decides))
			losses.add("keys", KEY_LOST, decides.name, m.number);
	}
}

/**
 * The meters barmark can't write, in the parts imported: a loss of the
 * whole score, reported once per measure and message, with no part.
 */
export function reportMeters(parts: ReadPart[], losses: Losses): void {
	const seen = new Set<string>();
	for (const { measure, message } of parts.flatMap((p) => p.meterLosses)) {
		const key = `${measure}\u0000${message}`;
		if (seen.has(key)) continue;
		seen.add(key);
		losses.add(`meter ${message}`, message, undefined, measure);
	}
}

export type ReadScore = {
	title: string | null;
	credits: Credits;
	software: string | null;
	parts: ReadPart[];
};

const STEPS = "CDEFGAB";
const DEFAULT_METER: Meter = { n: 4, d: 4 };

const num = (s: string, fallback = 0): number => {
	const n = Number(s);
	return s.trim() !== "" && Number.isFinite(n) ? n : fallback;
};
const sameMeter = (a: Meter | null, b: Meter | null) => a?.n === b?.n && a?.d === b?.d;
const barOf = (m: Meter): Frac => frac(4 * m.n, m.d);

/** A part's state while its measures are read. */
type PartState = {
	id: string;
	name: string;
	divisions: number;
	meter: Meter;
	/** Meters barmark can't write (a `<time>`, kept out of `meter`, or a pickup's length): the measure's number and the loss. */
	meterLosses: MeterLoss[];
	/** The index of the measure being read. */
	at: number;
	declaredStaves: number;
	chromatic: number;
	diatonic: number | null;
	octave: number;
	/**
	 * Under a key respelled as the one a chart can write (`keyOf`), the
	 * respelling the part's names are read by; null from any other `<key>`
	 * with fifths on.
	 */
	respell: Respell | null;
	/** `staff|voice` in order of first appearance. */
	places: string[];
	/** The same places, to look up. */
	placed: Set<string>;
	/** Lyric `number`s as verses: a whole number as itself, any other from the next free number in order of first appearance. */
	verses: Map<string, number>;
	/** The verses those numbers took, kept as they're taken: rebuilding it for each new number would grow with the square of the verses. */
	taken: Set<number>;
	/** No verse below this is free: the search for the next free number starts here, so it never walks the taken ones again. */
	free: number;
	/** The lines of the staff (`<staff-lines>`), null when not given. */
	staffLines: number | null;
	/** Measures holding marks the import leaves out, by kind of mark. */
	unread: Record<LeftOut, Set<string>>;
};

/** Marks barmark can't write, each kind reported as one loss per part. */
export const LEFT_OUT = {
	pedal: "pedal marks left out",
	dynamics: "dynamics left out",
	frames: "chord diagrams left out",
	capo: "capo left out",
	fermatas: "fermatas within a bar left out",
	accents: "accents and articulations left out",
	slurs: "slurs and ornaments left out",
	grace: "grace notes left out",
	passes: "ending numbers past 999 left out",
	octaves: "notes outside the octaves a chart writes (0 to 8) left out",
} as const;

export type LeftOut = keyof typeof LEFT_OUT;

/** Marks on the notes alone: not worth reporting when the part's notes are left out. */
export const ON_NOTES: readonly LeftOut[] = ["accents", "slurs", "grace", "octaves"];

/** `<notations>` children that are slurs, ornaments and the like. */
const SLURS = [
	"slur",
	"ornaments",
	"technical",
	"arpeggiate",
	"non-arpeggiate",
	"glissando",
	"slide",
];

const lose = (p: PartState, kind: LeftOut, measure: string) => p.unread[kind].add(measure);

/** A measure as read, before its voices become lines. */
type RawMeasure = Omit<ReadMeasure, "lines"> & { voices: Map<string, Attack[]> };

/** `begun`: a note, rest, harmony or forward has been read; a mark at offset 0 before it is the measure's `lead`. */
type Cursor = { at: Frac; end: Frac; last: Attack | null; begun: boolean };

/** Whether a mark at `at` comes before anything the measure plays. */
const leads = (cur: Cursor, at: Frac) => !cur.begun && cmp(at, ZERO) === 0;

/** Whether a note set can write the pitch: octaves 0 to 8 (grammar 4), judged as spelled. */
const writable = (pitch: { octave: number }) => pitch.octave >= 0 && pitch.octave <= 8;

/** The part's diatonic step: as given, or the nearest to its semitones. */
const diatonicOf = (p: PartState) => p.diatonic ?? Math.round((p.chromatic * 7) / 12);

/** `chosen`, unless a note set can't write its octave and can write `other`'s (C0 and B#-1): the same sound. */
const inOctaves = (chosen: Spelled, other: Spelled) =>
	writable(chosen) || !writable(other) ? chosen : other;

/** How many sharps or flats a name needs. */
const marks = (p: { alter: number }) => Math.abs(p.alter);

/**
 * The spelled name of a pitch at its sounding place, through the part's
 * transposition. Under a respelled key a note alone keeps the writer's
 * spelling moved with the key (the written key's function, as a program
 * spells a transposed part), unless that needs two or more sharps or flats
 * and the name as read needs fewer (an alto's written E in G♭ major is G,
 * not F𝄪); both spellings go with it, for a chord's voicing to choose.
 */
function soundingPitch(note: XNode, p: PartState): Omit<Pitch, "root"> {
	const alter = Math.round(num(textOf(child(note, "pitch"), "alter")));
	const pitch = child(note, "pitch");
	const step = textOf(pitch, "step");
	const written = {
		step: STEPS.includes(step) && step !== "" ? step : "C",
		alter,
		octave: num(textOf(pitch, "octave"), 4),
	};
	const at = (by: number) =>
		writtenPitch(written, {
			diatonic: diatonicOf(p) + by + 7 * p.octave,
			chromatic: p.chromatic + 12 * p.octave,
		});
	const plain = at(0);
	if (p.respell === null) return pitchName(plain);
	const moved = at(p.respell.step);
	const spellings = { plain: pitchName(plain), moved: pitchName(moved) };
	const alone = marks(moved) >= 2 && marks(plain) < marks(moved) ? "plain" : "moved";
	const other = alone === "plain" ? "moved" : "plain";
	return { ...inOctaves(spellings[alone], spellings[other]), spellings };
}

/**
 * An attack's pitches in a chord symbol's voicing: under a respelled key,
 * each spelled as the chord's root is (`moved`, from `chords.ts`'s
 * `respelledHarmony`), unless that octave can't be written and the other
 * can; as read otherwise.
 */
export function voicedPitches(a: Attack, moved: boolean | undefined): Pitch[] {
	if (moved === undefined) return a.pitches;
	return a.pitches.map((p) => {
		if (!p.spellings) return p;
		const { plain, moved: far } = p.spellings;
		return { ...p, ...(moved ? inOctaves(far, plain) : inOctaves(plain, far)) };
	});
}

const LYRIC_SYLLABIC = ["single", "begin", "middle", "end"] as const;

/** SMuFL's lyrics elision glyph, which MuseScore writes as text in place of `<elision>`. */
const ELISION_GLYPH = "\uE551";

/** A lyric's syllables: its texts, split at each `<elision>` and at MuseScore's elision glyph; blank ones dropped. */
function lyricParts(l: XNode): string[] {
	const parts = [""];
	for (const c of l.children) {
		if (c.name === "elision") parts.push("");
		if (c.name !== "text") continue;
		const [first = "", ...rest] = c.text.split(ELISION_GLYPH);
		parts[parts.length - 1] += first;
		pushAll(parts, rest);
	}
	return parts.map((p) => p.replace(/\s+/g, " ").trim()).filter((p) => p !== "");
}

const syllabicOf = (l: XNode) =>
	LYRIC_SYLLABIC.find((s) => s === textOf(l, "syllabic")) ?? "single";

/** A lyric `number` as its verse: a whole number as itself, else the next number not taken. */
function verseOf(key: string, p: PartState): number {
	const known = p.verses.get(key);
	if (known !== undefined) return known;
	const whole = /^\d{1,6}$/.test(key) && Number(key) > 0 ? Number(key) : null;
	let verse = whole ?? p.free;
	while (whole === null && p.taken.has(verse)) verse++;
	if (whole === null) p.free = verse + 1;
	p.verses.set(key, verse);
	p.taken.add(verse);
	return verse;
}

/** A note's lyrics: those with syllables, and those holding one (an `<extend>` alone). */
function lyricsOf(note: XNode, p: PartState): Attack["lyrics"] {
	return children(note, "lyric").flatMap((l) => {
		const parts = lyricParts(l);
		const extends_ = children(l, "extend");
		const extend = extends_.some((e) => e.attrs.type !== "stop");
		if (parts.length === 0 && extends_.length === 0) return [];
		const verse = verseOf(l.attrs.number ?? l.attrs.name ?? "", p);
		return [{ verse, syllabic: syllabicOf(l), parts, extend: extend || parts.length === 0 }];
	});
}

/** Whether a note is tied (`start` or `stop`), by `<tie>` or `<notations><tied>`. */
export const hasTie = (note: XNode, type: string) =>
	children(note, "tie").some((t) => t.attrs.type === type) ||
	children(note, "notations").some((n) => children(n, "tied").some((t) => t.attrs.type === type));

const fermataOn = (note: XNode) => children(note, "notations").some((n) => child(n, "fermata"));

const advance = (cur: Cursor, by: Frac): void => {
	cur.at = plus(cur.at, by);
	if (cmp(cur.at, cur.end) > 0) cur.end = cur.at;
};

const kindOf = (n: XNode): Attack["kind"] => {
	if (child(n, "rest")) return "rest";
	return child(n, "pitch") && textOf(n, "notehead") !== "slash" ? "notes" : "slash";
};

/** An attack's pitches a note set can write: the others are left out where the notes are written (`cells.ts`, `voice.ts`). */
export const writtenPitches = (a: Attack) => a.pitches.filter(writable);

/** A note's own part of an attack: its pitch (a loss past the octaves a chart writes), ties, fermata and lyrics. */
function addNote(attack: Attack, n: XNode, p: PartState, measure: string): void {
	if (attack.kind === "notes" && child(n, "pitch")) {
		const pitch = soundingPitch(n, p);
		if (!writable(pitch)) lose(p, "octaves", measure);
		attack.pitches.push({ ...pitch, root: n.pis.includes("barmark root") });
		if (p.respell) attack.respell = p.respell;
	}
	attack.tieIn ||= hasTie(n, "stop");
	attack.tieOut ||= hasTie(n, "start");
	attack.fermata ||= fermataOn(n);
	pushAll(attack.lyrics, lyricsOf(n, p));
}

/** The voice's attack list for a note's place, registering the place on first sight. */
function attacksFor(n: XNode, p: PartState, raw: RawMeasure): Attack[] {
	const place = `${num(textOf(n, "staff"), 1)}|${textOf(n, "voice") || "1"}`;
	if (!p.placed.has(place)) {
		p.placed.add(place);
		p.places.push(place);
	}
	const attacks = raw.voices.get(place) ?? [];
	raw.voices.set(place, attacks);
	return attacks;
}

const newAttack = (n: XNode, at: Frac, length: Frac): Attack => ({
	at,
	length,
	kind: kindOf(n),
	pitches: [],
	tieIn: false,
	tieOut: false,
	fermata: false,
	lyrics: [],
});

/** One `<note>` into its voice's attacks; a chord note joins the attack before it. A whole-measure rest only registers its voice. */
/** What a note's `<notations>` hold that barmark can't write. */
function noteLosses(n: XNode, p: PartState, measure: string): void {
	for (const x of children(n, "notations")) {
		if (child(x, "articulations")?.children.length) lose(p, "accents", measure);
		if (child(x, "dynamics")) lose(p, "dynamics", measure);
		if (x.children.some((c) => SLURS.includes(c.name))) lose(p, "slurs", measure);
	}
}

function readNote(n: XNode, p: PartState, raw: RawMeasure, cur: Cursor): void {
	if (child(n, "grace")) {
		lose(p, "grace", raw.number);
		return;
	}
	noteLosses(n, p, raw.number);
	const duration = frac(num(textOf(n, "duration")), p.divisions);
	const attacks = attacksFor(n, p, raw);
	const chord = child(n, "chord") !== undefined;
	if (child(n, "rest")?.attrs.measure !== "yes") {
		if (!chord) {
			cur.last = newAttack(n, cur.at, duration);
			attacks.push(cur.last);
		}
		if (cur.last) addNote(cur.last, n, p, raw.number);
	}
	if (!chord) advance(cur, duration);
}

const intOf = (s: string | undefined) => Math.round(num(s ?? ""));

/** Fifths of the key a major tonic names (F is -1, B is 5), as a note name; null when it needs more than one sharp or flat, which `key:` can't write. */
function tonicName(fifths: number): string | null {
	const i = fifths + 1;
	const letter = "FCGDAEB"[((i % 7) + 7) % 7] ?? "C";
	const mark = Math.floor(i / 7);
	return mark === 0 ? letter : mark === 1 ? `${letter}#` : mark === -1 ? `${letter}b` : null;
}

/**
 * A `<key>` at sounding pitch: a transposing part's written key moves by
 * the interval's fifths. A tonic a chart can't write (B𝄫, an alto sax's
 * G♭ major) is respelled as the key twelve fifths away (A), and the names
 * the part reads after it are spelled near that key (`respell`; Kevin,
 * 2026-12-11). Only one step is tried, and only one can work: the tonics a
 * chart writes span 21 fifths (F♭ to B♯), so a tonic past one end is within
 * twelve of that end alone. A tonic still past them, or a fifths that is
 * not a whole number, is a loss.
 */
function keyOf(
	k: XNode,
	p: PartState,
): { key: Key; respell: Respell | null } | "unwritable" | null {
	const fifthsText = textOf(k, "fifths");
	if (fifthsText === "") return null;
	const mode = textOf(k, "mode");
	const name = (mode in MODE_FIFTHS ? mode : "major") as Key["mode"];
	const sounding = num(fifthsText) + 7 * p.chromatic - 12 * diatonicOf(p);
	const fifths = sounding - MODE_FIFTHS[name];
	const plain = tonicName(fifths);
	if (plain !== null) return { key: { tonic: plain, mode: name }, respell: null };
	if (!Number.isInteger(fifths)) return "unwritable";
	// Twelve fifths up is one diatonic step down (sounding = written + 7·chromatic − 12·diatonic).
	const step = fifths < 0 ? -1 : 1;
	const tonic = tonicName(fifths - 12 * step);
	if (tonic === null) return "unwritable";
	return { key: { tonic, mode: name }, respell: { step, tonic: fifths - 12 * step } };
}

/**
 * A measure's `<key>`: its key (respelled when it must be), or marked left
 * out when the chart can't write its tonic. A `<key>` with no fifths (a
 * non-traditional key) is not read, and changes no spelling.
 */
function readKey(key: XNode | undefined, p: PartState, raw: RawMeasure): void {
	const read = key ? keyOf(key, p) : null;
	if (read === null) return;
	p.respell = read === "unwritable" ? null : read.respell;
	if (read === "unwritable") raw.keyLost = true;
	else raw.key = read.key;
}

/** A `<time>`'s meter, as text `n/d`; null when it has none. */
function timeText(t: XNode): string | null {
	const beats = textOf(t, "beats")
		.split("+")
		.reduce((sum, b) => sum + num(b), 0);
	const d = num(textOf(t, "beat-type"));
	return beats > 0 && d > 0 ? `${beats}/${d}` : null;
}

/** A `<time>` becomes the running meter, unless barmark can't write it. */
function readTime(time: XNode | undefined, p: PartState, raw: RawMeasure): void {
	const text = time ? timeText(time) : null;
	const meter = text === null ? null : parseMeter(text);
	if (meter) {
		raw.time = meter;
		p.meter = meter;
	} else if (text !== null) {
		const kept = `${p.meter.n}/${p.meter.d}`;
		p.meterLosses.push({
			measure: raw.number,
			at: p.at,
			message: `a time signature barmark can't write (${text}); kept ${kept}`,
		});
	}
}

function readAttributes(a: XNode, p: PartState, raw: RawMeasure): void {
	const divisions = num(textOf(a, "divisions"));
	if (divisions > 0) p.divisions = divisions;
	const staves = num(textOf(a, "staves"));
	if (staves > 0) p.declaredStaves = staves;
	const lines = textOf(child(a, "staff-details"), "staff-lines");
	if (lines !== "") p.staffLines = num(lines);
	if (children(a, "staff-details").some((d) => child(d, "capo"))) lose(p, "capo", raw.number);
	const transpose = child(a, "transpose");
	if (transpose) {
		p.chromatic = num(textOf(transpose, "chromatic"));
		p.octave = num(textOf(transpose, "octave-change"));
		p.diatonic = textOf(transpose, "diatonic") === "" ? null : num(textOf(transpose, "diatonic"));
	}
	readTime(child(a, "time"), p, raw);
	readKey(child(a, "key"), p, raw);
}

const placementOf = (d: XNode): Mark["placement"] =>
	d.attrs.placement === "above" || d.attrs.placement === "below" ? d.attrs.placement : null;

/**
 * Where a `<sound>` acts, to tell whether it leads its measure: its own
 * `<offset>`, when it has one, replaces its direction's (`where`), as
 * MusicXML 4.0's `<sound>` says. Only the lead test reads it: a mark's
 * `at` stays as before, so other programs' files read as they did.
 */
const soundAt = (s: XNode, p: PartState, at: Frac, where: Frac) =>
	child(s, "offset") ? plus(at, offsetOf(s, p)) : where;

/** The marks a `<sound>` carries: itself when it has attributes, and its `<swing>`. */
function soundMarks(s: XNode, at: Frac, placement: Mark["placement"], lead: boolean): Mark[] {
	const mark = (kind: Mark["kind"], node: XNode): Mark => ({
		at,
		kind,
		placement,
		bold: false,
		system: false,
		text: "",
		node,
		...(lead ? { lead } : {}),
	});
	const swing = child(s, "swing");
	return [
		...(Object.keys(s.attrs).length > 0 ? [mark("sound", s)] : []),
		...(swing ? [mark("swing", swing)] : []),
	];
}

const DIRECTION_KINDS = ["words", "rehearsal", "segno", "coda", "metronome"] as const;

/** What a direction holds that barmark can't write: pedal marks, dynamics and hairpins. */
function directionLosses(d: XNode, p: PartState, measure: string): void {
	const types = children(d, "direction-type");
	if (types.some((t) => child(t, "pedal"))) lose(p, "pedal", measure);
	if (types.some((t) => child(t, "dynamics") || child(t, "wedge"))) lose(p, "dynamics", measure);
}

/** A direction child as a mark's kind: `<other-direction>` is read as words. */
const directionKind = (name: string): Mark["kind"] | undefined =>
	name === "other-direction" ? "words" : DIRECTION_KINDS.find((k) => k === name);

function readDirection(d: XNode, p: PartState, cur: Cursor, measure: string): Mark[] {
	directionLosses(d, p, measure);
	const placement = placementOf(d);
	const where = plus(cur.at, offsetOf(d, p));
	const lead = leads(cur, where);
	const marks: Mark[] = [];
	for (const type of children(d, "direction-type"))
		for (const c of type.children) {
			const kind = directionKind(c.name);
			if (!kind) continue;
			const text = kind === "metronome" ? textOf(c, "per-minute") : textOf(c);
			marks.push({
				at: where,
				kind,
				placement,
				bold: c.attrs["font-weight"] === "bold",
				system: d.attrs.system !== undefined,
				text,
				node: c,
				...(lead ? { lead } : {}),
			});
		}
	for (const s of children(d, "sound"))
		pushAll(marks, soundMarks(s, where, placement, leads(cur, soundAt(s, p, cur.at, where))));
	return marks;
}

/**
 * The highest ending number read: a chart numbers a pass with at most three
 * digits (grammar 5.1), and no repeat plays more passes than the play
 * order's bars (`MAX_EXPANDED_BARS`, 10,000) would allow anyway.
 */
const MOST_PASS = 999;

/** `"1, 2"` and `"1-3"` as the numbers they name, each once, up to `MOST_PASS`; `past` when some were higher. */
function endingNumbers(text: string): { numbers: number[]; past: boolean } {
	const seen = new Set<number>();
	let past = false;
	for (const part of text.split(/[,\s]+/)) {
		const [from, to] = part.split("-").map((x) => Number.parseInt(x, 10));
		if (from === undefined || Number.isNaN(from)) continue;
		const last = to === undefined || Number.isNaN(to) ? from : to;
		past ||= Math.max(from, last) > MOST_PASS;
		for (let n = from; n <= Math.min(Math.max(from, last), MOST_PASS); n++) seen.add(n);
	}
	return { numbers: [...seen], past };
}

/** A barline's ending; a one-bar ending starts on the left barline and stops on the right, so the flags merge across the measure's barlines. */
function readEnding(b: XNode, p: PartState, raw: RawMeasure): void {
	const ending = child(b, "ending");
	const type = ending?.attrs.type;
	if (!ending || (type !== "start" && type !== "stop" && type !== "discontinue")) return;
	const { numbers, past } = endingNumbers(ending.attrs.number ?? "");
	if (past) lose(p, "passes", raw.number);
	const merged = raw.ending ?? { numbers, start: false, stop: false, discontinue: false };
	if (merged.numbers.length === 0) merged.numbers = numbers;
	merged[type] = true;
	raw.ending = merged;
}

function readBarline(b: XNode, p: PartState, raw: RawMeasure): void {
	const repeat = child(b, "repeat");
	if (repeat?.attrs.direction === "forward") raw.repeatStart = true;
	if (repeat?.attrs.direction === "backward")
		raw.repeatEnd = { times: Math.max(1, intOf(repeat.attrs.times ?? "2")) };
	if (b.attrs.location !== "left" && child(b, "fermata")) raw.fermataEnd = true;
	readEnding(b, p, raw);
}

/** The longest measure number and part name kept: the file's text, shown in messages and charts. */
const MEASURE_CHARS = 64;
const NAME_CHARS = 200;

/** `text`, cut to `max` characters with "…" when longer. */
const cut = (text: string, max: number) =>
	[...text].length <= max ? text : `${[...text].slice(0, max - 1).join("")}…`;

const blankMeasure = (node: XNode): RawMeasure => ({
	number: cut(node.attrs.number ?? "", MEASURE_CHARS),
	shown: node.attrs.text === undefined ? null : cut(node.attrs.text, MEASURE_CHARS),
	length: ZERO,
	implicit: node.attrs.implicit === "yes",
	time: null,
	oneBar: null,
	key: null,
	repeatStart: false,
	repeatEnd: null,
	ending: null,
	fermataEnd: false,
	marks: [],
	harmonies: [],
	voices: new Map(),
});

type Reader = (c: XNode, p: PartState, raw: RawMeasure, cur: Cursor) => void;

const offsetOf = (c: XNode, p: PartState) => frac(num(textOf(c, "offset")), p.divisions);
const divisionsOf = (c: XNode, p: PartState) => frac(num(textOf(c, "duration")), p.divisions);

/** What each child of a `<measure>` does, in document order. */
const READERS: Record<string, Reader> = {
	attributes: (c, p, raw) => readAttributes(c, p, raw),
	note: readNote,
	backup: (c, p, _raw, cur) => {
		cur.at = minus(cur.at, divisionsOf(c, p));
	},
	forward: (c, p, _raw, cur) => advance(cur, divisionsOf(c, p)),
	direction: (c, p, raw, cur) => pushAll(raw.marks, readDirection(c, p, cur, raw.number)),
	sound: (c, p, raw, cur) =>
		pushAll(raw.marks, soundMarks(c, cur.at, null, leads(cur, soundAt(c, p, cur.at, cur.at)))),
	harmony: (c, p, raw, cur) => {
		if (child(c, "frame")) lose(p, "frames", raw.number);
		const at = plus(cur.at, offsetOf(c, p));
		raw.harmonies.push(p.respell ? { at, node: c, respell: p.respell } : { at, node: c });
	},
	barline: (c, p, raw) => readBarline(c, p, raw),
};

/** What a measure plays: once one is read, a mark is no longer its `lead`. */
const BEGINS = new Set(["note", "forward", "harmony"]);

function readMeasure(node: XNode, p: PartState): RawMeasure {
	const raw = blankMeasure(node);
	const cur: Cursor = { at: ZERO, end: ZERO, last: null, begun: false };
	for (const c of node.children) {
		READERS[c.name]?.(c, p, raw, cur);
		if (BEGINS.has(c.name)) cur.begun = true;
	}
	if ([...raw.voices.values()].some((v) => v.slice(0, -1).some((a) => a.fermata)))
		lose(p, "fermatas", raw.number);
	raw.length = raw.implicit && cmp(cur.end, ZERO) > 0 ? cur.end : barOf(p.meter);
	return raw;
}

const NOT_WHOLE = "a short bar's length can't be written as a meter; read as a full bar";
const TOO_LONG = "an implicit bar is longer than its meter; read as a full bar";

/** Whether a `<time>` that differs from the running meter reverts on the next measure. */
const reverts = (m: RawMeasure, next: RawMeasure | undefined, running: Meter | null) =>
	m.time !== null &&
	running !== null &&
	!sameMeter(m.time, running) &&
	sameMeter(next?.time ?? null, running);

/** An implicit bar short of the running meter is a pickup bar of its own. */
function settlePickup(m: RawMeasure, at: number, meter: Meter, part: PartState): void {
	if (!m.implicit || cmp(m.length, barOf(meter)) === 0) return;
	m.oneBar = cmp(m.length, barOf(meter)) < 0 ? pickupMeter(m.length, meter) : null;
	if (!m.oneBar)
		part.meterLosses.push({
			measure: m.number,
			at,
			message: cmp(m.length, barOf(meter)) < 0 ? NOT_WHOLE : TOO_LONG,
		});
}

/**
 * A first bar in a meter of its own, shorter than the meter the next bar
 * sets, is a pickup (`[1/4]` before `time: 3/4`), as barmark's export
 * wrote one up to 0.7.1; MuseScore, and barmark's export since, mark a
 * pickup `implicit` instead.
 */
function settleFirstPickup(measures: RawMeasure[]): void {
	const [first, next] = measures;
	if (!first?.time || !next?.time || first.implicit) return;
	if (cmp(barOf(first.time), barOf(next.time)) >= 0) return;
	first.oneBar = first.time;
	first.time = next.time;
	next.time = null;
}

/** Settles which measures are bars of their own meter, and which `<time>`s are directives. */
function settleMeters(measures: RawMeasure[], part: PartState): void {
	settleFirstPickup(measures);
	let running: Meter | null = null;
	measures.forEach((m, i) => {
		const next = measures[i + 1];
		if (next && reverts(m, next, running)) {
			m.oneBar = m.time;
			m.time = null;
			next.time = null;
			return;
		}
		running = m.time ?? running;
		settlePickup(m, i, running ?? DEFAULT_METER, part);
	});
}

/** Each place's line index: the staves' first voices, then their second voices, as the export writes them. */
function lineIndexes(places: string[], staves: number): Map<string, number> {
	const rank = new Map<number, number>();
	const out = new Map<string, number>();
	for (const place of places) {
		const staff = Number.parseInt(place, 10);
		const r = rank.get(staff) ?? 0;
		rank.set(staff, r + 1);
		out.set(place, r * staves + (staff - 1));
	}
	return out;
}

/**
 * The lines a measure has, and each place's: one per index while they are
 * no more than barmark keeps. Past that a part is read as its first line or
 * the line that sings, so only their order counts, and the lines no voice
 * has (a staff numbered 10,000,000 skips the rest) are not made: the first
 * stays first, the others close up, and the count stays past what is kept.
 */
function lineLayout(index: Map<string, number>): { index: Map<string, number>; count: number } {
	let count = 1;
	for (const i of index.values()) count = Math.max(count, i + 1);
	if (count <= MAX_LINES + 1) return { index, count };
	const used = [...new Set(index.values())].filter((i) => i > 0).sort((a, b) => a - b);
	const closed = new Map(used.map((i, k) => [i, k + 1]));
	return {
		index: new Map([...index].map(([place, i]) => [place, closed.get(i) ?? i])),
		count: Math.max(MAX_LINES + 1, used.length + 1),
	};
}

/** The measures with each voice's attacks on its line; every measure has every line. */
function withLines(raws: RawMeasure[], places: Map<string, number>): ReadMeasure[] {
	const { index, count } = lineLayout(places);
	return raws.map(({ voices, ...m }): ReadMeasure => {
		const lines: Attack[][] = Array.from({ length: count }, () => []);
		for (const [place, attacks] of voices) lines[index.get(place) ?? 0] = attacks;
		return { ...m, lines };
	});
}

type Meta = {
	name: string;
	abbreviation: string | null;
	instrumentName: string | null;
	midiProgram: number | null;
	sound: string | null;
};

/** The part marks barmark's export writes, each read only as written, as `barmark lyrics` is. */
const PART_MARKS = ["lines", "melody"];

/** barmark's marks on a part's first measure (`<?barmark lines?>`), as their words. */
const partMarks = (node: XNode): string[] => {
	const pis = children(node, "measure")[0]?.pis ?? [];
	return PART_MARKS.filter((mark) => pis.includes(`barmark ${mark}`));
};

/** The name barmark's export gives a lyric row's staff, which MuseScore keeps. */
const LYRICS_NAME = "Lyrics";

/**
 * Whether a part is a lyric row's staff: marked `<?barmark lyrics?>`, or,
 * since MuseScore drops the mark (and pitches the slashes), named "Lyrics"
 * on a one-line staff of slashes alone that carry lyrics.
 */
function isLyricStaff(node: XNode, p: PartState, measures: ReadMeasure[]): boolean {
	if (children(node, "measure").some((m) => m.pis.includes("barmark lyrics"))) return true;
	const attacks = measures.flatMap((m) => m.lines.flat());
	return (
		p.name === LYRICS_NAME &&
		p.staffLines === 1 &&
		attacks.every((a) => a.kind !== "notes") &&
		attacks.some((a) => a.lyrics.length > 0)
	);
}

function readPart(node: XNode, meta: Meta): ReadPart {
	const id = node.attrs.id ?? "";
	const p: PartState = {
		id,
		name: meta.name,
		divisions: 1,
		meter: DEFAULT_METER,
		meterLosses: [],
		at: 0,
		declaredStaves: 1,
		chromatic: 0,
		diatonic: null,
		octave: 0,
		respell: null,
		places: [],
		placed: new Set(),
		verses: new Map(),
		taken: new Set(),
		free: 1,
		staffLines: null,
		unread: Object.fromEntries(
			Object.keys(LEFT_OUT).map((k) => [k, new Set<string>()]),
		) as PartState["unread"],
	};
	const raws = children(node, "measure").map((m, i) => {
		p.at = i;
		return readMeasure(m, p);
	});
	settleMeters(raws, p);
	const staves = p.places.reduce((n, x) => Math.max(n, Number.parseInt(x, 10)), p.declaredStaves);
	const measures = withLines(raws, lineIndexes(p.places, staves));
	return {
		id,
		name: p.name,
		abbreviation: meta.abbreviation,
		instrumentName: meta.instrumentName,
		midiProgram: meta.midiProgram,
		staves,
		sound: meta.sound,
		lyricStaff: isLyricStaff(node, p, measures),
		marks: partMarks(node),
		voices: p.places.length,
		transpose: { chromatic: p.chromatic, octave: p.octave, diatonic: p.diatonic },
		measures,
		meterLosses: p.meterLosses.sort((a, b) => a.at - b.at),
		unread: Object.fromEntries(
			Object.entries(p.unread).map(([k, v]) => [k, [...v]]),
		) as ReadPart["unread"],
	};
}

const noMeta = (id: string): Meta => ({
	name: cut(id, NAME_CHARS),
	abbreviation: null,
	instrumentName: null,
	midiProgram: null,
	sound: null,
});

/** A `<score-part>`'s name, abbreviation, instrument, program and sound. */
function metaOf(sp: XNode): Meta {
	const program = textOf(child(sp, "midi-instrument"), "midi-program");
	const instrument = child(sp, "score-instrument");
	const id = sp.attrs.id ?? "";
	return {
		name: cut(textOf(sp, "part-name") || id, NAME_CHARS),
		abbreviation: cut(textOf(sp, "part-abbreviation"), NAME_CHARS) || null,
		instrumentName: textOf(instrument, "instrument-name") || null,
		midiProgram: program === "" ? null : num(program),
		sound: textOf(instrument, "instrument-sound") || null,
	};
}

function partMeta(list: XNode | undefined): Map<string, Meta> {
	const parts = children(list ?? ({ children: [] } as unknown as XNode), "score-part");
	return new Map(parts.map((sp) => [sp.attrs.id ?? "", metaOf(sp)]));
}

const EMPTY: XNode = { name: "", attrs: {}, children: [], text: "", pis: [] };

/** The page `<credit>`s of a type (`composer`, `rights`), each its words joined. */
function typedCredits(root: XNode, type: string): string[] {
	return children(root, "credit")
		.filter((c) => children(c, "credit-type").some((t) => textOf(t) === type))
		.map((c) =>
			children(c, "credit-words")
				.map((w) => textOf(w))
				.filter((w) => w !== "")
				.join(" "),
		)
		.filter((text) => text !== "");
}

/** The creators and rights; a file that names no creator has its typed page credits read instead. */
function creditsOf(root: XNode): Credits {
	const identification = child(root, "identification") ?? EMPTY;
	const named = (name: string) =>
		children(identification, name)
			.filter((c) => textOf(c) !== "")
			.map((c) => textOf(c));
	const creators = children(identification, "creator").filter((c) => textOf(c) !== "");
	const byRole = (role: string) =>
		creators.length > 0
			? creators.filter((c) => c.attrs.type === role).map((c) => textOf(c))
			: typedCredits(root, role);
	const rights = named("rights");
	return {
		composer: byRole("composer"),
		lyricist: byRole("lyricist"),
		arranger: byRole("arranger"),
		copyright: rights.length > 0 || creators.length > 0 ? rights : typedCredits(root, "rights"),
	};
}

/** What Dorico writes for project info left empty, greyed on its page. */
const DORICO_PLACEHOLDERS = new Set([
	"Project Title",
	"Project Composer",
	"Project Lyricist",
	"Project Arranger",
	"Project Copyright",
]);

/** The credits without Dorico's placeholders, in a file Dorico wrote. */
function withoutPlaceholders(credits: Credits, dorico: boolean): Credits {
	if (!dorico) return credits;
	const real = (names: string[]) => names.filter((n) => !DORICO_PLACEHOLDERS.has(n));
	return {
		composer: real(credits.composer),
		lyricist: real(credits.lyricist),
		arranger: real(credits.arranger),
		copyright: real(credits.copyright),
	};
}

/** The score, or null (with an error) when the file isn't a score-partwise. */
export function readScore(root: XNode, losses: Losses): ReadScore | null {
	if (root.name !== "score-partwise") {
		losses.note({
			severity: "error",
			message:
				root.name === "score-timewise"
					? "score-timewise isn't supported; save as partwise"
					: `not a MusicXML score: the root element is <${root.name}>`,
		});
		return null;
	}
	const meta = partMeta(child(root, "part-list"));
	const identification = child(root, "identification");
	const software = textOf(child(identification ?? root, "encoding"), "software") || null;
	const dorico = software?.startsWith("Dorico") ?? false;
	const title = textOf(child(root, "work"), "work-title") || textOf(root, "movement-title") || null;
	const parts = children(root, "part").map((part) =>
		readPart(part, meta.get(part.attrs.id ?? "") ?? noMeta(part.attrs.id ?? "")),
	);
	// Only Dorico's files: other writers put a jump at a measure's start meaning that measure's end.
	if (dorico) moveLeadJumps(parts.map((part) => part.measures));
	return {
		title: dorico && title !== null && DORICO_PLACEHOLDERS.has(title) ? null : title,
		credits: withoutPlaceholders(creditsOf(root), dorico),
		software,
		parts,
	};
}
