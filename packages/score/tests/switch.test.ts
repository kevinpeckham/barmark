import { expect, test } from "bun:test";
import { PALETTES } from "../../render/src/styles.js";
import { SWITCH_PALETTES, switchStyles } from "../src/switch.js";

test("the switch's colours are render's palettes", () => {
	for (const theme of ["light", "dark"] as const)
		expect(SWITCH_PALETTES[theme]).toEqual({
			ink: PALETTES[theme].ink,
			rule: PALETTES[theme].rule,
		});
});

test('switch="off" hides the switch with one rule in the stylesheet', () => {
	expect(switchStyles).toContain(':host([switch="off"]) .bms-switch{display:none}');
});

test("in print the switch is not drawn and takes no room: the last rule, so it wins", () => {
	const rule = "@media print{.bms-switch{display:none}}";
	expect(switchStyles.endsWith(rule)).toBe(true);
	expect(switchStyles.split(rule)).toHaveLength(2);
});
