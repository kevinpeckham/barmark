/**
 * What a chart kept on its way through Dorico and back: the comparison
 * behind scripts/dorico-roundtrip.ts. Pure: the chart as written and the
 * import of Dorico's MusicXML in, a report out, by category in a
 * musician's terms. Bars are compared in PLAYED order with the round
 * trip's own yardstick (`played` in packages/musicxml/tests/import/played.ts,
 * built on barmark's `timeline`), so a repeat Dorico writes out or a
 * replay it spells as bars still plays the same. A chord is compared by
 * meaning (its pitch classes and bass): one Dorico spells another way is
 * respelled, not changed.
 */
import {
	type ChartParse,
	type Direction,
	type Line,
	parseChart,
	parseChord,
	parseNoteSet,
} from "barmark";
import { played, texts } from "../packages/musicxml/tests/import/played.js";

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

/** One thing that differs: `was` empty when Dorico added it, `now` empty when it was lost; `known` names Dorico's own behaviour. */
export type Difference = {
	category: Category;
	bar: number | null;
	was: string;
	now: string;
	known?: string;
};

export type ChartReport = {
	name: string;
	/** Played bars, as written and as they came back. */
	bars: { was: number; now: number };
	/** The yardstick: every played bar's meter, key, tempo, section, marks and every part's and line's timeline equal. */
	playsTheSame: boolean;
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

const KNOWN = {
	kindNames: "Dorico names a chord from its kind and degrees",
	globalChords: "Dorico puts one part's chord symbols on every part",
	article: 'Dorico drops a leading "a" from text',
	jumpWords: "Dorico draws jump marks from <sound> and writes their words again",
	repeatCount: "Dorico neither reads nor writes a repeat's play count",
} as const;

/** One comparable thing: matched by `key`, equal by `text`, the same by `meaning`, shown as `show`. */
type Item = {
	key: string;
	bar: number | null;
	text: string;
	meaning?: string;
	show?: string;
	/** On a returned part's bar: it plays the first part's chords. */
	echo?: boolean;
};

type Row = ReturnType<typeof played>[number];
type Timeline = string[];

// --- chord meaning ---

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const ALTER: Record<string, number> = { "#": 1, b: -1, x: 2 };

/** A note name's pitch class: `F#` 6, `Eb` 3. */
const pitchClass = (name: string): number =>
	([...name.slice(1)].reduce((pc, c) => pc + (ALTER[c] ?? 0), STEP[name[0] ?? "C"] ?? 0) % 12) + 12;

const pcs = (pitches: string[]) =>
	[...new Set(pitches.map((p) => pitchClass(p) % 12))].sort((a, b) => a - b).join(",");

/** A note with its octave as a MIDI number: `C4` 60. */
const midi = (p: string) => {
	const m = /^(.*?)(-?\d+)$/.exec(p);
	return m ? (pitchClass(m[1] ?? "C") % 12) + 12 * (Number(m[2]) + 1) : Number.NaN;
};

const PREFIX = /^(?:(?:eighth|sixteenth|accent|hit) )+/;

const chordPart = (chord: string) => {
	const c = chord ? parseChord(chord) : null;
	return c?.ok ? `${pcs(c.value.pitches)}/${pitchClass(c.value.bass) % 12}` : chord;
};

const notePart = (notes: string) => {
	const n = notes ? parseNoteSet(notes) : null;
	if (!n?.ok) return notes;
	return `{${n.value.pitches
		.map(midi)
		.sort((a, b) => a - b)
		.join(",")}}`;
};

/** What a timeline name means: a chord's pitch classes over its bass, a note set's pitches, else the name. */
function chordMeaning(name: string): string {
	const prefix = PREFIX.exec(name)?.[0] ?? "";
	const rest = name.slice(prefix.length);
	const brace = rest.includes("{") ? rest.indexOf("{") : rest.length;
	return prefix + chordPart(rest.slice(0, brace)) + notePart(rest.slice(brace));
}

const names = (t: Timeline) => t.map((e) => e.slice(e.indexOf(":") + 1));
const meaningOf = (t: Timeline) =>
	t
		.map((e) => `${e.slice(0, e.indexOf(":"))}:${chordMeaning(e.slice(e.indexOf(":") + 1))}`)
		.join(" ");
const showOf = (t: Timeline) => names(t).join(" ");

/** A timeline as an item: compared by its attacks, the same by its chords' meaning. */
const timelineItem = (key: string, bar: number, t: Timeline, label = ""): Item => ({
	key,
	bar,
	text: t.join(" "),
	meaning: meaningOf(t),
	show: label + showOf(t),
});

// --- what each category holds ---

const parsed = (text: string) => ({ parse: parseChart(text), rows: played(text) });
type Chart = ReturnType<typeof parsed>;

const ROW = {
	meter: 0,
	key: 1,
	tempo: 2,
	feel: 3,
	section: 4,
	rehearsal: 5,
	words: 6,
	slots: 7,
	lines: 8,
	parts: 9,
};
const at = <T>(row: Row, i: number) => row[i] as T;

const barItems = (c: Chart): Item[] =>
	c.rows.map((row, i) => ({
		key: String(i + 1),
		bar: i + 1,
		text: "bar",
		show: showOf(at<Timeline>(row, ROW.slots)),
	}));

const chordItems = (c: Chart): Item[] =>
	c.rows.map((row, i) => timelineItem(String(i + 1), i + 1, at<Timeline>(row, ROW.slots)));

function lineItems(c: Chart): Item[] {
	return c.rows.flatMap((row, i) => {
		const lines = at<Timeline[] | undefined>(row, ROW.lines) ?? [];
		const named = c.parse.bars[i]?.lines ?? [];
		return lines.map((t, j) => {
			const name = named[j]?.name || `line ${j + 1}`;
			return timelineItem(`${i + 1}|${name}`, i + 1, t, `${name}: `);
		});
	});
}

const partName = (p: { name: string; label?: string }) =>
	p.label ? `${p.label} = ${p.name}` : p.name;
const partLabel = (c: Chart, j: number) => {
	const p = c.parse.parts[j];
	return p?.label ?? p?.name ?? `part ${j + 1}`;
};

type PartRow = [Timeline, unknown] | null;

function partBarItems(c: Chart, labelOf: (j: number) => string): Item[] {
	return c.rows.flatMap((row, i) => {
		const parts = at<PartRow[] | undefined>(row, ROW.parts) ?? [];
		const first = parts[0]?.[0]?.join(" ");
		return parts.slice(1).map((p, k) => {
			const label = `${labelOf(k + 1)}: `;
			if (!p) return { key: `${i + 1}|${k + 1}`, bar: i + 1, text: "tacet", show: `${label}tacet` };
			return {
				...timelineItem(`${i + 1}|${k + 1}`, i + 1, p[0], label),
				echo: p[0].join(" ") === first,
			};
		});
	});
}

const declaredItems = (c: Chart): Item[] =>
	c.parse.parts.map((p, j) => ({ key: `p${j}`, bar: null, text: partName(p) }));

/** Section occurrences, matched by the played bar they start on (so one heading lost is one difference). */
const sectionItems = (c: Chart): Item[] =>
	c.parse.sections.map((s, i) => ({
		key: s.firstBar === null ? `none${i}` : String(s.firstBar),
		bar: s.firstBar,
		text: `${s.name.replace(/\s+/g, " ")}${s.replayOf === null ? "" : " (replay)"}`,
	}));

const MODES: Record<string, string> = { major: "", minor: "m" };

/** Where a per-bar value changes, as items keyed by bar. */
function changeItems(c: Chart, value: (row: Row) => string): Item[] {
	const out: Item[] = [];
	c.rows.forEach((row, i) => {
		const v = value(row);
		if (i === 0 || v !== value(c.rows[i - 1] as Row))
			out.push({ key: String(i + 1), bar: i + 1, text: v });
	});
	return out;
}

const keyText = (row: Row) => {
	const k = at<{ tonic: string; mode: string } | null>(row, ROW.key);
	return k ? `${k.tonic}${MODES[k.mode] ?? ` ${k.mode}`}` : "none";
};
const meterText = (row: Row) => {
	const m = at<{ n: number; d: number }>(row, ROW.meter);
	return `${m.n}/${m.d}`;
};
const tempoText = (row: Row) => String(at<number | null>(row, ROW.tempo) ?? "none");

const DIRECTION: Record<string, string> = {
	segno: "Segno",
	coda: "Coda",
	"to coda": "To Coda",
	fine: "Fine",
};

function directionName(d: Direction): string {
	if (d.kind !== "jump") return DIRECTION[d.kind] ?? d.kind;
	const from = d.to === "start" ? "D.C." : "D.S.";
	return d.al ? `${from} al ${d.al === "fine" ? "Fine" : "Coda"}` : from;
}

/** A repeat by how many times it plays: `|: … :| x3` and `| … | x3` alike. */
const repeatText = (r: number | "open" | null) =>
	`repeat x${r === null ? 2 : r === "open" ? " ..." : r}`;

type BarsLine = Extract<Line, { kind: "bars" }>;

/**
 * The written structure of one bar line, in order: endings, directions,
 * fermatas and repeats (where a repeat starts shows in the played order).
 */
function lineTokens(l: BarsLine): string[] {
	const cells = l.cells.flatMap((cell) =>
		cell.kind === "direction"
			? [directionName(cell.direction)]
			: cell.kind === "fermata"
				? ["fermata"]
				: [],
	);
	return [
		...(l.ending ? [`|${l.ending.join(",")}`] : []),
		...cells,
		...(l.closes || l.repeat !== null ? [repeatText(l.repeat)] : []),
	];
}

/** Lines that carry the written structure once: the first part's (or a tutti) bare line. */
function structureLines(p: ChartParse): BarsLine[] {
	const first = p.parts[0]?.label ?? p.parts[0]?.name;
	return p.lines.filter(
		(l): l is BarsLine =>
			l.kind === "bars" && l.lineName === undefined && (l.part === undefined || l.part === first),
	);
}

function structureTokens(p: ChartParse): string[] {
	const sections = p.lines.flatMap((l) =>
		l.kind === "section" && l.repeat !== null
			? [`## ${l.name} x${l.repeat === "open" ? " ..." : l.repeat}`]
			: [],
	);
	return [...structureLines(p).flatMap(lineTokens), ...sections];
}

/** A multiset as items: the nth copy of a token is keyed by its count, so only lost and added remain. */
function multiset(tokens: string[], prefix: string): Item[] {
	const seen = new Map<string, number>();
	return tokens.map((t) => {
		const n = (seen.get(t) ?? 0) + 1;
		seen.set(t, n);
		return { key: `${prefix}${t}#${n}`, bar: null, text: t };
	});
}

type Lyrics = NonNullable<ChartParse["bars"][number]["lyrics"]>[number];
const syllables = (l: Lyrics) =>
	l.syllables
		.map(({ syllable: s }) =>
			s.kind === "held" ? "_" : `${s.parts.join("~")}${s.continues ? "-" : ""}`,
		)
		.join(" ");

const lyricItems = (c: Chart): Item[] =>
	c.parse.bars.flatMap((b, i) =>
		(b.lyrics ?? [])
			.filter((l) => l.syllables.length > 0)
			.map((l) => ({
				key: `${i + 1}|${l.verse}`,
				bar: i + 1,
				text: `${l.verse}: ${syllables(l)}`,
			})),
	);

function textItems(c: Chart, text: string): Item[] {
	const credits = Object.entries(c.parse.credits).flatMap(([role, list]) =>
		list.map((t, i) => ({ key: `${role}${i}`, bar: null, text: `${role}: ${t}` })),
	);
	const marks = c.rows.flatMap((row, i): Item[] => {
		const r = at<string | null>(row, ROW.rehearsal);
		const w = at<{ text: string }[] | null>(row, ROW.words);
		return [
			...(r ? [{ key: `r${i + 1}`, bar: i + 1, text: `@${r}` }] : []),
			...(w?.length
				? [{ key: `w${i + 1}`, bar: i + 1, text: w.map((x) => `"${x.text}"`).join(" ") }]
				: []),
		];
	});
	return [
		...(c.parse.title === null ? [] : [{ key: "title", bar: null, text: `# ${c.parse.title}` }]),
		...credits,
		...marks,
		...multiset(
			texts(text).map((t) => t.text),
			"line|",
		),
	];
}

// --- matching ---

const dropArticle = (s: string) =>
	s
		.split(/\s+/)
		.filter((w) => w.toLowerCase() !== "a")
		.join(" ");
const JUMPS = /D\.S\.|D\.C\.|To Coda|Segno|Coda|Fine/;
const REPEAT_COUNT = /^repeat x(?!2$)/;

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

/** Dorico's own behaviour, when a difference is one we know. */
const knownFor = (d: Difference, now: Item | undefined) =>
	RULES.find(([, test]) => test(d, now))?.[0];

const shown = (i: Item | undefined) => (i ? (i.show ?? i.text) : "");

function difference(category: Category, was: Item | undefined, now: Item | undefined): Difference {
	const d: Difference = {
		category,
		bar: was?.bar ?? now?.bar ?? null,
		was: shown(was),
		now: shown(now),
	};
	const known = knownFor(d, now);
	return known ? { ...d, known } : d;
}

function compareItems(r: ChartReport, category: Category, was: Item[], now: Item[]): void {
	const back = new Map(now.map((i) => [i.key, i]));
	for (const w of was) {
		const n = back.get(w.key);
		back.delete(w.key);
		if (!n) r.lost.push(difference(category, w, undefined));
		else if (n.text === w.text) r.kept[category]++;
		else if (w.meaning !== undefined && n.meaning === w.meaning)
			r.respelled.push({ ...difference(category, w, n), known: KNOWN.kindNames });
		else r.changed.push(difference(category, w, n));
	}
	for (const n of back.values()) r.added.push(difference(category, undefined, n));
}

function empty(name: string, was: number, now: number): ChartReport {
	const kept = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>;
	return {
		name,
		bars: { was, now },
		playsTheSame: false,
		kept,
		changed: [],
		lost: [],
		added: [],
		respelled: [],
		diagnostics: [],
	};
}

const diagnosticLines = (returned: Returned, p: ChartParse) => [
	...returned.diagnostics.map((d) => `${d.severity}: ${d.message}`),
	...p.diagnostics.map((d) => `chart line ${d.line}: ${d.severity}: ${d.message}`),
];

/** The chart as written (`original`) against the import of Dorico's file (`returned`). */
export function compareCharts(name: string, original: string, returned: Returned): ChartReport {
	const was = parsed(original);
	if (returned.text === "") {
		const r = empty(name, was.rows.length, 0);
		const why = returned.diagnostics.filter((d) => d.severity === "error").map((d) => d.message);
		return { ...r, error: `the import wrote no chart: ${why.join("; ") || "no reason given"}` };
	}
	const now = parsed(returned.text);
	const r = empty(name, was.rows.length, now.rows.length);
	r.playsTheSame = JSON.stringify(was.rows) === JSON.stringify(now.rows);
	r.diagnostics = diagnosticLines(returned, now.parse);
	const labels = (j: number) => partLabel(was, j);
	const each: [Category, (c: Chart) => Item[]][] = [
		["bars", barItems],
		["chords", chordItems],
		["lines", lineItems],
		["parts", (c) => [...declaredItems(c), ...partBarItems(c, labels)]],
		["sections", sectionItems],
		["key", (c) => changeItems(c, keyText)],
		["meter", (c) => changeItems(c, meterText)],
		["tempo", (c) => changeItems(c, tempoText)],
		["feel", (c) => changeItems(c, (row) => at<string>(row, ROW.feel))],
		["structure", (c) => multiset(structureTokens(c.parse), "")],
		["lyrics", lyricItems],
	];
	for (const [category, items] of each) compareItems(r, category, items(was), items(now));
	compareItems(r, "text", textItems(was, original), textItems(now, returned.text));
	return r;
}

// --- the report as text ---

const LIST = 12;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const signature = (d: Difference) => `${d.category}|${d.bar}|${d.was}|${d.now}`;

function differenceLine(d: Difference, verb: string, ours: Set<string>): string {
	const where = d.bar === null ? "" : `bar ${d.bar}: `;
	const what =
		verb === "lost"
			? `${d.was} lost`
			: verb === "added"
				? `${d.now} added`
				: `${d.was} ${verb} ${d.now}`;
	const known = d.known ? ` (${d.known})` : "";
	return `    ${where}${what}${known}${ours.has(signature(d)) ? " [also without Dorico]" : ""}`;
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

/** The report as text; a difference `baseline` (our own round trip, without Dorico) also shows is marked as ours. */
export function formatReport(r: ChartReport, baseline?: ChartReport): string {
	const head = `${r.name}: ${plural(r.bars.was, "played bar")}, ${r.bars.now} back`;
	if (r.error) return `${head}\n  ${r.error}`;
	const ours = new Set(
		baseline
			? [...baseline.changed, ...baseline.lost, ...baseline.added, ...baseline.respelled].map(
					signature,
				)
			: [],
	);
	return [
		`${head}; ${r.playsTheSame ? "plays the same" : "plays differently"}`,
		...CATEGORIES.flatMap((c) => categoryLines(r, c, ours)),
		...(r.diagnostics.length
			? ["  import diagnostics:", ...r.diagnostics.map((d) => `    ${d}`)]
			: []),
	].join("\n");
}
