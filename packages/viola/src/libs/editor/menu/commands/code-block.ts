import { CodeBlockFields } from '../../../../components/content-editor/code-block-fields';
import { m } from '../../../../generated/paraglide/messages';
import { registerEditorMenuCommand } from '../registry';
import { isInCodeBlock } from './utils';

registerEditorMenuCommand({
  id: 'code-block.info',
  surfaces: ['selection'],
  label: m.editor_command_code_block_info,
  isVisible: isInCodeBlock,
  control: CodeBlockFields,
});
