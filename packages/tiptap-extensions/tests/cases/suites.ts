import type { CaseSuite } from '../../testing/vitest';
import { clipboardSuites } from './clipboard.cases';
import { editingSuites } from './editing.cases';
import { gapSuites } from './gaps.cases';
import { htmlElementSuites } from './html-elements.cases';
import { inputSuites } from './input.cases';
import { markdownSuites } from './markdown.cases';
import { savingSuites } from './saving.cases';
import { vfmSuites } from './vfm.cases';
import { vfmBlockSuites } from './vfm-blocks.cases';

export const suites: CaseSuite[] = [
  ...markdownSuites,
  ...vfmSuites,
  ...vfmBlockSuites,
  ...htmlElementSuites,
  ...inputSuites,
  ...editingSuites,
  ...gapSuites,
  ...savingSuites,
  ...clipboardSuites,
];
