/**
 * Small charts for scripts/dorico-roundtrip.ts, each written to put one
 * thing a round trip through Dorico can lose in front of it: a pickup,
 * first and second endings, a repeat played three times, a D.S. al Coda,
 * a key and a meter change, two parts with different chords, two verses of
 * lyrics with a melisma, a slash chord and an altered chord, a fermata, and
 * a replayed section. Every one parses cleanly and survives our own export
 * and import unchanged (packages/musicxml/tests/dorico-roundtrip-compare.test.ts).
 */
export const ROUNDTRIP_CHARTS: [string, string][] = [
	["rt-pickup", "# Pickup\nkey: F, time: 3/4, tempo: 100\n| [1/4] C7 | F | Bb | C7 | F |\n"],
	[
		"rt-endings",
		"# Endings\nkey: G, time: 4/4, tempo: 120\n|: G | C | Em | Am |\n|1 D | D7 :|\n|2 C | G |\n",
	],
	[
		"rt-repeat-x3",
		"# Three Times\nkey: D, time: 4/4, tempo: 110\n|: D | G | A | D :| x3\n| G | D |\n",
	],
	[
		"rt-ds-al-coda",
		"# Segno And Coda\nkey: C, time: 4/4, tempo: 120\n| C | F |\n| Segno | Am | Dm | To Coda | G7 | C | D.S. al Coda |\n| Coda | F | C |\n",
	],
	[
		"rt-key-meter",
		"# Key And Meter\nkey: C, time: 4/4, tempo: 120\n| C | G | Am | F |\nkey: Eb, time: 3/4\n| Eb | Bb | Cm | Ab |\n",
	],
	[
		"rt-two-parts",
		"# Two Parts\npart: Gtr = Electric Guitar\npart: Pno = Piano\nkey: G, time: 4/4, tempo: 100\n\nGtr | G | C | D | G |\nPno | G/B | Am7 | D7sus4 | Em |\n",
	],
	[
		"rt-lyrics",
		"# Two Verses\npart: Vox = Voice, instrument: voice\nkey: C, time: 3/4, tempo: 96\n\nVox       | C              | G                 | C          |\nVox.Mel   | {C4} / {E4}_{G4} | {G4} / {F4}       | {E4}       |\nlyrics 1: | Sing / a_/     | song / to         | day        |\nlyrics 2: | Hear / the_/   | bells / of        | May        |\n",
	],
	[
		"rt-altered",
		"# Altered\nkey: G, time: 4/4, tempo: 100\n| G | C/E | D7(b9) | G7(#5) | Cmaj7(#11) | F#m7(b5) B7(b9) | Em |\n",
	],
	["rt-fermata", "# Fermata\nkey: C, time: 4/4, tempo: 80\n| C | F | ... | G7 | C |\n"],
	[
		"rt-replay",
		"# Replay\nkey: A, time: 4/4, tempo: 120\n\n## Verse\n| A | D | E | A |\n\n## Chorus\n| D | E | A | A |\n\n## Verse\n\n## Chorus\n",
	],
];
