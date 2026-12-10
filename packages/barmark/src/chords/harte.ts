import {
	formatInterval,
	intervalBetween,
	intervalKey,
	parseInterval,
	transpose,
} from "./intervals.js";
import { printSuffix } from "./print.js";
import { enumerateSuffixes, intervalSetKey, replacesOwnSixth, type Suffix } from "./suffixes.js";
import type { ChordRecord, Interval } from "./types.js";
import {
	byDegree,
	type ChordParts,
	chordIntervals,
	HARTE_SHORTHANDS,
	isOmission,
} from "./vocabulary.js";

/** Each Harte shorthand with its intervals' keys and their written names, worked out once. */
const SHORTHANDS = HARTE_SHORTHANDS.map(([name, ivs]) => ({
	name,
	used: new Set(ivs.map(intervalKey)),
	names: ivs.map(formatInterval),
}));
const ROOT_ALONE = new Set([intervalKey({ degree: 1, alter: 0 })]);

/**
 * The Harte label for a parsed chord or note set: the largest shorthand
 * contained in the chord, the remaining intervals in parentheses, and the
 * bass as an interval when it is not the root. Note sets without a marked
 * root use their bass as the Harte root, because Harte requires one.
 */
export function toHarte(r: ChordRecord): string {
	const root = r.root ?? r.bass;
	const left = omitted(r);
	const keys = new Set([...r.intervals, ...left].map(intervalKey));
	const written = new Set(r.intervals.map(formatInterval));
	// Most intervals wins; ties go to the shorthand naming more degrees exactly as
	// written (sus4 over sus2 in a 9sus4, whose 9 only shares the 2's pitch class).
	let best = { name: "1", used: ROOT_ALONE, exact: 1 };
	for (const { name, used, names } of SHORTHANDS) {
		if (!contains(keys, used)) continue;
		const exact = names.filter((n) => written.has(n)).length;
		if (used.size > best.used.size || (used.size === best.used.size && exact > best.exact)) {
			best = { name, used, exact };
		}
	}
	const { name: shorthand, used } = best;
	const added = r.intervals.filter((i) => !used.has(intervalKey(i))).sort(byDegree);
	// Harte marks a tone its shorthand has and the chord leaves out with `*` (`C:7(*3)`).
	const out = left.filter((i) => used.has(intervalKey(i))).map((i) => `*${formatInterval(i)}`);
	const items = [...added.map(formatInterval), ...out];
	const list = items.length ? `(${items.join(",")})` : "";
	const bass = r.bass === root ? "" : `/${formatInterval(intervalBetween(root, r.bass))}`;
	return `${root}:${shorthand}${list}${bass}`;
}

/** Whether every key of `part` is in `whole`. */
function contains(whole: Set<string>, part: Set<string>): boolean {
	for (const k of part) if (!whole.has(k)) return false;
	return true;
}

/** The intervals a chord's `no3`/`no5` leave out, so its label can name them. */
function omitted(r: ChordRecord): Interval[] {
	if (!r.parts?.tones.some(isOmission)) return [];
	const kept = { ...r.parts, tones: r.parts.tones.filter((t) => !isOmission(t)) };
	const keys = new Set(r.intervals.map(intervalKey));
	return chordIntervals(kept, "").intervals.filter((i) => !keys.has(intervalKey(i)));
}

/** What annotators mean by each Harte shorthand, as a barmark suffix (so `13` is barmark's 13). */
type Shape = Omit<ChordParts, "root" | "bass">;
const shape = (
	quality: Shape["quality"],
	extension: Shape["extension"] = null,
	tones: string[] = [],
	sus: Shape["sus"] = null,
): Shape => ({ quality, extension, sus, tones });

const INTENDED: Record<string, Shape> = {
	maj: shape(""),
	min: shape("m"),
	dim: shape("dim"),
	aug: shape("aug"),
	maj7: shape("", "maj7"),
	min7: shape("m", "7"),
	"7": shape("", "7"),
	dim7: shape("dim", "7"),
	hdim7: shape("m", "7", ["b5"]),
	minmaj7: shape("m", "maj7"),
	maj6: shape("", "6"),
	min6: shape("m", "6"),
	"9": shape("", "9"),
	maj9: shape("", "maj9"),
	min9: shape("m", "9"),
	sus2: shape("", null, [], "sus2"),
	sus4: shape("", null, [], "sus4"),
	"11": shape("", "11"),
	min11: shape("m", "11"),
	"13": shape("", "13"),
	min13: shape("m", "13"),
	maj13: shape("", "maj13"),
	"5": shape("5"),
};

/** Own keys only: a label like `C:constructor` must not find Object.prototype. */
const intendedShape = (name: string): Shape | undefined =>
	Object.hasOwn(INTENDED, name) ? INTENDED[name] : undefined;

let shorthandNames: Map<string, string> | null = null;

/**
 * Each shorthand's suffix by the notes it means: an interval list spelling a
 * shorthand's notes takes its name (`C:(1,b3,b5,b7)` is `Cm7(b5)`, as `C:hdim7`
 * is, not the `Cdim(7)` that spells the same notes).
 */
function shorthandFor(intervals: Interval[]): string | undefined {
	if (!shorthandNames) {
		shorthandNames = new Map();
		for (const s of Object.values(INTENDED)) {
			const key = intervalSetKey(chordIntervals({ ...s, root: "C", bass: null }, "").intervals);
			if (!shorthandNames.has(key)) shorthandNames.set(key, printSuffix(s));
		}
	}
	return shorthandNames.get(intervalSetKey(intervals));
}

/**
 * The candidate naming most degrees as written; on a tie, a shorthand's
 * name, else the first that is not a sixth chord with its sixth replaced
 * by a flat sixth (`C(b6,9)`, not `C6/9(b6)`), else the first.
 */
function bestSuffix(
	candidates: Suffix[],
	exact: (c: Suffix) => number,
	intervals: Interval[],
): string | undefined {
	// bounded: the candidates are suffixes of the fixed vocabulary, a few at most.
	const most = Math.max(...candidates.map(exact));
	const tied = candidates.filter((c) => exact(c) === most);
	const shorthand = shorthandFor(intervals);
	const plain = tied.find((c) => !replacesOwnSixth(c));
	return (tied.find((c) => c.suffix === shorthand) ?? plain ?? tied[0])?.suffix;
}

const HARTE = /^([A-G][#b]*)(?::([^(/]*)(?:\(([^)]*)\))?)?(?:\/([#b]*\d+))?$/;

/** A Harte label's root, intervals (shorthand at its intended meaning, list applied) and bass. */
export function parseHarte(
	label: string,
): { root: string; intervals: Interval[]; bass: string } | "N" | "X" | null {
	if (label === "N" || label === "X") return label;
	const m = HARTE.exec(label);
	if (!m) return null;
	const [, root = "", shorthand = "maj", list, bassText] = m;
	let intervals: Interval[];
	if (shorthand === "1") intervals = [{ degree: 1, alter: 0 }];
	else if (shorthand === "") intervals = [];
	else {
		const intended = intendedShape(shorthand);
		if (intended === undefined) return null;
		intervals = chordIntervals({ ...intended, root: "C", bass: null }, "").intervals;
	}
	for (const item of list ? list.split(",").map((x) => x.trim()) : []) {
		const omit = item.startsWith("*");
		const i = parseInterval(omit ? item.slice(1) : item);
		if (!i) return null;
		intervals = intervals.filter((x) => intervalKey(x) !== intervalKey(i));
		if (!omit) intervals.push(i);
	}
	const bassInterval = bassText ? parseInterval(bassText) : null;
	if (bassText && !bassInterval) return null;
	const bass = bassInterval ? transpose(root, bassInterval) : root;
	return { root, intervals: intervals.sort(byDegree), bass };
}

const SINGLE_ACCIDENTAL = /^[A-G][#b]?$/;

/** A barmark slot for a Harte label: a named chord when one has exactly its notes, else a note set. */
export function harteToBarmark(label: string): string | null {
	const h = parseHarte(label);
	if (h === "N") return "N.C.";
	if (h === "X") return "?";
	if (!h || !SINGLE_ACCIDENTAL.test(h.root)) return null;
	const rootSounds = h.intervals.some((i) => i.degree === 1 && i.alter === 0);
	const intended = /^[^:]+:([^(/]+)(?:\/|$)/.exec(label)?.[1];
	const directShape = intended !== undefined ? intendedShape(intended) : undefined;
	const direct = directShape ? printSuffix(directShape) : undefined;
	const candidates = rootSounds ? enumerateSuffixes().get(intervalSetKey(h.intervals)) : undefined;
	// Same notes, several names (A11 and A9sus4 under the eleventh rule): take the
	// one naming most degrees as the label wrote them, then a shorthand's name,
	// then the shortest.
	const written = new Set(h.intervals.map(formatInterval));
	const exact = (c: { intervals: Interval[] }) =>
		c.intervals.filter((i) => written.has(formatInterval(i))).length;
	const suffix = direct ?? (candidates && bestSuffix(candidates, exact, h.intervals));
	if (suffix !== undefined && SINGLE_ACCIDENTAL.test(h.bass)) {
		return `${h.root}${suffix}${h.bass === h.root ? "" : `/${h.bass}`}`;
	}
	const others = h.intervals.map((i) => transpose(h.root, i)).filter((n) => n !== h.bass);
	const notes = [h.bass, ...new Set(others)].map((n) =>
		rootSounds && n === h.root && n !== h.bass ? `${n}!` : n,
	);
	return `{${notes.join(" ")}}`;
}
