import { type CodePointRanges, hasCodePoint } from './cmap';

export type ScriptGroupId =
  | 'basic-latin'
  | 'latin-extended'
  | 'greek'
  | 'cyrillic'
  | 'hebrew'
  | 'arabic'
  | 'devanagari'
  | 'thai'
  | 'cjk-punctuation'
  | 'kana'
  | 'kanji'
  | 'hangul';

// Blocks rather than a list of characters of each script: the ratio only has
// to tell a font that covers a script apart from one that has a few of it.
// Kanji count against the CJK Unified Ideographs block, so a font with the
// kanji of JIS X 0208 covers about 30% of it.
const SCRIPT_GROUPS: readonly {
  id: ScriptGroupId;
  ranges: readonly (readonly [number, number])[];
}[] = [
  { id: 'basic-latin', ranges: [[0x21, 0x7e]] },
  {
    id: 'latin-extended',
    ranges: [
      [0xa1, 0x24f],
      [0x1e00, 0x1eff],
    ],
  },
  { id: 'greek', ranges: [[0x370, 0x3ff]] },
  { id: 'cyrillic', ranges: [[0x400, 0x4ff]] },
  { id: 'hebrew', ranges: [[0x590, 0x5ff]] },
  { id: 'arabic', ranges: [[0x600, 0x6ff]] },
  { id: 'devanagari', ranges: [[0x900, 0x97f]] },
  { id: 'thai', ranges: [[0xe00, 0xe7f]] },
  {
    id: 'cjk-punctuation',
    ranges: [
      [0x3000, 0x303f],
      [0xff01, 0xff60],
      [0xffe0, 0xffe6],
    ],
  },
  { id: 'kana', ranges: [[0x3041, 0x30ff]] },
  { id: 'kanji', ranges: [[0x4e00, 0x9fff]] },
  { id: 'hangul', ranges: [[0xac00, 0xd7a3]] },
];

export interface ScriptCoverage {
  id: ScriptGroupId;
  covered: number;
  total: number;
}

const ASSIGNED = /\p{Assigned}/u;
const totals = new Map<ScriptGroupId, number>();

function totalOf(group: (typeof SCRIPT_GROUPS)[number]) {
  let total = totals.get(group.id);
  if (total === undefined) {
    total = 0;
    for (const [start, end] of group.ranges) {
      for (let c = start; c <= end; c++) {
        if (ASSIGNED.test(String.fromCodePoint(c))) total++;
      }
    }
    totals.set(group.id, total);
  }
  return total;
}

/** The groups of scripts the font has at least one character of. */
export function readScriptCoverage(
  codePoints: CodePointRanges,
): ScriptCoverage[] {
  const coverage: ScriptCoverage[] = [];
  for (const group of SCRIPT_GROUPS) {
    let covered = 0;
    for (const [start, end] of group.ranges) {
      for (let c = start; c <= end; c++) {
        if (
          hasCodePoint(codePoints, c) &&
          ASSIGNED.test(String.fromCodePoint(c))
        ) {
          covered++;
        }
      }
    }
    if (covered > 0) {
      coverage.push({ id: group.id, covered, total: totalOf(group) });
    }
  }
  return coverage;
}
