/**
 * The spreads into a call's arguments in a TypeScript source: `f(...xs)`,
 * `a.push(...xs)`, `Math.max(...xs)`, `new X(...xs)`. Each passes one
 * argument per element, and an engine takes only so many (V8 about 100,000
 * by default, Bun far more), so a spread of an array whose length the input
 * sets throws a `RangeError` on a large enough input. A rest parameter
 * (`(...args) =>`, `function f(...xs) {`) is not a spread and is not found,
 * nor is a spread into an array or object literal.
 *
 * A small scanner, not a parser: it blanks comments, strings, template text
 * and regular expressions, pairs the brackets, and takes a `...` whose
 * innermost bracket is a `(` that a call opens and that `=>`, `{` or `:`
 * does not follow when it closes. Each hit is its 1-based line.
 */
export function spreadArgs(source: string): number[] {
	const code = blank(source);
	const hits = new Set<number>();
	walkBrackets(code, (i, open, close) => {
		if (open !== undefined && code[open] === "(" && isCall(code, open, close.get(open)))
			hits.add(source.slice(0, i).split("\n").length);
	});
	return [...hits].sort((a, b) => a - b);
}

const OPENS = "([{";
const CLOSES = ")]}";

/**
 * Pair the brackets, then visit each `...` with the innermost bracket open
 * at it (an index into `code`) and the map of each opening bracket to its close.
 */
function walkBrackets(
	code: string,
	visit: (i: number, open: number | undefined, close: Map<number, number>) => void,
): void {
	const close = new Map<number, number>();
	const dots: [number, number | undefined][] = [];
	const stack: number[] = [];
	for (let i = 0; i < code.length; i++) {
		const c = code[i] as string;
		if (OPENS.includes(c)) stack.push(i);
		else if (CLOSES.includes(c)) {
			const o = stack.pop();
			if (o !== undefined) close.set(o, i);
		} else if (code.startsWith("...", i)) {
			dots.push([i, stack.at(-1)]);
			i += 2;
		}
	}
	for (const [i, open] of dots) visit(i, open, close);
}

const NOT_CALLS = new Set([
	"if",
	"for",
	"while",
	"switch",
	"catch",
	"return",
	"typeof",
	"function",
]);

/**
 * Whether the `(` at `open` starts a call's arguments, not a parameter list or a grouping.
 * Known gaps (a review's 70 patterns, 2026-11-30): a call whose `)` is followed by `:` is
 * taken for a parameter list with a return type, so `cond ? f(...xs) : y` and `case f(...xs):`
 * are missed, as are `f!(...xs)` and a call followed by a block. No false positives.
 */
function isCall(code: string, open: number, end: number | undefined): boolean {
	const after = end === undefined ? "" : code.slice(end + 1).trimStart();
	if (after.startsWith("=>") || after.startsWith("{") || /^:(?!:)/.test(after)) return false;
	// What comes before the `(`: a name, `)`, `]`, `>` (type arguments) or `.` makes it a call.
	const before = code.slice(0, open).trimEnd();
	const word = /([A-Za-z_$][\w$]*)$/.exec(before)?.[1];
	if (word) return !NOT_CALLS.has(word);
	return /[)\]>.]$/.test(before);
}

/** A scan of the source: where it is, its output, and each open template's brace depth (-1 in its text). */
type Scan = {
	s: string;
	out: string[];
	i: number;
	depth: number;
	templates: number[];
	last: string;
};

/** The source with comments, strings, template text and regular expressions blanked, lines kept. */
function blank(source: string): string {
	const scan: Scan = { s: source, out: source.split(""), i: 0, depth: 0, templates: [], last: "" };
	while (scan.i < source.length) step(scan);
	return scan.out.join("");
}

function wipe(scan: Scan, from: number, to: number): void {
	for (let k = from; k < to; k++) if (scan.out[k] !== "\n") scan.out[k] = " ";
}

/** One token: template text, a comment, a string, a template's start, a regular expression or code. */
function step(scan: Scan): void {
	const { s, i } = scan;
	const c = s[i] as string;
	if (scan.templates.at(-1) === -1) templateText(scan);
	else if (s.startsWith("//", i)) skipTo(scan, s.indexOf("\n", i), 0);
	else if (s.startsWith("/*", i)) skipTo(scan, s.indexOf("*/", i + 2), 2);
	else if (c === '"' || c === "'") quoted(scan, c);
	else if (c === "`") templateStart(scan);
	else if (c === "/" && regexMayStart(scan)) regex(scan);
	else code(scan, c);
}

/** Blank up to `end` (and `extra` characters past it), or to the end. */
function skipTo(scan: Scan, end: number, extra: number): void {
	const to = end === -1 ? scan.s.length : end + extra;
	wipe(scan, scan.i, to);
	scan.i = to;
}

/** Blank from the character after the one at `start` up to `scan.i`, then step past `scan.i`. */
function closeToken(scan: Scan, start: number): void {
	wipe(scan, start + 1, scan.i);
	scan.i++;
	scan.last = "x";
}

function quoted(scan: Scan, quote: string): void {
	const { s } = scan;
	const start = scan.i++;
	while (scan.i < s.length && s[scan.i] !== quote && s[scan.i] !== "\n")
		scan.i += s[scan.i] === "\\" ? 2 : 1;
	closeToken(scan, start);
}

function templateStart(scan: Scan): void {
	scan.templates.push(-1);
	scan.i++;
}

/** A template's text up to its end or its next `${`, which is blanked as its `}` is, so the brackets still pair. */
function templateText(scan: Scan): void {
	const { s } = scan;
	const start = scan.i;
	while (scan.i < s.length && s[scan.i] !== "`" && !s.startsWith("${", scan.i))
		scan.i += s[scan.i] === "\\" ? 2 : 1;
	const ends = s[scan.i] === "`";
	wipe(scan, start, ends ? scan.i : scan.i + 2);
	if (ends) scan.templates.pop();
	else {
		scan.templates[scan.templates.length - 1] = scan.depth;
		scan.depth++;
		scan.i++;
	}
	scan.i++;
	scan.last = "x";
}

/** Whether a `/` here starts a regular expression, not a division: after an operator, a bracket or `return`. */
function regexMayStart(scan: Scan): boolean {
	if (scan.last === "" || /[(,=:[!&|?{};+\-*%<>~^]/.test(scan.last)) return true;
	return /\breturn$/.test(scan.s.slice(Math.max(0, scan.i - 7), scan.i).trimEnd());
}

function regex(scan: Scan): void {
	const { s } = scan;
	const start = scan.i++;
	let inClass = false;
	while (scan.i < s.length && s[scan.i] !== "\n" && (inClass || s[scan.i] !== "/")) {
		const c = s[scan.i];
		if (c === "\\") scan.i++;
		else if (c === "[" || c === "]") inClass = c === "[";
		scan.i++;
	}
	closeToken(scan, start);
}

/** Code: braces count, and a `}` that closes a template's placeholder returns to its text. */
function code(scan: Scan, c: string): void {
	if (c === "{") scan.depth++;
	if (c === "}") scan.depth--;
	if (c === "}" && scan.templates.at(-1) === scan.depth) {
		scan.out[scan.i] = " ";
		scan.templates[scan.templates.length - 1] = -1;
	} else if (!/\s/.test(c)) scan.last = c;
	scan.i++;
}
