import { error } from "@sveltejs/kit";
import { packageBySlug } from "#lib/packages/index.js";
import { renderReadme } from "#lib/packages/readme.js";
import {
	exampleFor,
	installedLicense,
	installedReadme,
	installedVersion,
} from "#lib/server/packages.js";
import { PACKAGES } from "#lib/start.js";
import type { EntryGenerator, PageServerLoad } from "./$types";

/** One page per package, each prerendered. */
export const entries: EntryGenerator = () => PACKAGES.map((p) => ({ slug: p.slug }));

/** The installed package's version, licence and README, and its example, all read at build. */
export const load: PageServerLoad = ({ params }) => {
	const pkg = packageBySlug(params.slug);
	if (!pkg) error(404, "No such package");
	const version = installedVersion(pkg.name);
	return {
		pkg,
		version,
		license: installedLicense(pkg.name),
		readme: renderReadme(installedReadme(pkg.name), { name: pkg.name, dir: pkg.dir, version }),
		example: exampleFor(pkg.slug),
	};
};
