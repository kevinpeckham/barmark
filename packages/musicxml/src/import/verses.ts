/**
 * Verses as lyric rows (grammar 7.7): verse 1 is on the singing line's
 * notes, later verses of the singer are `lyrics N:` rows under each system,
 * a lyric staff's words are rows on no melody, and a section sung again
 * with new words is a replay whose rows carry them. Also what the chart
 * means to sing, bar by bar, for the self-check.
 */
import type { Losses } from "./losses.js";
import type { SungEvent, Words } from "./lyrics.js";
import type { ImportedPart } from "./parts.js";

/**
 * Whose words the lyric rows write: the singer's (`owner`, the first part
 * with a voice instrument, else the first that sings, as grammar 7.7
 * reads it) from verse 2, or a lyric staff's from verse 1.
 */
export type Verses = {
	words: Words;
	from: number;
	owner: number | null;
	/**
	 * The rows' holds as written, by `holdKey`: those barmark sings, and
	 * those it can't (written `--`); and where each verse's rows ended, by
	 * verse and last bar (`endKey`), and its latest row: whether it ended
	 * holding a syllable, which a row starting with `/` holds on.
	 */
	holds: {
		kept: Set<string>;
		dropped: Set<string>;
		ends: Map<string, RowEnd>;
		latest: Map<number, RowEnd>;
	};
	/** Where a hold the rows can't carry is reported. */
	losses: Losses | null;
	/** The lyric cells the rows may still write, and the verses left out; none, no bound. */
	cells?: Cells;
};

/**
 * The import's budget of lyric cells (`lyricCellsFor`): what is left and
 * the bound; `plays`, how many times the chart plays a written bar; and by
 * written bar the highest verse its rows kept where some were left out
 * (the verses kept are the lowest, so every verse above it is left out:
 * one number a bar, not one a verse), and the measures already named in
 * a warning.
 */
export type Cells = {
	left: number;
	most: number;
	plays: (bar: number) => number;
	/** Plays a written bar's rows have beyond its own: the replays that sing them again (`payForReplay`). */
	again: Map<number, number>;
	keptTo: Map<number, number>;
	named: Set<string>;
};

/** Whether `cells` left verse `verse` out of written bar `bar`'s rows. */
const leftOut = (cells: Cells | undefined, bar: number, verse: number) =>
	verse > (cells?.keptTo.get(bar) ?? Number.POSITIVE_INFINITY);

/**
 * What one verse over `bars` costs: barmark charges a bar a unit for each
 * verse it sings each time it plays the bar again, the singer's notes
 * included. A system's bars are first played where they are written, so
 * they are charged their later plays; a replay's every play, since it
 * plays its section's bars again. At least one a bar, so rows sung once
 * are bounded too.
 */
const weightOf = (cells: Cells, bars: RowBar[], replay: boolean) =>
	bars.reduce(
		(n, { bar }) =>
			n +
			(replay
				? Math.max(1, cells.plays(bar))
				: Math.max(1, cells.plays(bar) - 1 + (cells.again.get(bar) ?? 0))),
		0,
	);

/**
 * A replay that sings its root's words sings the root's rows again: each
 * of its bars' plays is added to the root bar it replays (bar `k` of
 * `replay` to `root[k]`, written bars), so the root's rows are charged
 * for every time they are sung, before they are written.
 */
export function payForReplay(v: Verses | null, replay: RowBar[], root: number[]): void {
	const cells = v?.cells;
	if (!cells) return;
	replay.forEach(({ bar }, k) => {
		const to = root[k];
		if (to !== undefined)
			cells.again.set(to, (cells.again.get(to) ?? 0) + Math.max(1, cells.plays(bar)));
	});
}

/**
 * Sets aside one verse of a replay that sings other words (`replay`, its
 * written bars), and the singer's notes where its rows don't sing verse 1:
 * its least, which it always keeps (`replayRows` gives it back). Done for
 * every replay before any row is written, so the least always fits.
 */
export function reserveReplay(v: Verses | null, replay: RowBar[]): number {
	const cells = v?.cells;
	if (!v || !cells || replay.length === 0) return 0;
	const sung = versesOver(v, replay);
	const notes = v.from === 2 && (sung[0] ?? 1) !== 1 ? 1 : 0;
	const reserved = (1 + notes) * weightOf(cells, replay, true);
	cells.left -= reserved;
	return reserved;
}

/**
 * The verses of `sung` whose rows over `bars` (a replay's, when `replay`)
 * fit the budget, after the singer's own verse on the notes where no row
 * sings verse 1 (charged first, and never left out): the lowest-numbered
 * that fit are kept and charged, and the rest of these bars' are left
 * out, with a warning at `at` (`message`, given the bound), each measure
 * named once.
 */
function fitting(v: Verses, sung: number[], bars: RowBar[], at: string, replay: boolean): number[] {
	const cells = v.cells;
	if (!cells || bars.length === 0) return sung;
	const weight = weightOf(cells, bars, replay);
	if (v.from === 2 && sung[0] !== 1) cells.left -= weight;
	// A replay keeps its lowest verse: set aside for it (`reserveReplay`), and cheaper than its root's rows.
	const least = replay ? 1 : 0;
	const kept = Math.max(least, Math.min(sung.length, Math.floor(cells.left / weight)));
	cells.left -= kept * weight;
	if (kept === sung.length) return sung;
	leaveOut(v, cells, bars, sung[kept - 1] ?? v.from - 1, at, replay);
	return sung.slice(0, kept);
}

/** Marks every verse past `to` over `bars` as left out, and warns at `at` (each measure once). */
function leaveOut(
	v: Verses,
	cells: Cells,
	bars: RowBar[],
	to: number,
	at: string,
	replay: boolean,
) {
	for (const { bar } of bars) cells.keptTo.set(bar, to);
	if (cells.named.has(at)) return;
	cells.named.add(at);
	const message = replay ? REPLAY_LEFT_OUT : SYSTEM_LEFT_OUT;
	v.losses?.add(`cells ${message(0)}`, message(cells.most), undefined, at);
}

/** A system's rows past the budget. */
const SYSTEM_LEFT_OUT = (most: number) =>
	`verses past ${most.toLocaleString("en-US")} lyric cells left out, not sung`;
/** A replay's rows past the budget. */
const REPLAY_LEFT_OUT = (most: number) =>
	`a replay's verses past ${most.toLocaleString("en-US")} lyric cells left out, not sung`;

/** Where a verse's row ended: holding a syllable or not, and whether its last bar plays plainly. */
type RowEnd = { holding: boolean; plain: boolean };

const endKey = (verse: number, bar: number) => `${verse}|${bar}`;

const newHolds = () => ({
	kept: new Set<string>(),
	dropped: new Set<string>(),
	ends: new Map<string, RowEnd>(),
	latest: new Map<number, RowEnd>(),
});

const HOLD_LOST =
	"a syllable held into a lyric row across a repeat or ending, written -- (barmark can't be sure what it holds there)";

const sameEnding = (a: RowBar, b: RowBar) => a.ending?.join() === b.ending?.join();

/**
 * What a row starts holding, as barmark plays it: what its verse's row
 * just before left held, when that is sure. Before an ending, the
 * repeat's body is just before, for an ending whose passes sing the
 * verse; else the bar before, both playing plainly. Otherwise nothing,
 * and a hold the file carries in is written `--`, which barmark then
 * reads as it means.
 */
function carried(bars: RowBar[], verse: number, holds: Verses["holds"]): boolean {
	const first = bars[0];
	if (!first) return false;
	return first.ending ? intoEnding(bars, first, verse, holds) : plainly(bars, first, verse, holds);
}

/** An ending's row holds what the repeat's body left held, when its passes sing the verse. */
function intoEnding(bars: RowBar[], first: RowBar, verse: number, holds: Verses["holds"]): boolean {
	const body = holds.ends.get(endKey(verse, first.body ?? -1));
	const sings = first.ending?.includes(verse) === true;
	return body?.holding === true && sings && bars.every((b) => sameEnding(b, first));
}

/** A plainly played row holds what the plainly played bar before it left held. */
function plainly(bars: RowBar[], first: RowBar, verse: number, holds: Verses["holds"]): boolean {
	const end = holds.ends.get(endKey(verse, first.bar - 1));
	return end?.holding === true && end.plain && bars.every((b) => b.plain === true);
}

/** Whether the file held a syllable into this row: the verse's latest row, or the body before its ending, ended holding one. */
function heldIn(bars: RowBar[], verse: number, holds: Verses["holds"]): boolean {
	const first = bars[0];
	const body = first?.ending ? holds.ends.get(endKey(verse, first.body ?? -1)) : undefined;
	return !!holds.latest.get(verse)?.holding || !!body?.holding;
}

/** A row's hold as the self-check knows it: the written bar it lies under, its verse and its onset as a share of the bar. */
const holdKey = (bar: number, verse: number, share: number) =>
	`${bar}|${verse}|${Math.round(share * 1e6)}`;

/**
 * A bar a row lies under: its measure, the written bar (its index in the
 * writer's bars), and how it plays: plainly, once each time it is reached
 * (no repeat or ending), so a verse's rows there are sung on every pass;
 * or in an ending (its numbers), after the repeat's body ending at
 * written bar `body`. `number` is the file's measure number.
 */
export type RowBar = {
	measure: number;
	bar: number;
	plain?: boolean;
	ending?: number[] | null;
	body?: number;
	number?: string | undefined;
};

const STAFF_LEFT_OUT = "the lyric staff's words left out: a part sings words of its own";

/** The singer by grammar 7.7's rule: the first part with a voice instrument, else the first whose notes carry syllables. */
function ownerOf(parts: ImportedPart[]): number | null {
	const voice = parts.findIndex((p) => p.instrument === "voice");
	const at = voice >= 0 ? voice : parts.findIndex((p) => p.sings?.words.verses.includes(1));
	return at < 0 ? null : at;
}

const hasWords = (p: ImportedPart) => (p.sings?.words.verses.length ?? 0) > 0;

/** Reports a part's verses 2 and later, which no row holds, in the measures they're sung in. */
function laterLeftOut(p: ImportedPart, singer: ImportedPart | undefined, losses: Losses): void {
	const why = singer
		? `the lyric rows are ${singer.name}'s`
		: "no part sings verse 1 or is a voice to sing them";
	const message = `verses 2 and later in ${p.name} left out (${why})`;
	p.sings?.words.bars.forEach((events, m) => {
		if (events.some((e) => [...e.tokens.keys()].some((v) => v > 1)))
			losses.add("verses", message, p.name, p.lyrics[m]?.number);
	});
}

/** Whose rows the chart writes, reporting the verses no row can hold (another part's later verses, a lyric staff beside parts that sing). */
export function versesOf(
	parts: ImportedPart[],
	staff: Words | null,
	losses: Losses,
	most = Number.POSITIVE_INFINITY,
	plays: (bar: number) => number = () => 1,
): Verses | null {
	const cells = (): Cells => ({
		left: most,
		most,
		plays,
		again: new Map(),
		keptTo: new Map(),
		named: new Set(),
	});
	const owner = ownerOf(parts);
	const singer = owner === null ? undefined : parts[owner];
	parts.forEach((p, i) => {
		if (i !== owner) laterLeftOut(p, singer, losses);
	});
	if (staff && staff.verses.length > 0) {
		if (!parts.some(hasWords))
			return {
				words: staff,
				from: 1,
				owner,
				holds: newHolds(),
				losses,
				cells: cells(),
			};
		losses.add("staff", STAFF_LEFT_OUT);
	}
	const words = singer?.sings?.words;
	return words ? { words, from: 2, owner, holds: newHolds(), losses, cells: cells() } : null;
}

/**
 * A row's cells with each `/` read as barmark reads it (grammar 7.7): it
 * holds a syllable only after one of its verse's, until a breath. A row
 * starts holding what its verse's row before it left held when that is
 * sure (`carried`), else nothing. A `/` with nothing to hold (the file held a
 * syllable sung in another order than the chart plays) is written `--`,
 * which it means; the holds are noted for the self-check.
 */
function settled(cells: string[], bars: RowBar[], verse: number, v: Verses) {
	const holds = v.holds;
	const read = reader(v, carried(bars, verse, holds), heldIn(bars, verse, holds));
	const out = cells
		.map((cell, c) => {
			const slots = cell.split(" ");
			const bar = bars[c];
			return slots
				.map((slot, i) => {
					const members = slot.split("_");
					return members
						.map((token, j) => {
							const share = (i * members.length + j) / (slots.length * members.length);
							return read(token, holdKey(bar?.bar ?? -1, verse, share), bar?.number);
						})
						.join("_");
				})
				.join(" ");
		})
		.map(breathes);
	const last = bars.at(-1);
	const end = { holding: read.holding(), plain: last?.plain === true };
	if (last) holds.ends.set(endKey(verse, last.bar), end);
	holds.latest.set(verse, end);
	return out;
}

/**
 * A row's tokens read in turn: a `/` holds while a syllable is held
 * (noted as kept or dropped by its key) and is `--` otherwise. A `/`
 * leading the row where the file held a syllable in (`heldIn`) that the
 * row can't carry is a loss, reported in its measure.
 */
function reader(v: Verses, carried: boolean, heldIn: boolean) {
	let holding = carried;
	let head = !carried && heldIn;
	const read = (token: string, key: string, measure: string | undefined) => {
		if (token !== "/") {
			holding = token !== "--";
			head = false;
			return token;
		}
		(holding ? v.holds.kept : v.holds.dropped).add(key);
		if (head) v.losses?.add("held", HOLD_LOST, undefined, measure);
		head = false;
		return holding ? token : "--";
	};
	return Object.assign(read, { holding: () => holding });
}

/** A cell, or a slot of it, that only breathes, written as one breath. */
function breathes(cell: string): string {
	const slots = cell.split(" ").map((slot) => (/^--(_--)*$/.test(slot) ? "--" : slot));
	return slots.every((slot) => slot === "--") ? "--" : slots.join(" ");
}

/** A cell's slots spread `by` times as many: each member a slot of its own (`a_b` by 2 is `a b`), or held (`/`) over the new ones; null where a slot can't be spread evenly. */
function spread(cell: string, by: number): string[] | null {
	const out: string[] = [];
	for (const slot of cell.split(" ")) {
		const members = slot.split("_");
		const g = members.length;
		if (by % g === 0) for (const m of members) out.push(m, ...Array<string>(by / g - 1).fill("/"));
		else if (g % by === 0)
			for (let i = 0; i < g; i += g / by) out.push(members.slice(i, i + g / by).join("_"));
		else return null;
	}
	return out;
}

/** A place in a bar, as a key: a share of the bar, rounded. */
const shareKey = (share: number) => Math.round(share * 1e6);

/** Whether a cell may be spread: not a bar held whole, and no breath (a hold after one holds nothing). */
const spreads = (cell: string) => cell !== "/" && !cell.includes("--");

/** The finest of a row's bars that may be spread, in slots a beat, as [n, d]. */
function finest(cells: string[], beats: number[]): [number, number] {
	let [n, d] = [0, 1];
	cells.forEach((cell, i) => {
		const [k, b] = [cell.split(" ").length, beats[i] ?? 4];
		if (spreads(cell) && k * d > n * b) [n, d] = [k, b];
	});
	return [n, d];
}

/** A cell spread to `want` slots, where that says nothing new (no new slot starts on a note); else as it is. */
function spreadTo(v: Verses, cell: string, want: number, measure: number): string {
	const k = cell.split(" ").length;
	if (!spreads(cell) || !Number.isInteger(want) || want <= k || want % k) return cell;
	const out = spread(cell, want / k)?.join(" ");
	if (out === undefined) return cell;
	const length = v.words.lengths[measure] ?? 4;
	const onsets = new Set(
		(v.words.bars[measure] ?? []).map((e) => shareKey(e.at.n / e.at.d / length)),
	);
	const before = new Set(startsAt(cell));
	return startsAt(out).every((at) => before.has(at) || !onsets.has(at)) ? out : cell;
}

/**
 * A row's cells on one grid, as a chart writes a row: a bar that needs
 * fewer slots than the finest bar (for its beats) is spread to as many,
 * its syllables held over the new slots (`fear` is `fear / /` beside
 * `grace / that`). Only where that says nothing new: never over a new
 * note (a hold there would sing on it) and never after a breath.
 */
function oneGrid(v: Verses, cells: string[], bars: RowBar[]): string[] {
	const beats = bars.map(({ measure }) => v.words.beats[measure] ?? 4);
	const [n, d] = finest(cells, beats);
	return cells.map((cell, i) =>
		spreadTo(v, cell, ((beats[i] ?? 4) * n) / d, bars[i]?.measure ?? -1),
	);
}

/** Where a cell's slots and members start, as `shareKey`s. */
function startsAt(cell: string): number[] {
	const slots = cell.split(" ");
	return slots.flatMap((slot, i) => {
		const members = slot.split("_");
		return members.map((_, j) =>
			shareKey((i * members.length + j) / (slots.length * members.length)),
		);
	});
}

/** A row: its label, then the verse's cell in each of these bars. */
function row(v: Verses, verse: number, label: string, bars: RowBar[]): string {
	const read = bars.map(({ measure }) => v.words.cell(verse, measure));
	const written = oneGrid(v, read, bars);
	const cells = v.words.onNotes ? settled(written, bars, verse, v) : written;
	return `${label} | ${cells.join(" | ")} |`;
}

/** The verses these bars sing, in order: from each measure's own, never every verse of the piece. */
function versesOver(v: Verses, bars: RowBar[]): number[] {
	const found = new Set<number>();
	for (const { measure } of bars)
		for (const verse of v.words.versesIn[measure] ?? []) found.add(verse);
	return [...found].sort((a, b) => a - b);
}

const labelOf = (verse: number, numbered: boolean) => (numbered ? `lyrics ${verse}:` : "lyrics:");

/**
 * The rows under a system: each later verse its bars sing (from verse 1
 * for a lyric staff), numbered when one is past verse 1, or in an ending
 * (`inEnding`) of a chart that numbers its verses; else verse 1 alone is
 * `lyrics:`.
 */
export function rowsUnder(v: Verses | null, bars: RowBar[], inEnding = false, at = ""): string[] {
	if (!v) return [];
	const all = versesOver(v, bars).filter((verse) => verse >= v.from);
	const sung = fitting(v, all, bars, at, false);
	const numbered = sung.some((n) => n !== 1) || (inEnding && v.words.verses.some((n) => n !== 1));
	return sung.map((verse) => row(v, verse, labelOf(verse, numbered), bars));
}

/** A bar's words as one key: every verse's tokens at their onsets. */
const barWords = (events: SungEvent[] | undefined) =>
	JSON.stringify((events ?? []).map((e) => [e.at, [...e.tokens].sort(([a], [b]) => a - b)]));

/**
 * Whether a replay (`replay`) sings other words than its root (`root`,
 * measures), bar by bar; `known` keeps each measure's words as one key,
 * so a root replayed many times is read once.
 */
export function singsOther(
	v: Verses | null,
	replay: RowBar[],
	root: number[],
	known: Map<number, string>,
): boolean {
	if (!v) return false;
	const key = (m: number) => {
		const k = known.get(m) ?? barWords(v.words.bars[m]);
		known.set(m, k);
		return k;
	};
	return replay.some((b, k) => key(b.measure) !== key(root[k] ?? -1));
}

/**
 * The rows under a replay heading that sings other words than the
 * section it replays (`singsOther`): one row per line the section is
 * written in (`lines`, positions in the section by written line), each
 * verse's rows starting again at its first line; a replay that sings
 * nothing breathes through. Its `reserved` least (`reserveReplay`) is
 * given back first, then its verses fit the budget (`fitting`; `at`
 * names the replay), never fewer than one.
 */
export function replayRows(
	v: Verses | null,
	replay: RowBar[],
	lines: number[][],
	at: string,
	reserved: number,
): string[] {
	if (!v) return [];
	if (v.cells) v.cells.left += reserved;
	const sung = versesOver(v, replay);
	const verses = fitting(v, sung.length > 0 ? sung : [1], replay, at, true);
	const numbered = verses.some((verse) => verse !== 1);
	return verses.flatMap((verse) =>
		lines.map((line) =>
			row(
				v,
				verse,
				labelOf(verse, numbered),
				line.flatMap((k) => replay[k] ?? []),
			),
		),
	);
}

/** A syllable as the self-check compares it: who sings it, its verse, its onset as a share of its bar, what it says and whether it lands on a note. */
export const sungKey = (part: string, verse: number, at: number, token: string, note: boolean) =>
	`${part}|${verse}|${Math.round(at * 1e6)}|${token}|${note}`;

/**
 * What measure `m` sings, as the chart means it: each part's syllables on
 * its notes (verse 1), and the rows' verses for their singer, or for no
 * one; `label` names a part as the chart does ("" when it names none).
 */
export function meantAt(
	parts: ImportedPart[],
	v: Verses | null,
	{ measure: m, bar }: RowBar,
	label: (p: number | null) => string,
): string[] {
	const share = (words: Words, e: SungEvent) => e.at.n / e.at.d / (words.lengths[m] ?? 4);
	// A row's `/` that barmark reads as nothing held, where every row that writes it says so.
	const unheld = (verse: number, at: number) => {
		const key = holdKey(bar, verse, at);
		return !!v?.holds.dropped.has(key) && !v.holds.kept.has(key);
	};
	const keys = (words: Words, who: string, verses: (n: number) => boolean) =>
		(words.bars[m] ?? []).flatMap((e) =>
			[...e.tokens]
				.filter(([verse]) => !leftOut(v?.cells, bar, verse))
				.filter(([verse, token]) => verses(verse) && (words.onNotes || token !== "/"))
				.filter(([verse, token]) => token !== "/" || verse === 1 || !unheld(verse, share(words, e)))
				.map(([verse, token]) => sungKey(who, verse, share(words, e), token, words.onNotes)),
		);
	// The singer's later verses are its rows; a lyric staff's rows are every verse.
	const later = (i: number) => v?.from === 2 && v.owner === i;
	const own = parts.flatMap((p, i) =>
		p.sings ? keys(p.sings.words, label(i), (n) => n === 1 || later(i)) : [],
	);
	const staff = v?.from === 1 ? keys(v.words, label(v.owner), () => true) : [];
	return [...own, ...staff];
}
