/**
 * The played bars of two charts paired before they are compared (for
 * scripts/dorico-roundtrip-compare.ts): a bar inserted or lost then shows
 * as that one bar, not as every later bar changed. The longest common
 * subsequence of the bars' keys, after the common start and end are taken
 * off; between two paired bars, as many bars lost as added are paired as
 * changed bars. The middle's table is bounded: past `LIMIT` cells it is
 * paired by index and the result says so.
 */

/** A `was` bar and a `now` bar paired, or a bar with no partner (null on the other side), in played order. */
export type Pair = [number | null, number | null];

export type Alignment = { pairs: Pair[]; byIndex: boolean };

/** The most cells the table may have: a 2,000-bar middle on each side. */
const LIMIT = 4_000_000;

/** Two charts' bar keys, with each bar's tie-breaker (its written bar), the middle cut out by `from` and `to`. */
type Sides = { a: string[]; b: string[]; ta: string[]; tb: string[] };

/** A match counts this much, and a match whose tie-breakers agree one more: the most matches first, then the most agreeing. */
const MATCH = 1000;

/** How many bars `s` shares at the start, and then at the end, keys and tie-breakers alike. */
function common(s: Sides): [number, number] {
	const same = (i: number, j: number) => s.a[i] === s.b[j] && s.ta[i] === s.tb[j];
	const [n, m] = [s.a.length, s.b.length];
	let start = 0;
	while (start < n && start < m && same(start, start)) start++;
	let end = 0;
	while (end < n - start && end < m - start && same(n - 1 - end, m - 1 - end)) end++;
	return [start, end];
}

/** The middle paired by index: what is left over on the longer side has no partner. */
function byIndex(n: number, m: number): Pair[] {
	return Array.from(
		{ length: Math.max(n, m) },
		(_, i): Pair => [i < n ? i : null, i < m ? i : null],
	);
}

/** What pairing `a[i]` with `b[j]` is worth: nothing unless their keys match. */
const worth = (s: Sides, i: number, j: number) =>
	s.a[i] === s.b[j] ? MATCH + (s.ta[i] === s.tb[j] ? 1 : 0) : 0;

/** The weighted longest common subsequence's table, over the suffixes. */
function table(s: Sides): Int32Array {
	const w = s.b.length + 1;
	const t = new Int32Array((s.a.length + 1) * w);
	for (let i = s.a.length - 1; i >= 0; i--)
		for (let j = s.b.length - 1; j >= 0; j--) {
			const skip = Math.max(t[(i + 1) * w + j] ?? 0, t[i * w + j + 1] ?? 0);
			const v = worth(s, i, j);
			t[i * w + j] = v ? Math.max(skip, (t[(i + 1) * w + j + 1] ?? 0) + v) : skip;
		}
	return t;
}

/** The middle by the weighted longest common subsequence: matches, and the bars between them unpaired. */
function lcs(s: Sides): Pair[] {
	const t = table(s);
	const w = s.b.length + 1;
	const [n, m] = [s.a.length, s.b.length];
	const at = (i: number, j: number) => t[i * w + j] ?? 0;
	const matches = (i: number, j: number) =>
		i < n && j < m && worth(s, i, j) > 0 && at(i, j) === at(i + 1, j + 1) + worth(s, i, j);
	const dropA = (i: number, j: number) => j >= m || (i < n && at(i + 1, j) >= at(i, j + 1));
	const out: Pair[] = [];
	let [i, j] = [0, 0];
	while (i < n || j < m) {
		if (matches(i, j)) out.push([i++, j++]);
		else if (dropA(i, j)) out.push([i++, null]);
		else out.push([null, j++]);
	}
	return out;
}

/** Between two matches, as many lost as added are paired in order as changed bars. */
function pairGaps(pairs: Pair[]): Pair[] {
	const out: Pair[] = [];
	let gap: Pair[] = [];
	const flush = () => {
		const lost = gap.filter(([i]) => i !== null);
		const added = gap.filter(([, j]) => j !== null);
		if (lost.length === added.length)
			out.push(...lost.map(([i], k): Pair => [i, added[k]?.[1] ?? null]));
		else out.push(...gap);
		gap = [];
	};
	for (const p of pairs) {
		if (p[0] !== null && p[1] !== null) {
			flush();
			out.push(p);
		} else gap.push(p);
	}
	flush();
	return out;
}

const shift = (pairs: Pair[], by: number): Pair[] =>
	pairs.map(([i, j]) => [i === null ? null : i + by, j === null ? null : j + by]);

/**
 * The bars `was` and `now`, each a key per played bar, paired in played
 * order. `wasTie` and `nowTie` (each bar's written number, say) choose
 * among pairings with as many matches: the one where they agree most.
 */
export function alignBars(
	was: string[],
	now: string[],
	wasTie: string[] = [],
	nowTie: string[] = [],
): Alignment {
	const [start, end] = common({ a: was, b: now, ta: wasTie, tb: nowTie });
	const cut = <T>(x: T[], len: number) => x.slice(start, len - end);
	const s: Sides = {
		a: cut(was, was.length),
		b: cut(now, now.length),
		ta: cut(wasTie, was.length),
		tb: cut(nowTie, now.length),
	};
	const tooLong = (s.a.length + 1) * (s.b.length + 1) > LIMIT;
	const middle = tooLong ? byIndex(s.a.length, s.b.length) : pairGaps(lcs(s));
	const tail = Array.from(
		{ length: end },
		(_, k): Pair => [was.length - end + k, now.length - end + k],
	);
	return { pairs: [...byIndex(start, start), ...shift(middle, start), ...tail], byIndex: tooLong };
}
