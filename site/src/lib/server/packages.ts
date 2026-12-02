/**
 * What a package page reads at build: the installed package's version and README, and its
 * example's output, computed from the installed package. Server only: it reads node_modules.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { exportMidi } from "@barmark/midi";
import { exportMusicXml } from "@barmark/musicxml";
import { chartFromDetections } from "@barmark/sync";
import { transposeChart } from "barmark";
import { SAMPLE_CHART, SYNC_DETECTIONS } from "../start.js";

/** Lines of the MusicXML export the musicxml page shows before its ellipsis. */
export const MUSICXML_LINES = 25;

/** The folder npm installed a package into: the site's own node_modules. */
const installed = (name: string) => join(process.cwd(), "node_modules", name);

/** The installed package's package.json. */
const manifest = (name: string): { version: string; license: string } =>
	JSON.parse(readFileSync(join(installed(name), "package.json"), "utf8"));

/** The version of a package the site installs, from its package.json. */
export const installedVersion = (name: string): string => manifest(name).version;

/** The installed package's licence, its SPDX identifier as its package.json gives it. */
export const installedLicense = (name: string): string => manifest(name).license;

/** The README the installed package carries. */
export const installedReadme = (name: string): string =>
	readFileSync(join(installed(name), "README.md"), "utf8");

/** Each example's output, by package slug; a package with nothing computed is absent. */
export type Example =
	| { kind: "transpose"; transposed: string }
	| { kind: "musicxml"; excerpt: string }
	| { kind: "midi"; href: string; bytes: number }
	| { kind: "sync"; chart: string };

export function exampleFor(slug: string): Example | null {
	switch (slug) {
		case "barmark":
			return { kind: "transpose", transposed: transposeChart(SAMPLE_CHART, { to: "E" }).text };
		case "musicxml": {
			const result = exportMusicXml(SAMPLE_CHART);
			if (!result.ok) throw new Error("the sample chart does not export to MusicXML");
			// The export holds the score on one line: break between elements, for reading only.
			const lines = result.xml.replace(/>\s*</g, ">\n<").split("\n");
			return { kind: "musicxml", excerpt: `${lines.slice(0, MUSICXML_LINES).join("\n")}\n…` };
		}
		case "midi": {
			const result = exportMidi(SAMPLE_CHART);
			if (!result.ok) throw new Error("the sample chart does not export to MIDI");
			const base64 = Buffer.from(result.bytes).toString("base64");
			return { kind: "midi", href: `data:audio/midi;base64,${base64}`, bytes: result.bytes.length };
		}
		case "sync":
			return { kind: "sync", chart: chartFromDetections(SYNC_DETECTIONS).chart };
		default:
			return null;
	}
}
