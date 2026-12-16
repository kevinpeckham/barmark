/**
 * Whether a tutti bar's parts play it apart is decided by comparing their
 * slots, and the parser gives a bar played again the same slots each time.
 * Comparing them by `JSON.stringify` on every play made a chart of parts
 * whose long bar is played many times cost slots × plays: 1,500 slots
 * played 3,333 times took 5 to 10 seconds. Counted here in the characters
 * `JSON.stringify` writes during the layout. No public entry takes a parse,
 * so the slots' own reads are not counted through a `Proxy`.
 */
import { expect, test } from "bun:test";
import { layoutChart } from "../src/index.js";

/** The characters `JSON.stringify` writes while `text` is laid out. */
function written(text: string): number {
	const { stringify } = JSON;
	let chars = 0;
	JSON.stringify = ((...args: Parameters<typeof stringify>) => {
		const out = stringify(...args);
		chars += out?.length ?? 0;
		return out;
	}) as typeof stringify;
	try {
		layoutChart(text);
	} finally {
		JSON.stringify = stringify;
	}
	return chars;
}

const PARTS = "part: Gtr = Guitar\npart: Pno = Piano\n";

test("each part's own long bar played many times is not read to compare it", () => {
	const chart = (plays: number) =>
		`${PARTS}Gtr |: ${"C ".repeat(200)}:| x${plays}\nPno.RH |: ${"{C4} ".repeat(200)}:| x${plays}\nPno.LH |: ${"{C3} ".repeat(200)}:| x${plays}\n`;
	expect(written(chart(100))).toBe(0);
});

test("a tutti % copies the same slots into each part's array: settled without any text", () => {
	const chart = (parts: number, systems: number) =>
		Array.from({ length: parts }, (_, k) => `part: P${k} = Inst ${k}\n`).join("") +
		`| ${"D ".repeat(100)}| % |\n`.repeat(systems);
	expect(written(chart(2, 1))).toBe(0);
	expect(written(chart(40, 20))).toBe(0);
});

test("a tutti bar the parts play apart, played many times, is read once, not once a play", () => {
	const chart = (plays: number) =>
		`${PARTS}Gtr | ${"D ".repeat(100)}|\nPno | ${"Em ".repeat(100)}|\n|: % | / C :| x${plays}\n`;
	const once = written(chart(50));
	expect(once).toBeGreaterThan(0);
	expect(written(chart(100))).toBe(once);
});

test("a tutti bar every part plays alike, played many times, is read once, not once a play", () => {
	const chart = (plays: number) =>
		`${PARTS}Gtr | ${"D ".repeat(100)}|\nPno | ${"D ".repeat(100)}|\n|: % :| x${plays}\n`;
	const once = written(chart(50));
	expect(once).toBeGreaterThan(0);
	expect(written(chart(100))).toBe(once);
});
