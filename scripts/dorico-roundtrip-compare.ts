/**
 * What a chart kept on its way through Dorico and back: the comparison
 * behind scripts/dorico-roundtrip.ts. Pure: the chart as written and the
 * import of Dorico's MusicXML in, a report out, by category in a
 * musician's terms.
 *
 * The two charts' played bars (the round trip's yardstick, `played` in
 * packages/musicxml/tests/import/played.ts) are first aligned
 * (dorico-roundtrip-align.ts), so a bar inserted or lost is that one bar;
 * every per-bar category then compares aligned bars. A chord is compared
 * by meaning (its pitch classes and bass): one spelled another way is
 * respelled, not changed, and the headline ("plays the same") is
 * computed on meaning too. A structural mark is compared by the bar it
 * acts on, so a jump that moved is reported as moved.
 */
import { alignBars, type Pair } from "./dorico-roundtrip-align.js";
import {
	barItems,
	barKeys,
	type Chart,
	changeItems,
	chordItems,
	feelText,
	type Item,
	keyText,
	lineItems,
	lyricItems,
	meterText,
	type Place,
	partItems,
	partLabel,
	placeText,
	readChart,
	sectionItems,
	soundingRows,
	structureItems,
	tempoText,
	textItems,
	writtenKeys,
} from "./dorico-roundtrip-items.js";

export type Category =
	| "bars"
	| "chords"
	| "lines"
	| "parts"
	| "sections"
	| "key"
	| "meter"
	| "tempo"
	| "feel"
	| "structure"
	| "lyrics"
	| "text";

const CATEGORIES: Category[] = [
	"bars",
	"chords",
	"lines",
	"parts",
	"sections",
	"key",
	"meter",
	"tempo",
	"feel",
	"structure",
	"lyrics",
	"text",
];

/**
 * One thing that differs: `was` empty when it was added, `now` empty when
 * it was lost; `bar` in the written chart's numbering, or `back` for a bar
 * only the returned chart plays; `known` names Dorico's own behaviour.
 */
export type Difference = Place & {
	category: Category;
	was: string;
	now: string;
	known?: string;
};

export type ChartReport = {
	name: string;
	/** Played bars, as written and as they came back. */
	bars: { was: number; now: number };
	/** Every played bar sounds the same, chords by meaning: meter, key, tempo and its changes, feel, sections, marks, every part and line. */
	playsTheSame: boolean;
	/** True when the charts were too long to align and their bars were paired by index. */
	pairedByIndex: boolean;
	kept: Record<Category, number>;
	changed: Difference[];
	lost: Difference[];
	added: Difference[];
	/** The same chord, spelled another way. */
	respelled: Difference[];
	/** The import's own diagnostics, then the returned chart's. */
	diagnostics: string[];
	error?: string;
};

/** What came back: an `importMusicXml` result. */
export type Returned = { text: string; diagnostics: { severity: string; message: string }[] };

/** `dorico`: name Dorico's known behaviours (false for our own round trip, the baseline). */
export type CompareOptions = { dorico?: boolean };

const KNOWN = {
	kindNames: "Dorico names a chord from its kind and degrees",
	globalChords: "Dorico puts one part's chord symbols on every part",
	article: 'Dorico drops a leading "a" from text',
	jumpWords: "Dorico draws jump marks from <sound> and writes their words again",
	repeatCount: "Dorico neither reads nor writes a repeat's play count",
} as const;

// --- matching ---

const dropArticle = (s: string) =>
	s
		.split(/\s+/)
		.filter((w) => w.toLowerCase() !== "a")
		.join(" ");
const JUMPS = /D\.S\.|D\.C\.|To Coda|Segno|Coda|Fine/;
const REPEAT_COUNT = /^repeat x(?!2\b)/;

/** Dorico's own behaviours, each with the test that recognises it. */
const RULES: [string, (d: Difference, now: Item | undefined) => boolean][] = [
	[KNOWN.globalChords, (d, now) => d.category === "parts" && now?.echo === true],
	[
		KNOWN.article,
		(d) =>
			["sections", "text"].includes(d.category) && d.was !== "" && d.now === dropArticle(d.was),
	],
	[KNOWN.jumpWords, (d) => d.category === "text" && JUMPS.test(d.now) && !JUMPS.test(d.was)],
	[KNOWN.repeatCount, (d) => d.category === "structure" && REPEAT_COUNT.test(d.was)],
];

const shown = (i: Item | undefined) => (i ? (i.show ?? i.text) : "");

/** A difference's place: the written bar's, else the returned bar's. */
function placeOf(was: Item | undefined, now: Item | undefined): Place {
	if (was) return { bar: was.bar };
	if (now?.bar === null && now.back !== undefined) return { bar: null, back: now.back };
	return { bar: now?.bar ?? null };
}

/** Matches one category's items into a report, naming Dorico's behaviours when `dorico`. */
class Matcher {
	constructor(
		readonly r: ChartReport,
		readonly dorico: boolean,
	) {}

	private difference(category: Category, was?: Item, now?: Item): Difference {
		const place = placeOf(was, now);
		const d: Difference = { category, ...place, was: shown(was), now: shown(now) };
		const known = this.dorico ? RULES.find(([, test]) => test(d, now))?.[0] : undefined;
		return known ? { ...d, known } : d;
	}

	private one(category: Category, w: Item, n: Item | undefined): void {
		if (!n) this.r.lost.push(this.difference(category, w));
		else if (n.text === w.text) this.r.kept[category]++;
		else if (w.meaning !== undefined && n.meaning === w.meaning) {
			const d = this.difference(category, w, n);
			this.r.respelled.push(this.dorico ? { ...d, known: KNOWN.kindNames } : d);
		} else this.r.changed.push(this.difference(category, w, n));
	}

	match(category: Category, was: Item[], now: Item[]): void {
		const back = new Map(now.map((i) => [i.key, i]));
		for (const w of was) {
			this.one(category, w, back.get(w.key));
			back.delete(w.key);
		}
		for (const n of back.values()) this.r.added.push(this.difference(category, undefined, n));
	}
}

// --- the two charts, aligned ---

/** Each side's keys and places from the alignment: a pair shares a key, and the returned bar takes the written bar's number. */
function sides(pairs: Pair[], n: number, m: number) {
	const was = { keys: Array<string>(n).fill(""), places: Array<Place>(n).fill({ bar: null }) };
	const now = { keys: Array<string>(m).fill(""), places: Array<Place>(m).fill({ bar: null }) };
	pairs.forEach(([i, j], k) => {
		if (i !== null) {
			was.keys[i] = j === null ? `w${i}` : `a${k}`;
			was.places[i] = { bar: i + 1 };
		}
		if (j !== null) {
			now.keys[j] = i === null ? `n${j}` : `a${k}`;
			now.places[j] = i === null ? { bar: null, back: j + 1 } : { bar: i + 1 };
		}
	});
	return { was, now };
}

function aligned(original: string, returned: string) {
	const a = readChart(original);
	const b = readChart(returned);
	const { pairs, byIndex } = alignBars(barKeys(a), barKeys(b), writtenKeys(a), writtenKeys(b));
	const { was, now } = sides(pairs, a.rows.length, b.rows.length);
	const chart = (c: typeof a, s: typeof was): Chart => ({ ...c, ...s });
	return { was: chart(a, was), now: chart(b, now), byIndex };
}

function empty(name: string, was: number, now: number): ChartReport {
	const kept = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>;
	return {
		name,
		bars: { was, now },
		playsTheSame: false,
		pairedByIndex: false,
		kept,
		changed: [],
		lost: [],
		added: [],
		respelled: [],
		diagnostics: [],
	};
}

const diagnosticLines = (returned: Returned, c: Chart) => [
	...returned.diagnostics.map((d) => `${d.severity}: ${d.message}`),
	...c.parse.diagnostics.map((d) => `chart line ${d.line}: ${d.severity}: ${d.message}`),
];

const sounds = (was: Chart, now: Chart) =>
	JSON.stringify(soundingRows(was)) === JSON.stringify(soundingRows(now));

/** The chart as written (`original`) against the import of Dorico's file (`returned`). */
export function compareCharts(
	name: string,
	original: string,
	returned: Returned,
	options: CompareOptions = {},
): ChartReport {
	if (returned.text === "") {
		const r = empty(name, readChart(original).rows.length, 0);
		const why = returned.diagnostics.filter((d) => d.severity === "error").map((d) => d.message);
		return { ...r, error: `the import wrote no chart: ${why.join("; ") || "no reason given"}` };
	}
	const { was, now, byIndex } = aligned(original, returned.text);
	const r = empty(name, was.rows.length, now.rows.length);
	r.playsTheSame = sounds(was, now);
	r.pairedByIndex = byIndex;
	r.diagnostics = diagnosticLines(returned, now);
	const m = new Matcher(r, options.dorico ?? true);
	const labels = (j: number) => partLabel(was, j);
	const each: [Category, (c: Chart) => Item[]][] = [
		["bars", barItems],
		["chords", chordItems],
		["lines", lineItems],
		["parts", (c) => partItems(c, labels)],
		["sections", sectionItems],
		["key", (c) => changeItems(c, keyText(c))],
		["meter", (c) => changeItems(c, meterText(c))],
		["tempo", (c) => changeItems(c, tempoText(c))],
		["feel", (c) => changeItems(c, feelText(c))],
		["structure", structureItems],
		["lyrics", lyricItems],
		["text", textItems],
	];
	for (const [category, items] of each) m.match(category, items(was), items(now));
	return r;
}

// --- the report as text ---

const LIST = 12;
const OURS = " [also without Dorico]";
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const signature = (d: Difference) => `${d.category}|${d.bar}|${d.back}|${d.was}|${d.now}`;
/** A moved mark's new place: `after bar 5` from `To Coda after bar 5`. */
const newPlace = (now: string) => /\b(?:after|before) .*$/.exec(now)?.[0] ?? now;

function what(d: Difference, verb: string): string {
	if (verb === "lost") return `${d.was} lost`;
	if (verb === "added") return `${d.now} added`;
	if (d.category === "structure" && verb === "became")
		return `${d.was} moved to ${newPlace(d.now)}`;
	return `${d.was} ${verb} ${d.now}`;
}

function differenceLine(d: Difference, verb: string, ours: Set<string>): string {
	// A structural mark names its own bar.
	const where =
		d.category === "structure" || (d.bar === null && !d.back) ? "" : `${placeText(d)}: `;
	const known = d.known ? ` (${d.known})` : "";
	return `    ${where}${what(d, verb)}${known}${ours.has(signature(d)) ? OURS : ""}`;
}

function categoryLines(r: ChartReport, c: Category, ours: Set<string>): string[] {
	const pick = (ds: Difference[]) => ds.filter((d) => d.category === c);
	const [changed, lost, added, respelled] = [
		pick(r.changed),
		pick(r.lost),
		pick(r.added),
		pick(r.respelled),
	];
	if (r.kept[c] + changed.length + lost.length + added.length + respelled.length === 0) return [];
	const spelled = respelled.length ? `, ${respelled.length} respelled` : "";
	const items = [
		...changed.map((d) => differenceLine(d, "became", ours)),
		...lost.map((d) => differenceLine(d, "lost", ours)),
		...added.map((d) => differenceLine(d, "added", ours)),
		...respelled.map((d) => differenceLine(d, "respelled", ours)),
	];
	return [
		`  ${c}: ${r.kept[c]} kept, ${changed.length} changed, ${lost.length} lost, ${added.length} added${spelled}`,
		...items.slice(0, LIST),
		...(items.length > LIST ? [`    … ${items.length - LIST} more`] : []),
	];
}

function diagnosticsLines(r: ChartReport, baseline: ChartReport | undefined): string[] {
	if (!r.diagnostics.length) return [];
	const ours = new Set(baseline?.diagnostics ?? []);
	return [
		"  import diagnostics:",
		...r.diagnostics.map((d) => `    ${d}${ours.has(d) ? OURS : ""}`),
	];
}

/** The report as text; a difference `baseline` (our own round trip, without Dorico) also shows is marked as ours. */
export function formatReport(r: ChartReport, baseline?: ChartReport): string {
	const head = `${r.name}: ${plural(r.bars.was, "played bar")}, ${r.bars.now} back`;
	if (r.error) return `${head}\n  ${r.error}`;
	const all = (b: ChartReport) => [...b.changed, ...b.lost, ...b.added, ...b.respelled];
	const ours = new Set(baseline ? all(baseline).map(signature) : []);
	return [
		`${head}; ${r.playsTheSame ? "plays the same" : "plays differently"}`,
		...(r.pairedByIndex ? ["  (too long to align: bars paired by index)"] : []),
		...CATEGORIES.flatMap((c) => categoryLines(r, c, ours)),
		...diagnosticsLines(r, baseline),
	].join("\n");
}
