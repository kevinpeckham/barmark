/** The /packages section: each package's install line and links, built on PACKAGES. */
import {
	INSTALL_CLI,
	INSTALL_ENGRAVER,
	INSTALL_FRETBOARD,
	INSTALL_LISTEN,
	INSTALL_LYRICSHEET,
	INSTALL_MIDI,
	INSTALL_MUSICXML,
	INSTALL_PARSER,
	INSTALL_RENDER,
	INSTALL_SCORE,
	INSTALL_SYNC,
	PACKAGE_GROUPS,
	PACKAGES,
} from "../start.js";
import { REPO, releaseTag } from "./readme.js";

export type Package = (typeof PACKAGES)[number];

/** Each package's install command, by slug: Get Started's own lines. */
export const INSTALL: Record<string, string> = {
	barmark: INSTALL_PARSER,
	render: INSTALL_RENDER,
	score: INSTALL_SCORE,
	engraver: INSTALL_ENGRAVER,
	musicxml: INSTALL_MUSICXML,
	midi: INSTALL_MIDI,
	cli: INSTALL_CLI,
	sync: INSTALL_SYNC,
	listen: INSTALL_LISTEN,
	fretboard: INSTALL_FRETBOARD,
	lyricsheet: INSTALL_LYRICSHEET,
};

/** The groups /packages shows, in order, each with its packages in PACKAGES' order. */
export const GROUPED = PACKAGE_GROUPS.map((group) => ({
	...group,
	packages: PACKAGES.filter((p) => p.group === group.id),
}));

export const packageBySlug = (slug: string) => PACKAGES.find((p) => p.slug === slug);

/** A package page's links: npm, the source and changelog at the release installed, its step. */
export function packageLinks(pkg: Package, version: string) {
	const tag = releaseTag({ dir: pkg.dir, version });
	return {
		npm: `https://www.npmjs.com/package/${pkg.name}`,
		source: `${REPO}/tree/${tag}/packages/${pkg.dir}`,
		changelog: `${REPO}/blob/${tag}/packages/${pkg.dir}/CHANGELOG.md`,
		step: `/get-started${pkg.step}`,
	};
}
