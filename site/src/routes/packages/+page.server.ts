import { installedVersion } from "#lib/server/packages.js";
import { PACKAGES } from "#lib/start.js";
import type { PageServerLoad } from "./$types";

/** The version of each package the site installs, read at build. */
export const load: PageServerLoad = () => ({
	versions: Object.fromEntries(PACKAGES.map((p) => [p.slug, installedVersion(p.name)])),
});
