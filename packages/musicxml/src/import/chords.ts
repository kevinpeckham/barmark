/** Chord symbols read from <harmony>: by meaning, then by display text, else `?`. */
import { harteToBarmark, type Interval, parseChord } from "barmark";
import { type Degree, intervalsOf } from "../harmony.js";
import { KINDS } from "../kinds.js";
import { writtenPitch } from "../written.js";
import { accidentals, movedIsNearer, type Respell } from "./spell.js";
import { child, children, textOf, type XNode } from "./tree.js";

export type Transpose = { chromatic: number; octave: number; diatonic?: number | null };

/**
 * How names are spelled under a respelled key: each the nearer to the key
 * of its two candidates (`near`), or each the other one (`far`).
 */
type Spelling = { respell: Respell; pick: "near" | "far" };

/** A chord symbol's place in a bar: the slot symbol, and the program's own text when that is `?`. */
export type ReadChord = { slot: string; original: string | null };

const UNKNOWN = (original: string | null): ReadChord => ({ slot: "?", original });

/** What `nameOf` gives for an alteration no name can spell: never a note name. */
const UNSPELLABLE = "?";

/**
 * A <root> or <bass>'s note name at concert pitch, null when it has no
 * step, `UNSPELLABLE` past any name. Under a respelled key (`spelling`) the
 * name is one of two for the same sound: as read, or moved twelve fifths
 * by the respelling's step.
 */
function nameOf(
	node: XNode | undefined,
	prefix: "root" | "bass",
	by: Transpose,
	spelling?: Spelling,
): string | null {
	const step = textOf(node, `${prefix}-step`);
	if (!/^[A-G]$/.test(step)) return null;
	const alter = Math.round(Number(textOf(node, `${prefix}-alter`)) || 0);
	// <transpose> is the interval from written to sounding; the export wrote the name
	// above concert pitch, so moving back is the same arithmetic the other way round.
	const whole = Math.trunc(by.chromatic / 12);
	const chromatic = by.chromatic - 12 * whole;
	const diatonic = (by.diatonic ?? Math.round((by.chromatic * 7) / 12)) - 7 * whole;
	const at = (more: number) =>
		writtenPitch({ step, alter, octave: 4 }, { diatonic: diatonic + more, chromatic });
	let p = at(0);
	if (spelling) {
		const moved = at(spelling.respell.step);
		if (movedIsNearer(p, moved, spelling.respell) === (spelling.pick === "near")) p = moved;
	}
	return p.step + (accidentals(p.alter) ?? UNSPELLABLE);
}

function degreesOf(harmony: XNode): Degree[] {
	return children(harmony, "degree").flatMap((d) => {
		const value = Number(textOf(d, "degree-value"));
		const type = textOf(d, "degree-type");
		if (!Number.isInteger(value) || (type !== "add" && type !== "alter" && type !== "subtract"))
			return [];
		return [{ value, alter: Math.round(Number(textOf(d, "degree-alter")) || 0), type }];
	});
}

const spelled = (i: Interval) => `${accidentals(i.alter) ?? UNSPELLABLE}${i.degree}`;

/** Whether the intervals are some, each with an alteration a name can spell. */
const spellable = (intervals: Interval[]) =>
	intervals.length > 0 && intervals.every((i) => accidentals(i.alter) !== null);

/** The chord symbol a kind and its degrees mean, or null when no named chord fits. */
function byMeaning(root: string, kind: string, harmony: XNode): string | null {
	const degrees = degreesOf(harmony);
	const intervals = intervalsOf(kind, degrees);
	if (!spellable(intervals)) return null;
	// A kind with its own shorthand and no degrees is named as barmark names that shorthand.
	const shorthand = degrees.length === 0 ? KINDS.find((k) => k.kind === kind)?.harte : undefined;
	const named = harteToBarmark(
		shorthand ? `${root}:${shorthand}` : `${root}:(${intervals.map(spelled).join(",")})`,
	);
	return named && !named.startsWith("{") && named !== "?" && named !== "N.C." ? named : null;
}

const chordOf = (text: string) => {
	const r = parseChord(text);
	return r.ok && r.value.kind === "chord" ? r.value : null;
};

const notesOf = (intervals: Interval[]) => intervals.map(spelled).sort().join(" ");

/** A node written out whole, as a key for what it means. */
const keyOf = (n: XNode): string =>
	`<${n.name} ${JSON.stringify(n.attrs)}>${n.text}${n.children.map(keyOf).join("")}</>`;

/** Chords already read, by their <harmony> and transposition: a long score repeats a few chords. */
const read = new Map<string, ReadChord>();
/** The most chords remembered. */
const REMEMBERED = 10_000;

/** `readHarmony`, remembered: a long score repeats a few chords. */
function harmonyOf(node: XNode, transpose: Transpose, spelling?: Spelling): ReadChord {
	const key = `${JSON.stringify([transpose, spelling ?? null])}${keyOf(node)}`;
	const known = read.get(key);
	if (known) return { ...known };
	const chord = readHarmony(node, transpose, spelling);
	if (read.size >= REMEMBERED) read.clear();
	read.set(key, chord);
	return { ...chord };
}

/**
 * `harmonyOf` under a respelled key (`respell`, from `read.ts`'s `keyOf`):
 * each name spelled nearer the key. A chord barmark can't read so spelled
 * takes its names' other spellings when that reads, else reads as it
 * would with no respelling.
 */
export function respelledHarmony(node: XNode, transpose: Transpose, respell?: Respell): ReadChord {
	if (!respell) return harmonyOf(node, transpose);
	const near = harmonyOf(node, transpose, { respell, pick: "near" });
	if (near.slot !== "?") return near;
	const far = harmonyOf(node, transpose, { respell, pick: "far" });
	return far.slot !== "?" ? far : harmonyOf(node, transpose);
}

/** A <harmony> as a slot symbol, its names moved to concert pitch by the part's <transpose>. */
export function readHarmony(node: XNode, transpose: Transpose, spelling?: Spelling): ReadChord {
	const kindNode = child(node, "kind");
	const kind = textOf(kindNode);
	const display = kindNode?.attrs.text ?? "";
	if (kind === "none") return { slot: "N.C.", original: null };
	const root = nameOf(child(node, "root"), "root", transpose, spelling);
	const bassNode = child(node, "bass");
	const bass = bassNode ? nameOf(bassNode, "bass", transpose, spelling) : null;
	if (root === null || root.endsWith(UNSPELLABLE) || bass?.endsWith(UNSPELLABLE))
		return UNKNOWN(textOf(node, "function") || display || null);
	const slash = bass ? `/${bass}` : "";

	const shown = `${root}${display}${slash}`;
	const shownChord = display === "" ? null : chordOf(shown);
	const meant = byMeaning(root, kind, node);
	const meantChord = meant === null ? null : chordOf(meant + slash);
	if (meantChord) {
		// Several names spell the same notes (m7(b5), dim(7)): keep the one the file wrote.
		const sameNotes = shownChord && notesOf(shownChord.intervals) === notesOf(meantChord.intervals);
		return { slot: (sameNotes ? shownChord : meantChord).canonical, original: null };
	}
	return shownChord ? { slot: shownChord.canonical, original: null } : UNKNOWN(shown);
}
