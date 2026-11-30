/**
 * Equivalence with Stem Shovel's rule: `keyFromChords` against the golden
 * `scripts/key-equivalence.ts` wrote from the app's own `keyFromChords`
 * (stem-shovel, the commit the golden records). The keys and their starts
 * must match exactly, a key by pitch class and mode (the app names one from
 * a table, barmark with the fewest accidentals), and so must the margin.
 * stem-bench's Study 53 measured that rule; this is what lets its numbers
 * stand for the package.
 */
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { noteSemitone } from "../../src/chords/intervals.js";
import { keyFromChords, keyFromText } from "../../src/index.js";
import { inputOf, KEY_CASES } from "./key-cases.js";

type Golden = {
	app: { commit: string };
	cases: { name: string; app: { keys: { start: number; value: string }[]; margin: number } }[];
};
const golden = JSON.parse(
	readFileSync(new URL("../fixtures/key-equivalence.json", import.meta.url), "utf8"),
) as Golden;

test("the golden holds every case, in order", () => {
	expect(golden.app.commit).toMatch(/^[0-9a-f]{40}$/);
	expect(golden.cases.map((c) => c.name)).toEqual(KEY_CASES.map((c) => c.name));
});

test("the cases are worth the name: no key, one key, several, ties and clear reads", () => {
	const reads = golden.cases.map((c) => c.app);
	expect(reads.filter((r) => r.keys.length === 0).length).toBeGreaterThanOrEqual(3);
	expect(reads.filter((r) => r.keys.length > 1).length).toBeGreaterThanOrEqual(20);
	expect(reads.filter((r) => r.keys.length > 0 && r.margin === 0).length).toBeGreaterThanOrEqual(3);
	expect(reads.filter((r) => r.margin >= 0.1).length).toBeGreaterThanOrEqual(40);
});

test.each(KEY_CASES.map((c, i) => [c.name, c, golden.cases[i]] as const))(
	"%s reads as the app reads it",
	(_name, c, expected) => {
		const { spans, options } = inputOf(c);
		const read = keyFromChords(spans, options);
		const theirs = (expected?.app.keys ?? []).map((k) => {
			const key = keyFromText(k.value);
			return key ? `${k.start} ${noteSemitone(key.tonic)} ${key.mode}` : `not a key: ${k.value}`;
		});
		expect(read.keys.map((k) => `${k.start} ${noteSemitone(k.key.tonic)} ${k.key.mode}`)).toEqual(
			theirs,
		);
		expect(read.margin).toBe(expected?.app.margin ?? -1);
	},
);
