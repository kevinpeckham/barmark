/**
 * Seeded charts for the budget's bound (`budget-bound.test.ts`): sections,
 * replays, repeats with endings and counts, open repeats, fermatas, N.C.
 * and stops, `%`, groups, note sets and voicings, grids in several meters,
 * key, time and tempo changes, stacked verses, words, rehearsal marks,
 * parts, and long texts with backslashes, quotes and markup.
 */

/** A small, fast generator of numbers in [0, 1) from a seed. */
function rng(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const CHORDS = [
	"C",
	"G",
	"Am",
	"F",
	"Dm7",
	"D/F#",
	"Bb",
	"Cmaj7",
	"C7(b9)",
	"C(9)",
	"C(6)",
	"F#m7(b5)",
];
const CHORDS_ODD = [
	"C13(b9)/Eb",
	"C7(b9)(#11)(b13)/Db",
	"Cb",
	"E#m",
	"C6/9",
	"Cmaj7{E3 G3 B3}",
	"Dm7{D3 A3 C4}",
];
const OTHER = ["N.C.", "--", "/", "?", "{C3 E3 G3 Bb3}", "{C E G}", "^E", ">A", "C_D", "Am_G_F"];
const SYLLABLES = [
	"la",
	"the",
	"riv- er",
	"a- gain",
	"glow~and",
	"/",
	"--",
	"[we]",
	"#2",
	"\\up",
	"it's",
	"<b>bold</b>",
];
const TEXTS = [
	"Softly.",
	"Play [softly] {here}.",
	"# not a title",
	"a\\u0041b",
	'quote "x"',
	"<i>x</i>",
];
const NAMES = ["Verse", "Chorus", "Bridge", "Intro", 'Say "x"', "Back\\slash", "Chorus 2"];
const METERS = ["4/4", "3/4", "6/8", "12/8", "5/4", "2/2", "7/8", "1/4", "9/8"];

const CHANGES = [
	"key: D",
	"time: 3/4",
	"tempo: 120",
	"tempo: rit.",
	"feel: swing",
	"tempo: a tempo",
];

/** One chart's draws: each method one choice, so that none grows past a few branches. */
class Seeded {
	readonly next: () => number;
	readonly out: string[] = [];
	readonly written: string[] = [];
	readonly parts: boolean;
	constructor(seed: number) {
		this.next = rng(seed);
		this.parts = this.chance(0.12);
	}
	chance(p: number): boolean {
		return this.next() < p;
	}
	pick<T>(a: readonly T[]): T {
		return a[Math.floor(this.next() * a.length)] as T;
	}
	int(lo: number, hi: number): number {
		return lo + Math.floor(this.next() * (hi - lo + 1));
	}
	/** A text, now and then repeated many times over. */
	long(s: string): string {
		return this.chance(0.05) ? s.repeat(this.int(5, 40)) : s;
	}
	slot(): string {
		const x = this.next();
		if (x < 0.55) return this.pick(CHORDS);
		return x < 0.75 ? this.pick(CHORDS_ODD) : this.pick(OTHER);
	}
	slots(first: boolean): string {
		const text = Array.from({ length: this.chance(0.6) ? 1 : this.int(2, 6) }, () =>
			this.slot(),
		).join(" ");
		return first && text.startsWith("/") ? `C${text.slice(1)}` : text;
	}
	/** A cell's slots with a word, a time change or a rehearsal mark before them now and then. */
	marked(text: string): string {
		let cell = text;
		if (this.chance(0.06))
			cell = `"${this.long(this.pick(["solo", "fill [it]", "x3", "loud\\u"]))}" ${cell}`;
		if (this.chance(0.04)) cell = `[${this.pick(METERS)}] ${cell}`;
		if (!this.parts && this.chance(0.04)) cell = `@${this.pick(["A", "B", "C2"])} | ${cell}`;
		return cell;
	}
	cell(first: boolean): string {
		if (!first && this.chance(0.08)) return "%";
		if (this.chance(0.04)) return "...";
		return this.marked(this.slots(first));
	}
	sung(): string {
		return Array.from({ length: this.int(1, 4) }, () => this.long(this.pick(SYLLABLES))).join(" ");
	}
	head(seed: number): void {
		this.out.push(`# Song ${seed}`);
		if (this.parts) this.out.push("part: Vox = Voice, instrument: voice", "part: Gtr = Guitar");
		const tempo = this.chance(0.5) ? `, tempo: ${this.int(60, 180)}` : "";
		this.out.push(
			`key: ${this.pick(["C", "G", "Am", "D dorian"])}, time: ${this.pick(METERS)}${tempo}`,
		);
		if (this.chance(0.2)) this.out.push("", this.long(this.pick(TEXTS)));
	}
	/** Text and a change before a line, now and then. */
	before(): void {
		if (this.chance(0.12)) this.out.push(this.long(this.pick(TEXTS)));
		if (this.chance(0.1)) this.out.push(this.pick(CHANGES).replace("3/4", this.pick(METERS)));
	}
	/** One bar line (each part's, when there are parts) and its stacked verses. */
	line(open: string, close: string, verses: number): void {
		this.before();
		const cells = Array.from({ length: this.int(1, 5) }, (_, i) => this.cell(i === 0));
		const tail = this.chance(0.06) ? ` x${this.int(2, 3)}` : this.chance(0.04) ? " x ..." : "";
		this.out.push(`${this.parts ? "Vox " : ""}${open} ${cells.join(" | ")} ${close}${tail}`);
		if (this.parts) {
			const gtr = cells.map((c) => (c === "..." ? c : this.pick(CHORDS)));
			this.out.push(`Gtr ${open} ${gtr.join(" | ")} ${close}${tail}`);
		}
		const bars = cells.filter((c) => c !== "...").length;
		for (let v = 1; v <= verses; v++) {
			const label = verses > 1 ? `lyrics ${v}` : "lyrics";
			this.out.push(`${label}: | ${Array.from({ length: bars }, () => this.sung()).join(" | ")} |`);
		}
	}
	/** A section of its own, its lines in a repeat now and then, its heading again after it now and then. */
	section(): void {
		const name = this.long(this.pick(NAMES));
		this.written.push(name);
		this.out.push(`## ${name}`);
		const verses = this.chance(0.3) ? 0 : this.chance(0.5) ? 1 : this.int(2, 4);
		const repeat = this.chance(0.3);
		const lines = this.int(1, 3);
		for (let l = 0; l < lines; l++)
			this.line(repeat && l === 0 ? "|:" : "|", repeat && l === lines - 1 ? ":|" : "|", verses);
		if (this.chance(0.25)) this.out.push(`## ${name}`);
	}
	/** A replay: a heading again, perhaps run on, perhaps with text under it. */
	replay(): void {
		this.out.push(`## ${this.pick(this.written)}${this.chance(0.1) ? " ->" : ""}`);
		if (this.chance(0.2)) this.out.push(this.long(this.pick(TEXTS)));
	}
}

export function seededChart(seed: number): string {
	const g = new Seeded(seed);
	g.head(seed);
	for (let s = g.int(1, 5); s > 0; s--) {
		g.out.push("");
		if (g.written.length && g.chance(0.3)) g.replay();
		else g.section();
	}
	return `${g.out.join("\n")}\n`;
}
