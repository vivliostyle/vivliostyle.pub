import type { CaseSuite } from '../../testing/vitest';
import { clipboardSuites } from './clipboard.cases';
import { editingSuites } from './editing.cases';
import { gapSuites } from './gaps.cases';
import { inputSuites } from './input.cases';
import { markdownSuites } from './markdown.cases';
import { savingSuites } from './saving.cases';
import { structureSuites } from './structure.cases';
import { vfmSuites } from './vfm.cases';
import { vfmBlockSuites } from './vfm-blocks.cases';

export const suites: CaseSuite[] = [
  ...markdownSuites,
  ...vfmSuites,
  ...vfmBlockSuites,
  ...inputSuites,
  ...structureSuites,
  ...editingSuites,
  ...gapSuites,
  ...savingSuites,
  ...clipboardSuites,
];
