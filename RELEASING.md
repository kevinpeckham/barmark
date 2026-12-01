# Releasing

This repository publishes eleven npm packages from one Bun workspace, each
versioned and released on its own:

| Package | Directory | Release tag |
|---|---|---|
| `barmark` | `packages/barmark` | `barmark-vX.Y.Z` |
| `@barmark/render` | `packages/render` | `render-vX.Y.Z` |
| `@barmark/musicxml` | `packages/musicxml` | `musicxml-vX.Y.Z` |
| `@barmark/score` | `packages/score` | `score-vX.Y.Z` |
| `@barmark/sync` | `packages/sync` | `sync-vX.Y.Z` |
| `@barmark/midi` | `packages/midi` | `midi-vX.Y.Z` |
| `@barmark/listen` | `packages/listen` | `listen-vX.Y.Z` |
| `@barmark/fretboard` | `packages/fretboard` | `fretboard-vX.Y.Z` |
| `@barmark/lyricsheet` | `packages/lyricsheet` | `lyricsheet-vX.Y.Z` |
| `@barmark/cli` | `packages/cli` | `cli-vX.Y.Z` |
| `@barmark/engraver` | `packages/engraver` | `engraver-vX.Y.Z` |

(`barmark` 0.0.x and 0.1.0 were tagged `vX.Y.Z`, before the workspace.)

A release is a version bump, a CHANGELOG section, a tag and a GitHub
release. The GitHub release triggers `.github/workflows/release.yml`,
which requires that CI passed on the tagged commit, reads the package
from the tag, checks and packs that
package, waits for Kevin to approve the publish (the `npm` environment),
publishes it through npm trusted publishing with provenance, then installs
it back from npm and reads a real chart with it. For `@barmark/cli` it
then compiles the standalone binaries in a read-only job, runs the
Linux one, and a separate job with no checkout or install attaches all
five to the GitHub release with Edwin's licence. For `@barmark/engraver`
its `build-engraver` job compiles Verovio from clean and bundles the
Corresponding Source, which the release then carries. No npm token exists
anywhere.

## Repository rules

- **`main`** (ruleset "main"): changes arrive by pull request, CI's
  `check`, `browser`, `site`, `engraver` and `package (<node>, <package>)`
  jobs (Node 20, 22 and 24 for each package, `package (N, engraver)`
  included) must pass, and force-pushes and deletion
  are blocked. `site-versions` is deliberately not required (step 12), and
  `workflow-lint` (zizmor and actionlint) is not required yet. Renaming a CI job or changing a matrix means updating the
  ruleset's required checks. `check` is a gate: it passes when `lint`
  (Biome, tsc, Fallow) and the four `test (N)` shards of `bun test` did,
  and those five are not required by name, so the shards can be
  rebalanced or renumbered (`scripts/test-shard.ts`) without touching the
  ruleset.
- **Release tags** (ruleset "release tags": `v*`, `barmark-v*`,
  `render-v*`, `musicxml-v*`, `score-v*`, `sync-v*`, `midi-v*`, `listen-v*`,
  `fretboard-v*`, `lyricsheet-v*`, `cli-v*` and `engraver-v*`): a tag can be created but never moved or deleted, so a
  version always names the code that was released.
- **The `npm` environment** holds the publish job: it needs Kevin's
  approval and runs only for release tags. Each package's npm trusted
  publisher names this environment, so no other job can publish.
- **Dependabot** (`.github/dependabot.yml`) proposes monthly, grouped
  updates to the pinned actions and dev dependencies, two weeks after a
  release at the earliest, and security updates as they come.

## Versions

Semantic versioning. While a package is 0.x:

- **minor** (0.1.0 → 0.2.0): a grammar change, a new feature, or any
  change to the exported API (for `@barmark/render` that includes its
  CSS custom properties, `::part()` names and element attributes)
- **patch** (0.1.0 → 0.1.1): fixes that change no documented behavior

The grammar draft's version (`docs/grammar-v0.1-draft.md`) is separate
from the package versions. `barmark` says which grammar it implements in
its CHANGELOG.

**A minor release of `barmark` or of a library needs no release of the
libraries that depend on it.** Each library depends on our other
packages as `workspace:>=0.N.0 <1.0.0`, any 0.x from a floor (Kevin,
2026-11-30; before, a caret, which in 0.x stops at the next minor, so
each `barmark` minor meant eight patches and each `sync` or `fretboard`
minor two). A page or the CLI that installs the new version beside them
gets one copy. The dependencies are:

| Library | Depends on |
|---|---|
| every library except `@barmark/engraver` | `barmark` |
| `@barmark/midi`, `@barmark/listen` | `@barmark/sync` |
| `@barmark/render`, `@barmark/lyricsheet` | `@barmark/fretboard` |
| `@barmark/score` | `@barmark/render`, `@barmark/musicxml` (and, pinned exactly, `@barmark/engraver` and `verovio`) |

Four things follow:

- **Raise a dependant's floor when it starts to use something newer**: a
  change that reads a field or calls a function added in `barmark` 0.N
  (or `@barmark/sync` 0.N, and so on) sets that package's range to
  `>=0.N.0 <1.0.0` in the same pull request, with a CHANGELOG line
  "Requires `barmark` 0.N.0". Nothing checks this but the dependant's own
  tests, which run against the repository's copy.
- **Release the dependency first**: `verify:release` fails while the
  version of a dependency in the repository is not on npm, because that
  is the version the dependant was tested with.
- **A minor that removes or changes something a dependant uses is a
  breaking release for it**: the dependants already on npm admit the new
  version and would break. Avoid it; when it cannot be avoided, release
  the fixed dependants with a raised floor in the same batch, and say so
  in the dependency's CHANGELOG.
- `verify:package` holds the form (`scripts/packed-range.ts`), and a test
  holds every library to it and to the table above
  (`packages/cli/tests/release-ranges.test.ts`).

What still follows a library release is the site (step 12) and the CLI
(step 13), whose binaries bundle the libraries: `barmark`,
`@barmark/render`, `@barmark/musicxml`, `@barmark/midi`,
`@barmark/lyricsheet` and `@barmark/score` directly, `@barmark/sync`
through `@barmark/midi`, and `@barmark/fretboard` through
`@barmark/render` and `@barmark/lyricsheet`. The CLI pins all eight
exactly, `@barmark/sync` and `@barmark/fretboard` included though it
imports neither: the libraries' ranges on them are open, so without the
CLI's own pin an npm install would take the newest 0.x of each while a
binary holds the one in the repository when it was built. `barmark
--version` names all eight, and a test holds the CLI to a pin of every
library it reaches through an open range
(`packages/cli/tests/release-ranges.test.ts`). `verify:release cli` checks that each bundled
library's dependency ranges, as packed at its tag, admit the versions
the binaries bundle beside it (a floor raised past one of them fails).
The CLI does not bundle `@barmark/listen`: a listen release needs no CLI
release.

**`@barmark/render`'s size test** (`packages/render/tests/size.test.ts`) holds the element to a gzipped size: a change that grows the element outside chord diagrams (the parser, the grid, a Bun upgrade) re-anchors the test's base in the same pull request (the comment above `BEFORE_DIAGRAMS` says how); growth in the diagrams themselves stays inside Kevin's budget or goes to him.

**`@barmark/score`** is followed by a CLI release (step 13): the CLI pins
`@barmark/score` exactly and its binaries bundle it, with Verovio, for
`render --score`. A Verovio upgrade is a `@barmark/score` release (its
range) followed by a CLI release that raises the CLI's exact `verovio`
pin to match, so the binaries and an npm install engrave with the same
Verovio (`verify:release cli` checks the pin is inside `@barmark/score`'s
range at its tag). `@barmark/score` pins Verovio exactly, so a Verovio bump of any
size, a patch included, is a `@barmark/score` release that also updates
`packages/score/src/verovio.ts` (the version, the module's bytes and its
sha384) and the digest in the score README; `tests/download.test.ts`
fails until all three match the installed file.

**`@barmark/engraver`** has its own 0.x line, with Verovio's version as
data (0.1.0 is Verovio 6.4.1). A Verovio upgrade, or a change to its
exports or build flags, is a **minor**; a build change that alters the
bytes but not the SVG (emsdk, flags that keep the output, `data/`) is a
**patch**. The glue's banner names the engraver release, so any version
bump changes the module's bytes: an engraver release pull request runs
`cd packages/engraver && bun run compile --update`, which rebuilds and
re-anchors `src/info.ts`, commits `info.ts`, and then passes the
equivalence gate (`bun scripts/engraver-equivalence.ts`, stock and the
build byte-identical). **A Verovio upgrade is one joint pull request:**
`packages/engraver/build/versions.env` and `info.ts`, score's exact
`verovio` pin, score's stock constants and its `ENGRAVER_*` literals, so
`main` never holds the two half-moved. Then release `@barmark/engraver`,
then `@barmark/score`, then the CLI, then the site. The build is
score's default Verovio, so stock never leads it: a score released with
the build behind would make every reader download the build, fail the
version check and then download stock. score's tests hold
`ENGRAVER_VEROVIO_VERSION` equal to `VEROVIO_VERSION`. **An engraver
patch** changes only digests. Its own pull request also updates score's
`ENGRAVER_CDN_URL` and `ENGRAVER_CDN_INTEGRITY` literals and the two
READMEs' snippets, under score's `[Unreleased]`: score's tests hold the
literals to the engraver's `info.ts`, so CI fails without them. Then a
`@barmark/score` release, since score pins the engraver exactly and a
reader gets the new build only through it; the CLI, as after any score
release; and the site, whose footer links name the engraver release the
site serves (`site/src/lib/site.ts`; a site test holds them to score's
dependency).

## Checks

The same scripts run in three places; `<pkg>` is `barmark`, `render`, `musicxml`, `score`, `sync`, `midi`, `listen`, `fretboard`, `lyricsheet`, `cli` or `engraver`:

| Check | Command | Local (Swamp) | CI (every push and PR) | Release workflow |
|---|---|---|---|---|
| CI passed on this exact commit | `bun scripts/ci-passed.ts` | ✓ (then lint and tests are not run again) | | ✓ (first, and required) |
| Lint and typecheck | `bun run check` | ✓ (unless CI passed on the commit) | ✓ | CI's result |
| Tests | `bun test` | ✓ (unless CI passed on the commit) | ✓ | CI's result; the compiled engraver's test runs here |
| Dead code, duplication, complexity | `bun run fallow` | ✓ | ✓ | CI's result |
| The renderer in Chromium | `bun run test:browser` | | ✓ (with score's loading tests in Firefox and WebKit too) | CI's result |
| Package contents, Node import | `bun run verify:package <pkg>` | ✓ | ✓ (Node 20, 22, 24) | ✓ (and CI's result) |
| Version, CHANGELOG, tag, dependencies on npm, clean `main`, CI passed on the commit | `bun run verify:release <pkg>` | ✓ | | ✓ (tag = version; CI passed) |
| Engraver build and equivalence | `cd packages/engraver && bun run compile`; `bun scripts/engraver-equivalence.ts` | ✓ (`pkg=engraver`) | ✓ (`engraver`; weekly clean rebuild, with `build/source.sh`: a red Monday `ci` run on main is drift in the engraver build: investigate before the next engraver release) | ✓ (`build-engraver`) |

**A release does not test the commit again** (Kevin, 2026-12-01). CI ran
the suite on the pull request and again on the merged commit; the release
run and the local check used to run it a third and a fourth time. Now
both ask `scripts/ci-passed.ts` whether CI passed on the exact commit:

- **Which run counts:** the `ci` run that the push of the commit to `main`
  started. Not a pull request's run, which tested the branch before the
  merge (the ruleset does not require a branch to be up to date), and not
  a scheduled or hand-started one.
- **What passing means:** every job of that run succeeded except
  `site-versions` and `workflow-lint`, the two `main`'s ruleset does not
  require either. The run's own conclusion is not used: `site-versions` is
  red on a release commit until the site is bumped (step 12). A job the
  script has not heard of counts, so a new CI job cannot fail unseen.
- **In the release run** it is `verify`'s first step, before anything is
  installed. It waits up to 15 minutes while the run is still going, and
  any other answer fails `verify`, so nothing is published. There is no
  fallback that runs the tests there. What the release still runs itself
  is what CI cannot: the tag's checks, `verify:package` and the pack of
  what will be published, and the engraver's own test on the compiled
  build (CI's test jobs have no compiled engraver).
- **Locally** the Swamp check's first step asks the same; when the answer
  is no (a release branch, uncommitted changes, a commit CI has not
  passed) it runs `bun run check` and `bun test` here, as before.
- **Before the tag exists,** `verify:release` asks too (without
  `--allow-dirty`), waiting for a run still going, and reports a commit
  CI has not passed. A tag can never be moved, so this is where a failed
  `browser`, `site` or `package` job, which nothing runs locally, must
  stop a release: after the tag, the version is spent.
- **The tag goes on the commit `main` was pushed to:** after a merge, the
  merge commit (`git switch main && git pull`, step 6), not the release
  commit inside it, which has no run of its own.
- **If `verify` says CI did not pass:** open the run it names. A run
  cancelled while it waited behind newer pushes, or one that failed on a
  flaky test, is run again with `gh run rerun <run>` (the same commit);
  then `gh run rerun <release run> --failed`. A real failure is fixed by
  a pull request and released as the next patch.
- **CI's jobs download Bun fresh** (`no-cache`), as the release's do, so
  the result a release takes was not produced by a binary restored from
  a cache. Its `lint` job runs Fallow with `--fail-on-issues` (without
  it the annotations format reports and exits 0), and its test jobs run
  under Node 22, as the release's did.
- **A pass does not expire:** a commit CI passed months ago is taken at
  its word. The package is still built, packed and put through
  `verify:package` on the day.

Locally, `bunx varlock run -- swamp workflow run release-check --input
pkg=<pkg>` runs these (never the browser tests) through the `barmark` Swamp
behavior, keeps each run's results as data, and fails on any problem
(`pkg` defaults to `barmark`). The scripts also run on their own; Swamp
adds the record and the single pass/fail. Varlock loads Swamp's
credential from barmark's 1Password environment; `.env.local`
(gitignored) holds `OP_ENV_ID` and `OP_TOKEN`.

`verify:package` packs with `bun pm pack` (as the release workflow does),
which turns `workspace:` ranges into versions, and fails if one is left.
The libraries pack `barmark` and each other as `>=0.N.0 <1.0.0`
(`@barmark/score` packs `@barmark/engraver` exactly); `@barmark/cli`
pins every library it runs exactly (`0.7.0`), so `barmark --version`
names what actually runs, and `verify:package` fails on anything else.

## Steps

`<pkg>` is the package's key (`barmark`, `render`, `musicxml`, `score`, `sync`, `midi`, `listen`, `fretboard`, `lyricsheet`, `cli` or `engraver`) and the tag is
`<pkg>-vX.Y.Z`.

1. **Start a release branch** from an up-to-date `main` with CI green:
   `git switch -c release/<pkg>-vX.Y.Z`.
2. **Bump the version** in `packages/<pkg>/package.json` **and** in that
   package's entry in `bun.lock` (`"packages/<pkg>": { ..., "version": ... }`).
   Bun does not update a workspace package's version in the lockfile, and
   `bun pm pack` reads it from there when it turns a `workspace:*` (the
   CLI's pins, score's on the engraver) into a version, and
   `verify:package` of the package that pins it fails if the two
   disagree. For
   `@barmark/musicxml`, `@barmark/midi` and `@barmark/lyricsheet`, also
   `packages/<pkg>/src/version.ts`: each exports it as `VERSION` (musicxml
   also names it in each file's `<encoding>`), and a test checks it
   against `package.json`. For `@barmark/cli`, also the `@barmark/cli@X.Y.Z`
   pins in its README's "In CI" example: a test holds them to the version
   (`packages/cli/tests/readme-pin.test.ts`). For `@barmark/engraver`, run `cd packages/engraver &&
   bun run compile --update` after the bump: the banner names the version,
   so this rebuilds and re-anchors `src/info.ts`, which the bump commits.
   Then run the equivalence gate (`bun run build && bun
   scripts/engraver-equivalence.ts`; the release-check workflow runs it for
   `pkg=engraver`).
3. **The package's CHANGELOG.md:** move the `[Unreleased]` entries into a
   new `## [x.y.z] - YYYY-MM-DD` section, leave `[Unreleased]` empty, and
   update the compare links at the bottom. Use `### Added`, `### Changed`,
   `### Fixed`, `### Removed` and `### Technical`, with the lead phrase of
   each entry in bold. Write them from
   `git log <previous tag>..HEAD --oneline -- packages/<pkg>`.
4. **README and docs:** update anything the release changes.
5. **Commit** the bump: `git commit -m "<pkg>-vX.Y.Z: <one-line summary>"`,
   then push the branch and open a pull request
   (`gh pr create -R kevinpeckham/barmark --fill`).
6. **Merge** once CI is green, then `git switch main && git pull &&
   bun install` (a checkout's packages fall behind when a workspace
   package is added; FINDINGS 2026-11-08).
7. **Gate:** `bunx varlock run -- swamp workflow run release-check --input
   pkg=<pkg>` on `main` (or the commands above). It waits for CI's run on
   the merged commit and takes its result for lint and the tests (see
   Checks). Fix anything it reports, through another pull request, before
   going on.
8. **Tag and push the tag:**
   ```
   git tag -a <pkg>-vX.Y.Z -m "<pkg>-vX.Y.Z"
   git push origin <pkg>-vX.Y.Z
   ```
9. **Release:** `gh release create <pkg>-vX.Y.Z --title "<npm name> X.Y.Z"
   --notes-file <notes>`, with the version's CHANGELOG section as the
   notes. This starts the release workflow. Releasing several packages,
   releases of packages that do not depend on each other can be created
   together: each tag's run has its own concurrency group (since
   2026-11-30; before, one group held every release and they ran one at
   a time). Order them by their dependencies only: start a package's
   release once every version it depends on is on npm (`fretboard`,
   `musicxml` and `sync` after `barmark`; then `render`, `lyricsheet`,
   `midi` and `listen`; then `score`; then the CLI). Every release run
   builds the engraver first (`build-engraver`): about 5 minutes on an
   `engraver-v*` tag or a dist-cache miss, which compile from clean;
   otherwise a cache restore and the gate. `verify` then requires that
   CI passed on the tagged commit, and waits for a run still going, so a
   release can be created as soon as the merge is on `main`.
   **An engraver release's notes begin with** "A modified build of
   Verovio X.Y.Z (LGPL-3.0-only), made by barmark, not by the Verovio
   project; Corresponding Source attached."
10. **Approve** the publish when GitHub asks (the run's "Review
    deployments" button, or `gh run view`), after the verify job passes.
11. **Confirm:** the workflow's `confirm` job installs the new version
    from npm and reads Peaceful Dreams with it; when it passes, check the
    package's provenance on npmjs.com. For `@barmark/engraver`, check the
    release page lists `verovio-X.Y.Z-source.tar.gz`,
    `engraver-build-X.Y.Z.tar.gz` and the five licence files (`COPYING`,
    `COPYING.LESSER`, `OFL.txt`, `NOTICE.md`, `THIRD-PARTY.md`). If
   `confirm` times out, `gh run rerun <id> --failed` reruns it and then
   `attach-source` (artifacts live 7 days).
12. **Bump barmark.dev:** on a new branch, `cd site && bun add --exact
    <npm name>@X.Y.Z`, run `bun run check && bun test`, and open a pull
    request `chore(site): use <npm name> X.Y.Z` (`site/package.json` and
    `site/bun.lock`). Until it merges, CI's `site-versions` check is red
    on purpose; it is not required, so other pull requests still merge.
    It checks every barmark package the site installs, dev dependencies
    too: a `@barmark/musicxml`, `sync`, `midi`, `listen`, `fretboard` or
    `lyricsheet` release needs `bun add --dev --exact`, since Get
    Started's snippets are tested against the installed version while the
    `npm install` it shows gets the latest.
    After a `barmark` bump, check `site/bun.lock` holds one barmark:
    `grep '/barmark": \["barmark@' site/bun.lock` prints nothing, or
    delete the nested entries it finds and `bun install` again (FINDINGS).
    The same after any other bump, for the package raised:
    `grep -E '"@barmark/[a-z]+/@barmark/' site/bun.lock` shows every
    package of ours nested under another. The only entries that belong
    there are under `@barmark/cli`, which pins its libraries exactly and
    so keeps its own copies until its next release; one under
    `@barmark/score` (its `@barmark/render`, say) is a stale copy the
    page would draw with: delete it and `bun install` again.
    `site/bunfig.toml` exempts our own packages from Bun's seven-day
    install cooldown, not their dependencies: if the release raised a
    third-party pin (Verovio, say) to a version under a week old,
    `bun add` refuses it until it is a week old (FINDINGS). The root
    waits the same seven days: a Verovio bump in `packages/score` or
    `packages/cli` (`bun add --exact verovio@X.Y.Z`) is refused until the
    new Verovio is a week old.
13. **Release the CLI** (after a `barmark`, `@barmark/render`,
    `@barmark/musicxml`, `@barmark/score`, `@barmark/sync`,
    `@barmark/midi`, `@barmark/fretboard` or `@barmark/lyricsheet`
    release; the CLI bundles `@barmark/sync` through `@barmark/midi`,
    `@barmark/fretboard` through `@barmark/render` and
    `@barmark/lyricsheet`, `@barmark/lyricsheet` itself, and Verovio through `@barmark/score`):
    `@barmark/cli` pins the libraries exactly, so a library release
    reaches CLI users only through a CLI release. On a new branch, bump
    `packages/cli` (a patch, unless the CLI itself changed) with a
    CHANGELOG line "Uses barmark A.B.C, @barmark/render D.E.F,
    @barmark/musicxml G.H.I, @barmark/score M.N.O, @barmark/midi J.K.L
    and @barmark/lyricsheet P.Q.R" (naming the ones that changed), and
    release it with steps 1–11 (`pkg=cli`). Release the libraries first:
    the CLI's binaries bundle the libraries' code from the repository, so
    `verify:release cli` (and the release workflow) fail if
    `packages/barmark/src`, `packages/render/src`, `packages/render/fonts`,
    `packages/musicxml/src`, `packages/score/src`, `packages/sync/src`,
    `packages/midi/src`, `packages/fretboard/src` or
    `packages/lyricsheet/src` changed since their
    own tags, or if a library's dependency range at its tag does not
    admit the version bundled beside it (verify:release
    only). Its release workflow also
    attaches the binaries; check the release page lists all five,
    `Edwin-OFL.txt`, `Verovio-LGPL-3.0.txt` and `Verovio-GPL-3.0.txt`.
    End its release notes with a "Third-party software" paragraph: "The
    binaries bundle Verovio X.Y.Z (© Laurent Pugin and others,
    LGPL-3.0-only), unmodified; its licence is attached, and its source is
    at https://github.com/rism-digital/verovio/tree/version-X.Y.Z. To
    rebuild them with another Verovio, see the CLI README's License
    section." Then bump barmark.dev as in step 12: the site
    installs the CLI as a dev dependency (`bun add --dev --exact
    @barmark/cli@X.Y.Z`), because Get Started's commands are tested
    against it and its CI example shows that version.
14. **Bump `kevinpeckham/songs`:** a pull request there raising its
    pinned `@barmark/cli` version in `.github/workflows/check.yml`. Its CI
    runs the new libraries over Kevin's real songs: green means no song
    reads differently; red shows which song and line changed, before
    Kevin accepts the release.

Release tags cannot be moved, so if the workflow fails before publishing,
fix the problem through a pull request and release it as the next patch
version; the failed version is simply never published. A failure in
`confirm` after publishing means the package on npm is broken: release
the fix as the next patch as soon as possible.

## A new package's first release

npm's trusted publisher can only be configured for a package that
already exists, so a new package (as `@barmark/render` was) needs one
manual step before its first release (the same for `@barmark/cli`):

1. **Kevin, on his own machine,** publishes a placeholder 0.0.0 under the
   name (a `package.json` with the name, version `0.0.0` and a one-line
   README saying the first release is coming), with `npm publish --access
   public`. Run `npm whoami` first: logged out, npm answers the
   publish with a misleading 404 (FINDINGS.md).
2. **On npmjs.com,** the package's settings → Trusted Publisher: GitHub
   Actions, repository `kevinpeckham/barmark`, workflow `release.yml`,
   environment `npm`. Then set publishing access to require two-factor
   authentication and disallow tokens.
3. **Rulesets** (repository settings → Rules): add the new tag pattern
   (`cli-v*` for the CLI, `musicxml-v*` for `@barmark/musicxml`, `score-v*` for `@barmark/score`, `listen-v*` for `@barmark/listen`, `fretboard-v*` for `@barmark/fretboard`, `lyricsheet-v*` for `@barmark/lyricsheet`, `engraver-v*` for `@barmark/engraver`) to
   "release tags", and the new package job's checks (`package (20, cli)`,
   `package (22, cli)`, `package (24, cli)`; likewise `package (N,
   musicxml)`, `package (N, listen)`, `package (N, fretboard)` and `package (N, lyricsheet)`; for the engraver, `engraver` and `package (N, engraver)`)
   to the "main" ruleset's required checks.
4. **The `npm` environment** (repository settings → Environments →
   npm → Deployment branches and tags): add a tag rule for the same
   pattern (`cli-v*`, `musicxml-v*`, `score-v*`, `listen-v*`, `fretboard-v*`, `lyricsheet-v*`, `engraver-v*`). Without it the publish job is rejected at once,
   before any approval is asked for ("Tag … is not allowed to deploy to
   npm due to environment protection rules"), and nothing reaches npm;
   after adding it, rerun the failed jobs (`gh run rerun <id> --failed`).
5. Release normally from here on.
