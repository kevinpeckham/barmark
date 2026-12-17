import { beforeAll, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
	DIAGRAM_CHOICES,
	DIAGRAMS_ASIDE,
	DIAGRAMS_LARGE,
	diagramLook,
} from "../src/lib/diagrams.ts";
import { build, out } from "./built.ts";

describe("the guitar diagrams' choice", () => {
	test("is Off, Regular or Large, in that order", () => {
		expect(DIAGRAM_CHOICES.map((c) => [c.id, c.label])).toEqual([
			["off", "Off"],
			["regular", "Regular"],
			["large", "Large"],
		]);
	});

	test("Off draws no diagrams, Regular draws them, Large draws them with the large marker", () => {
		expect(diagramLook("off")).toEqual({ diagrams: false, large: false });
		expect(diagramLook("regular")).toEqual({ diagrams: true, large: false });
		expect(diagramLook("large")).toEqual({ diagrams: true, large: true });
	});

	test("Large is one and a half times the size", () => {
		expect(DIAGRAMS_LARGE).toBe(1.5);
	});

	test("set aside, it says why, and how to use it again", () => {
		expect(DIAGRAMS_ASIDE).toBe("Guitar diagrams are the grid's: switch to Grid to use them");
	});
});

describe("the site's CSS", () => {
	beforeAll(() => build(), 120_000);
	test("a large chart's strip is sized by the renderer's part, for either element", () => {
		const dir = join(out, "_app/immutable/assets");
		const css = readdirSync(dir)
			.filter((f) => f.endsWith(".css"))
			.map((f) => readFileSync(join(dir, f), "utf8"))
			.join("\n");
		const rules = [...css.matchAll(/([^{}]*::part\(diagrams\)[^{}]*)\{([^}]*)\}/g)].map((m) => [
			m[1]?.trim(),
			m[2]?.trim(),
		]);
		expect(rules).toEqual([
			[
				".barmark-diagrams-large :is(barmark-chart,barmark-score)::part(diagrams)",
				"font-size:1.5em",
			],
		]);
	});
});
