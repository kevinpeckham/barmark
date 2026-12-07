/**
 * Markup with the wrapped lines' attributes taken out (render's
 * [Unreleased], 2026-12-04): each in the one form the renderer writes it, and
 * nothing else. A plain row's sizes (`style="--bm-c:…;--bm-w:…;--bm-g:…;--bm-u:…"`,
 * then `;--bm-e:…;--bm-h:…;--bm-wl:…` when cells follow its last bar, and
 * on such a row its last bar's and those cells' places (`;--bm-r:…`, last), on
 * a `bm-row` that is not a part row), the number a cell's line shows
 * (`;--bm-b:"…"` after a cell's index, the quotes written `&quot;`), a plain row's cell's index (`style=
 * "--bm-i:…"` on a bar of a row that is not a part row), and a part row's
 * label (`;--bm-lb:"…"` after its place). A system's own attributes (its
 * sizes, its rows' places, its cells' indexes) are older and stay; with
 * `wrap: false` none of these is written.
 */
const STRING = String.raw`&quot;(?:\\\\|\\&quot;|(?!&quot;)[^\\])*&quot;`;

export const withoutLineMarks = (html: string) =>
	html
		.replace(/(<div class="bm-bar[^>]*? style="--bm-i:\d+[^"]*?);--bm-r:\d+"/g, '$1"')
		.replace(
			/(<div class="bm-row(?! bm-part-row)[^"]*") style="--bm-c:\d+;--bm-w:[\d.]+;--bm-g:[\d.]+;--bm-u:[\d.]+(?:;--bm-e:\d+;--bm-h:[\d.]+;--bm-wl:[\d.]+)?"/g,
			"$1",
		)
		.replace(
			new RegExp(`(<div class="bm-bar[^>]*? style="--bm-i:\\d+);--bm-b:${STRING}"`, "g"),
			'$1"',
		)
		.replace(
			new RegExp(
				`(<div class="bm-row bm-part-row[^>]*? style="--bm-p:\\d+);--bm-lb:${STRING}"`,
				"g",
			),
			'$1"',
		)
		.replace(plainCells, (row) =>
			row.replace(/(<div class="bm-bar[^>]*?) style="--bm-i:\d+"(?=>)/g, "$1"),
		);

/** A plain row, from its opening tag to the start of the next row, system or section: its cells' indexes are new. */
const plainCells =
	/<div class="bm-row(?! bm-part-row)[^"]*".*?(?=<div class="bm-(?:row|system)|<\/section>)/gs;
