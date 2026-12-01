---
name: release
description: Cut a release of barmark, @barmark/render, @barmark/musicxml, @barmark/score, @barmark/sync, @barmark/midi, @barmark/listen, @barmark/fretboard, @barmark/lyricsheet, @barmark/cli or @barmark/engraver - gates via Swamp, bump version, CHANGELOG, commit, tag, push, GitHub release (which publishes to npm)
argument-hint: [package version, e.g. barmark 0.2.0 or render 0.1.0]
---

# Release $ARGUMENTS

Follow `RELEASING.md` step by step; it is the source of truth. The
package is `barmark` (`packages/barmark`), `render`
(`packages/render`, published as `@barmark/render`), `musicxml`
(`packages/musicxml`, published as `@barmark/musicxml`), `score`
(`packages/score`, published as `@barmark/score`), `sync`
(`packages/sync`, published as `@barmark/sync`), `midi`
(`packages/midi`, published as `@barmark/midi`), `listen`
(`packages/listen`, published as `@barmark/listen`), `fretboard`
(`packages/fretboard`, published as `@barmark/fretboard`), `lyricsheet`
(`packages/lyricsheet`, published as `@barmark/lyricsheet`), `cli`
(`packages/cli`, published as `@barmark/cli`) or `engraver`
(`packages/engraver`, published as `@barmark/engraver`); its tag is
`<pkg>-vX.Y.Z`. If the package or version is missing, read the package's
`package.json` and ask (0.x: a minor for grammar or API changes, a patch
for fixes).

Points that are easy to miss:

- After a `barmark`, `render`, `musicxml`, `score`, `sync`, `midi`,
  `fretboard` or `lyricsheet` release, RELEASING.md steps 13–14 follow
  (the CLI bundles `sync` through `midi`, `fretboard` through `render`
  and `lyricsheet`, `lyricsheet` itself, and `score` with Verovio):
  a CLI patch on the new versions, then a PR in `kevinpeckham/songs`
  raising its pinned CLI version. A minor of `barmark` or of a library
  needs no release of the libraries that depend on it (each takes any
  0.x of our other packages from its floor, `workspace:>=0.N.0 <1.0.0`):
  only the site bump and the CLI. Release a dependant only when its
  floor must rise ("Requires `@barmark/sync` X.Y.0"), after the
  dependency.
- `listen`: a listen release needs no CLI release (the CLI does not
  bundle it).
- `fretboard`: the CLI bundles it through render and lyricsheet, so a
  fretboard release is followed by a CLI release.
- `lyricsheet`: the CLI bundles it, so a lyricsheet release is followed by
  a CLI release.
  The site installs it for Get Started's snippet, so step 12 bumps it.
- When `@barmark/render` needs unreleased `barmark` changes, release
  `barmark` first: the render release check fails until the `barmark`
  version it depends on is on npm.
- `engraver`: after the bump, `cd packages/engraver && bun run compile
  --update` (the banner names the version, so `src/info.ts` changes) and
  commit `info.ts`; the release check with `pkg=engraver` runs the
  equivalence gate. The release notes begin "A modified build of Verovio
  X.Y.Z (LGPL-3.0-only), made by barmark, not by the Verovio project;
  Corresponding Source attached." Afterwards check the release lists
  `verovio-X.Y.Z-source.tar.gz`, `engraver-build-X.Y.Z.tar.gz` and the
  five licence files. The engraver's own pull request also updates score's
  `ENGRAVER_CDN_URL` and `ENGRAVER_CDN_INTEGRITY` literals and both READMEs'
  snippets (score's tests hold them to `info.ts`); then a `score` release
  (it pins the engraver exactly), the CLI, and a site bump that raises the
  footer's `engraver-vX.Y.Z` links. Every release run builds the engraver first
  (`build-engraver`): about 5 minutes on an `engraver-v*` tag or a
  dist-cache miss, which compile from clean; otherwise a cache restore and
  the gate. Releases of packages that do not depend on each other can
  run at once (each tag has its own concurrency group); start a package's
  release once the versions it depends on are on npm.
- Bump the version in `bun.lock` too (the package's workspace entry):
  Bun leaves it stale, and `bun pm pack` reads it. For `musicxml`, `midi`
  and `lyricsheet`, bump `packages/<pkg>/src/version.ts` as well: a test
  holds it to `package.json`, so CI fails without it. For `cli`, bump the
  `@barmark/cli@X.Y.Z` pins in its README's "In CI" example too: a test
  holds them to the version.
- Run `bunx varlock run -- swamp workflow run release-check --input
  pkg=<pkg>` after the version-bump commit. If varlock cannot load (no
  `.env.local`), ask Kevin for it, or run the checks the workflow wraps.
- The release run does not test the commit again: its `verify` requires
  that CI passed on the tagged commit (`bun scripts/ci-passed.ts`), and
  the Swamp check takes CI's result for lint and the tests the same way.
  Tag the commit `main` was pushed to (the merge commit). If `verify`
  fails there, open the CI run it names: `gh run rerun <run>` for a
  cancelled or flaky one, then `gh run rerun <release run> --failed`.
- The commit is `<pkg>-vX.Y.Z: <summary>` with no `Co-Authored-By`
  trailer.
- `main` takes changes only through pull requests with green CI, and
  release tags can never be moved: a failed release becomes the next
  patch. After `gh release create`, Kevin approves the publish in the
  `npm` environment; tell him when it is waiting.
- `gh release create` starts the publish. Ask Kevin before running it
  unless he has already asked for the release.
- After publishing, confirm with `gh run watch` and `npm view <npm name>
  version`, then report the npm and GitHub release links.
- Then bump barmark.dev to the new version (RELEASING.md step 12): its own
  pull request, `site/package.json` and `site/bun.lock`.
- Update `FINDINGS.md` if anything in the release surprised you, and the
  Claude memory only if a convention changed.
