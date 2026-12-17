/**
 * The guitar chord diagrams a chart draws, as the home page and Try It offer
 * them: off, on (the renderer's own size), or large. A viewing choice: off on
 * the prerendered page, and not kept in the link (a browser may restore a checked
 * radio on reload or Back, as it does View and Chord spelling).
 */
export const DIAGRAM_CHOICES = [
	{ id: "off", label: "Off", title: "No guitar diagrams" },
	{ id: "regular", label: "On", title: "Guitar diagrams at their usual size" },
	{ id: "large", label: "Large", title: "Guitar diagrams half as large again" },
] as const;

export type DiagramChoice = (typeof DIAGRAM_CHOICES)[number]["id"];

/**
 * How much larger Large draws the strip: the renderer sizes everything in it
 * in em, so `::part(diagrams)` at this many em scales the whole strip
 * (uno.config.ts, `barmark-diagrams-large`).
 */
export const DIAGRAMS_LARGE = 1.5;

/** Why the choice is set aside in a score's Score view. */
export const DIAGRAMS_ASIDE = "Guitar diagrams are the grid's: switch to Grid to use them";

/** What the chart is asked for: whether it draws the strip, and whether the strip is large. */
export const diagramLook = (choice: DiagramChoice): { diagrams: boolean; large: boolean } => ({
	diagrams: choice !== "off",
	large: choice === "large",
});
