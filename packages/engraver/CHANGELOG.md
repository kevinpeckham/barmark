# Changelog

All notable changes to `@barmark/engraver` are recorded here. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the
package uses [semantic versioning](https://semver.org/).

## [Unreleased]

### Changed

- The package's npm homepage is its page on barmark.dev,
  <https://www.barmark.dev/packages/engraver>, which shows this README at the
  version the site installs.
- README: says Barmark for the project; Install has its own heading,
  before Use.

## [0.1.2] - 2026-11-26

`@barmark/score` 0.9.0 depends on this package and loads it as its own
copy of Verovio, with stock Verovio behind it.

### Changed

- **The module's banner names 0.1.2**, so `verovio-module.mjs` has a new
  sha384 (`MODULE_INTEGRITY` and `CDN_URL` in `@barmark/engraver/info`).
  Its size and the `.wasm` are unchanged, and it draws what 0.1.1 drew.
- **The README says how the build is loaded now**: as `@barmark/score`
  0.9.0's own copy, or from a CDN with `verovio-url` as before; and what
  two bundlers do with the `.wasm`, measured with Vite 8.3.5 and esbuild
  0.28.2 (Vite emits it; a plain esbuild bundle needs
  `--external:node:*` and a copy of the file).

## [0.1.1] - 2026-11-10

The first version on npm. 0.1.0 was tagged but never published: its
release run failed before the publish, on the release workflow running the
tests before the build (fixed in the workflow, not in the package).

### Changed

- **The module's banner names 0.1.1**, so `verovio-module.mjs` has a new
  sha384 (`MODULE_INTEGRITY` and `CDN_URL` in `@barmark/engraver/info`).
  Its size and the `.wasm` are unchanged.

## [0.1.0] - 2026-11-10 [NOT PUBLISHED]

### Added

- **First release.** Verovio 6.4.1, built for what `@barmark/score` asks
  of it.
- **`@barmark/engraver/info`**: the build's facts as constants
  (`VEROVIO_VERSION`, `VEROVIO_COMMIT`, `MODULE_BYTES`, `WASM_BYTES`,
  `MODULE_INTEGRITY`, `WASM_INTEGRITY`, `WASM_FILE`, `CDN_URL`). Every
  build must match its sizes and sha384 digests byte for byte:
  `bun run build` and `prepack` refuse a `dist/` that does not.
- **Licence and notices.** `COPYING` and `COPYING.LESSER` (Verovio's
  texts), `NOTICE.md` (what this build changes from Verovio's npm build,
  dated), `OFL.txt` (Leipzig and Bravura) and `THIRD-PARTY.md`
  (Emscripten and the libraries Verovio vendors) are published with the
  package. The README states the build's limits: other fonts, footers,
  custom tunings and the importers left out.

[Unreleased]: https://github.com/kevinpeckham/barmark/compare/engraver-v0.1.2...HEAD
[0.1.2]: https://github.com/kevinpeckham/barmark/compare/engraver-v0.1.1...engraver-v0.1.2
[0.1.1]: https://github.com/kevinpeckham/barmark/compare/engraver-v0.1.0...engraver-v0.1.1
[0.1.0]: https://github.com/kevinpeckham/barmark/releases/tag/engraver-v0.1.0
