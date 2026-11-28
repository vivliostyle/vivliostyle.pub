import { findSelectedCodeBlock } from '@v/tiptap-extensions';
import { CodeBlockPanel } from '../../../../components/content-editor/panels/code-block-panel';
import { m } from '../../../../generated/paraglide/messages';
import { registerEditorMenuCommand } from '../registry';
import { isInCodeBlock } from './utils';

registerEditorMenuCommand({
  id: 'code-block.info',
  surfaces: ['selection'],
  label: m.editor_command_code_block_info,
  isVisible: isInCodeBlock,
  value: (editor) => {
    const info: string | null | undefined = findSelectedCodeBlock(editor.state)
      ?.node.attrs.language;
    return info?.trim() || m.editor_command_code_block_info_plain_text();
  },
  panel: CodeBlockPanel,
});
