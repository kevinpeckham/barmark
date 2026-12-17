/**
 * `too-long` comes first (design §10): the cell count is reckoned from the
 * bar seconds alone and checked before the chart is rendered or the step
 * table allocated, so a long song refuses at once.
 */
import { afterAll, describe, expect, spyOn, test } from "bun:test";
import { type ChartParse, parseChart } from "barmark";
import { alignChart } from "../src/align/align.js";
import * as barsModule from "../src/align/bars.js";
import { chartPadBars, type PadBar, slotsPlayed } from "../src/align/bars.js";
import { alignPath } from "../src/align/path.js";
import * as render from "../src/align/render.js";
import { chromaFrameCount } from "../src/features/chroma.js";
import { resolveOptions } from "../src/options.js";
import { featuresOf } from "./helpers/features.js";

// A spy on the module's namespace, not `mock.module`, which leaks to every
// later test file in the run: it calls through to the real render, counts
// the calls, and is restored when this file is done.
const realRender = render.renderChartPads;
const renders = spyOn(render, "renderChartPads");
afterAll(() => renders.mockRestore());
/** No calls counted and no forbidden render left queued: each test starts from the real render. */
const fresh = () => renders.mockReset().mockImplementation(realRender);
/** Where a render would be the bug: the next call throws instead of rendering hours of audio. */
const forbidRender = () =>
	renders.mockImplementationOnce(() => {
		throw new Error("rendered a chart that cannot fit");
	});

/** `bars` bars in 4/4 at `tempo` (120 unless given: two seconds a bar). */
function chartOf(bars: number, tempo = 120): PadBar[] {
	const lines = [`time: 4/4, tempo: ${tempo}`];
	for (let b = 0; b < bars; b += 4) lines.push("| C | G | Am | F |");
	const r = chartPadBars(parseChart(lines.join("\n")), undefined);
	if (!r.ok) throw new Error(`refused: ${r.reason}`);
	return r.bars;
}

/** The settings with `options` over the defaults. */
function settingsOf(options: object) {
	const r = resolveOptions(options, "listen");
	if (!r.ok) throw new Error("bad options");
	return r.value.settings;
}

describe("too-long, before any render", () => {
	test("a 20-minute chart against a 20-minute recording refuses in under 50 ms, never rendering", () => {
		const bars = chartOf(600);
		const features = featuresOf({ duration: 20 * 60 });
		const settings = settingsOf({});
		fresh();
		const start = Bun.nanoseconds();
		const r = alignPath(bars, features, settings);
		const ms = (Bun.nanoseconds() - start) / 1e6;
		expect(r.ok).toBe(false);
		if (r.ok) return;
		expect(r.refusals.map((x) => x.reason)).toEqual(["too-long"]);
		const detail = r.refusals[0]?.detail ?? {};
		expect(detail.cells).toBeGreaterThan(150_000_000);
		expect(detail.limit).toBe(150_000_000);
		// The step table's cells, (n + 1)(m + 1): what dtwTable allocates.
		expect(detail.cells).toBe(
			((detail.chartFrames as number) + 1) * ((detail.recordingFrames as number) + 1),
		);
		expect(detail.recordingFrames).toBe(features.frames);
		expect(ms).toBeLessThan(50);
		expect(renders).toHaveBeenCalledTimes(0);
	});

	test("DTW_MAX_CELLS: 1,000 refuses a 10 s case at once", () => {
		const bars = chartOf(4); // 8 s
		const features = featuresOf({ duration: 10 });
		fresh();
		const r = alignPath(bars, features, settingsOf({ DTW_MAX_CELLS: 1_000 }));
		expect(r.ok).toBe(false);
		if (!r.ok) {
			expect(r.refusals.map((x) => x.reason)).toEqual(["too-long"]);
			expect(r.refusals[0]?.detail?.limit).toBe(1_000);
		}
		expect(renders).toHaveBeenCalledTimes(0);
	});

	test("the cells counted are the step table's, (n + 1)(m + 1), not n × m", () => {
		const bars = chartOf(4); // 8 s
		const features = featuresOf({ duration: 10 });
		const n = chromaFrameCount(8 * 22050, 22050);
		const m = features.frames;
		fresh();
		const r = alignPath(bars, features, settingsOf({ DTW_MAX_CELLS: n * m }));
		expect(r.ok).toBe(false);
		if (!r.ok) expect(r.refusals[0]?.detail?.cells).toBe((n + 1) * (m + 1));
		expect(renders).toHaveBeenCalledTimes(0);
	});

	test("a 10,000-bar chart at 20 against a one-second recording refuses in under 50 ms, never rendering", () => {
		// 12 s a bar: 33 hours of chart, about 1.3 M chroma frames against 9, under the cell limit.
		const bars = chartOf(10_000, 20);
		const features = featuresOf({ duration: 1 });
		fresh();
		forbidRender();
		const start = Bun.nanoseconds();
		const r = alignPath(bars, features, settingsOf({}));
		const ms = (Bun.nanoseconds() - start) / 1e6;
		expect(r.ok).toBe(false);
		if (!r.ok) {
			expect(r.refusals.map((x) => x.reason)).toEqual(["chart-too-long"]);
			expect(r.refusals[0]?.detail).toEqual({ chartSeconds: 120_000, recordingSeconds: 1 });
		}
		expect(ms).toBeLessThan(50);
		expect(renders).toHaveBeenCalledTimes(0);
	});

	test("the spy sees the render when the case fits", () => {
		fresh();
		alignPath(chartOf(4), featuresOf({ duration: 10 }), settingsOf({}));
		expect(renders).toHaveBeenCalledTimes(1);
	});
});

describe("alignChart refuses from the bar seconds, before any pad is built", () => {
	// A spy on the namespace, as for the render: alignChart's pads come from chartPadBars.
	const realPads = barsModule.chartPadBars;
	const pads = spyOn(barsModule, "chartPadBars");
	afterAll(() => pads.mockRestore());
	const freshPads = () => pads.mockReset().mockImplementation(realPads);

	/** One bar of `slots` chords, played `times` times, at 120 (two seconds a bar). */
	const dense = (slots: number, times: number) =>
		`time: 4/4, tempo: 120\n## A x${times}\n|${" C".repeat(slots)} |\n`;

	test("one bar of 200 chords played 5,000 times against 10 s: chart-too-long, no pads", () => {
		freshPads();
		const r = alignChart({ chart: dense(200, 5_000), features: featuresOf({ duration: 10 }) });
		expect(r.ok).toBe(false);
		if (r.ok) return;
		expect(r.refusals).toEqual([
			{
				reason: "chart-too-long",
				message:
					"The chart runs more than twice as long as the recording (10000.0 s against 10.0 s); check its tempo.",
				detail: { chartSeconds: 10_000, recordingSeconds: 10 },
			},
		]);
		expect(r.alignment).toBeNull();
		expect(pads).toHaveBeenCalledTimes(0);
	});

	test("too-long too is refused before any pad", () => {
		freshPads();
		const r = alignChart(
			{ chart: dense(200, 8), features: featuresOf({ duration: 10 }) },
			{ DTW_MAX_CELLS: 1_000 },
		);
		expect(r.ok ? [] : r.refusals.map((x) => x.reason)).toEqual(["too-long"]);
		expect(pads).toHaveBeenCalledTimes(0);
	});

	test("no-tempo still comes before chart-too-long", () => {
		freshPads();
		const chart = `| C | G |\ntempo: 100\n## A x5000\n| C C C C |\n`;
		const r = alignChart({ chart, features: featuresOf({ duration: 10 }) });
		expect(r.ok ? [] : r.refusals).toMatchObject([{ reason: "no-tempo", detail: { bar: 1 } }]);
	});

	test("more than 100,000 slots played: chart-too-dense, no pads", () => {
		// 10 bars of 10,001 slots: 20 s against a 10.3 s recording, so no seconds check refuses it.
		freshPads();
		const r = alignChart({ chart: dense(10_001, 10), features: featuresOf({ duration: 10.3 }) });
		expect(r.ok ? [] : r.refusals).toEqual([
			{
				reason: "chart-too-dense",
				message:
					"The chart plays 100010 slots, over the limit of 100000; the alignment renders each one.",
				detail: { slots: 100_010, limit: 100_000 },
			},
		]);
		expect(r.ok ? null : r.alignment).toBeNull();
		expect(pads).toHaveBeenCalledTimes(0);
	});

	test("exactly 100,000 slots played is aligned, every all-hold bar counted as one", () => {
		freshPads();
		const chart = `time: 4/4, tempo: 120\n## A x10\n|${" C".repeat(10_000)} |\n`;
		const r = alignChart({ chart, features: featuresOf({ duration: 10.3 }) });
		expect(r.ok ? [] : r.refusals.map((x) => x.reason)).not.toContain("chart-too-dense");
		expect(pads).toHaveBeenCalledTimes(1);
		const held = `time: 4/4, tempo: 120\n## A x2\n|${" C".repeat(49_999)} |\n| / |\n`;
		freshPads();
		const h = alignChart({ chart: held, features: featuresOf({ duration: 10.3 }) });
		expect(h.ok ? [] : h.refusals.map((x) => x.reason)).not.toContain("chart-too-dense");
		expect(pads).toHaveBeenCalledTimes(1);
	});

	test("a bar of nothing but holds counts the one pad it builds, however many slots it has", () => {
		// The review's case: one chord, then 8 bars of 12,500 holds: 9 pads, 100,001 slots.
		freshPads();
		const chart = `time: 4/4, tempo: 120\n| C |\n## A x8\n|${" /".repeat(12_500)} |\n`;
		const r = alignChart({ chart, features: featuresOf({ duration: 10.3 }) });
		expect(r.ok ? [] : r.refusals.map((x) => x.reason)).not.toContain("chart-too-dense");
		expect(pads).toHaveBeenCalledTimes(1);
	});

	test("the slots counted: a bar of holds, or of no slots, its one pad; any other bar its slots", () => {
		const parse = parseChart("time: 4/4, tempo: 120\n| C G / / | / / | C |\n");
		expect(slotsPlayed(parse)).toBe(4 + 1 + 1);
		// No chart the parser reads plays a bar of no slots (a part's tacet bar has none); its pad is one.
		const [first] = parse.bars;
		const empty = { ...parse, bars: [...parse.bars, { ...first, slots: [] }] } as ChartParse;
		expect(chartPadBars(empty, undefined)).toMatchObject({ ok: true });
		const built = chartPadBars(empty, undefined);
		expect(built.ok && built.bars.map((b) => b.pads.length)).toEqual([4, 1, 1, 1]);
		expect(slotsPlayed(empty)).toBe(7);
	});

	test("MAX_CHART_SLOTS raised: the chart refused at the default is not refused as too dense", () => {
		freshPads();
		const chart = dense(10_001, 10);
		const r = alignChart(
			{ chart, features: featuresOf({ duration: 10.3 }) },
			{ MAX_CHART_SLOTS: 200_000 },
		);
		expect(r.ok ? [] : r.refusals.map((x) => x.reason)).not.toContain("chart-too-dense");
		expect(pads).toHaveBeenCalledTimes(1);
	});

	test("MAX_CHART_SLOTS: 5 refuses a chart of 8 slots, the limit in the message and detail", () => {
		freshPads();
		const r = alignChart(
			{ chart: dense(4, 2), features: featuresOf({ duration: 10 }) },
			{ MAX_CHART_SLOTS: 5 },
		);
		expect(r.ok ? [] : r.refusals).toEqual([
			{
				reason: "chart-too-dense",
				message: "The chart plays 8 slots, over the limit of 5; the alignment renders each one.",
				detail: { slots: 8, limit: 5 },
			},
		]);
		expect(pads).toHaveBeenCalledTimes(0);
	});

	test("a chart that fits builds its pads", () => {
		freshPads();
		alignChart({ chart: dense(4, 4), features: featuresOf({ duration: 10 }) });
		expect(pads).toHaveBeenCalledTimes(1);
	});
});
