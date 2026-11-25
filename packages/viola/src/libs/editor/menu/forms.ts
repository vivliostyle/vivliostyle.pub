import type { Editor } from '@tiptap/core';

import {
  findSelectedCodeBlock,
  formatAttributes,
  type InlineAttributes,
  isWritableFootnoteLabel,
  isWritableRubyText,
  joinCodeBlockInfo,
  parseAttributes,
  splitCodeBlockInfo,
} from '@v/tiptap-extensions';
import {
  getEditableSelectionText,
  getSelectedLinkHref,
  insertLink,
  removeLinkFromSelection,
  selectionHasLink,
  setLinkOnSelection,
} from '@v/tiptap-extensions/operations/link';
import {
  attributedMarkOf,
  hasFootnoteDefinition,
  isMathSource,
  nextFootnoteLabel,
  selectedHeading,
  selectedImage,
  selectedNodeOf,
  selectedRuby,
  setImageAttributes,
  setMarkAttributes,
} from '@v/tiptap-extensions/operations/vfm';
import { PAGE_FOOTNOTE } from '../styled-elements';

/**
 * What submitting a panel's form did: the panel closes once it applied or
 * had nothing to apply, and otherwise stays open showing why. The forms
 * leave focusing the editor to the panel, which focuses it as it closes.
 */
export type FormOutcome<Invalid extends string = never> =
  | 'applied'
  | 'dismissed'
  | { invalid: Invalid };

export function openRubyForm(editor: Editor) {
  const ruby = selectedRuby(editor.state);
  // With nothing selected there is no base, so the form asks for one.
  const isInsert = !ruby && editor.state.selection.empty;
  const initialText = ruby ? String(ruby.attrs.rubyText ?? '') : '';
  return {
    hasRuby: ruby !== null,
    isInsert,
    initialText,
    apply({
      base = '',
      text,
    }: {
      base?: string;
      text: string;
    }): FormOutcome<'text' | 'place'> {
      if (!text || (isInsert && !base) || (ruby && text === initialText)) {
        return 'dismissed';
      }
      if (!isWritableRubyText(text)) {
        return { invalid: 'text' };
      }
      const applied = isInsert
        ? editor.commands.insertRuby({ base, rubyText: text })
        : editor.commands.setRuby(text);
      return applied ? 'applied' : { invalid: 'place' };
    },
    remove(): void {
      editor.commands.unsetRuby();
    },
  };
}

export function openMathForm(editor: Editor) {
  const math = selectedNodeOf(editor.state, 'math');
  const initial = {
    latex: String(math?.attrs.latex ?? ''),
    display: Boolean(math?.attrs.display),
  };
  return {
    initial,
    apply({
      latex,
      display = initial.display,
    }: {
      latex: string;
      display?: boolean;
    }): FormOutcome<'source'> {
      if (
        !latex ||
        (math && latex === initial.latex && display === initial.display)
      ) {
        return 'dismissed';
      }
      if (
        !isMathSource(editor, latex, display) ||
        !editor.commands.setMath({ latex, display })
      ) {
        return { invalid: 'source' };
      }
      return 'applied';
    },
  };
}

export function openFootnoteForm(editor: Editor) {
  return {
    apply({ text }: { text: string }): FormOutcome {
      if (!text) {
        return 'dismissed';
      }
      editor.commands.setInlineFootnote(text);
      return 'applied';
    },
  };
}

export function openPageFootnoteForm(editor: Editor) {
  return {
    apply({ text }: { text: string }): FormOutcome {
      if (!text) {
        return 'dismissed';
      }
      editor.commands.setHtmlElement(PAGE_FOOTNOTE, null, text);
      return 'applied';
    },
  };
}

export function openFootnoteReferenceForm(editor: Editor) {
  const reference = selectedNodeOf(editor.state, 'footnoteReference');
  const initialLabel = reference
    ? String(reference.attrs.label ?? '')
    : nextFootnoteLabel(editor.state.doc);
  // Only a new reference gets a definition with it, where the document can
  // hold one.
  const definable =
    !reference && editor.can().insertFootnoteDefinition(initialLabel, 'x');
  return {
    initialLabel,
    definable,
    apply({
      label = initialLabel,
      text,
    }: {
      label?: string;
      text?: string;
    }): FormOutcome<'label'> {
      if (reference && label === initialLabel) {
        return 'dismissed';
      }
      if (!isWritableFootnoteLabel(label)) {
        return { invalid: 'label' };
      }
      const chain = editor.chain().setFootnoteReference(label);
      if (definable && !hasFootnoteDefinition(editor.state.doc, label)) {
        chain.insertFootnoteDefinition(label, text?.trim());
      }
      return chain.run() ? 'applied' : { invalid: 'label' };
    },
  };
}

export function openLinkForm(editor: Editor) {
  // With nothing selected there is no text to link, so the form inserts one.
  const isInsert = editor.state.selection.empty;
  const initialHref = getSelectedLinkHref(editor.state) ?? '';
  // null hides the text field for selections that can't be retyped as one
  // string, such as ones spanning paragraphs or containing hard breaks.
  const initialText = isInsert ? '' : getEditableSelectionText(editor.state);
  const hasLink = selectionHasLink(editor.state);
  const remove = () => removeLinkFromSelection(editor);
  return {
    isInsert,
    initialHref,
    initialText,
    hasLink,
    apply({
      href: field,
      text = initialText ?? undefined,
    }: {
      href: string;
      text?: string;
    }): FormOutcome<'url'> {
      const href = field.trim();
      if (!href) {
        if (!hasLink) {
          return 'dismissed';
        }
        remove();
        return 'applied';
      }
      const applied = isInsert
        ? insertLink(editor, { href, text })
        : setLinkOnSelection(editor, {
            href,
            // Left alone, the field holds the text from when the form
            // opened, which a collaborator may have edited since.
            text: text === initialText ? undefined : text,
          });
      return applied ? 'applied' : { invalid: 'url' };
    },
    remove,
  };
}

/** The attributes as typed in the form, without their braces. */
function attributesText(attributes: unknown): string {
  if (!attributes || typeof attributes !== 'object') {
    return '';
  }
  return (formatAttributes(attributes as InlineAttributes) ?? '{}').slice(
    1,
    -1,
  );
}

export function openAttributesForm(editor: Editor) {
  const target = attributedMarkOf(editor.state);
  const initialText = attributesText(target?.mark.attrs.attributes);
  return {
    initialText,
    apply({ text: field }: { text: string }): FormOutcome<'attributes'> {
      const text = field.trim();
      if (!target || text === initialText) {
        return 'dismissed';
      }
      const attributes = text ? parseAttributes(`{${text}}`) : null;
      if (
        (text && !attributes) ||
        !setMarkAttributes(editor, target, attributes)
      ) {
        return { invalid: 'attributes' };
      }
      return 'applied';
    },
  };
}

export function openHeadingAttributesForm(editor: Editor) {
  const initialText = attributesText(
    selectedHeading(editor.state)?.attrs.attributes,
  );
  return {
    initialText,
    apply({ text: field }: { text: string }): FormOutcome<'attributes'> {
      const text = field.trim();
      if (text === initialText) {
        return 'dismissed';
      }
      const attributes = text ? parseAttributes(`{${text}}`) : null;
      if (
        (text && !attributes) ||
        !editor.commands.setHeadingAttributes(attributes)
      ) {
        return { invalid: 'attributes' };
      }
      return 'applied';
    },
  };
}

export function openImageAttributesForm(editor: Editor) {
  const initialText = attributesText(
    selectedImage(editor.state)?.node.attrs.attributes,
  );
  return {
    initialText,
    apply({ text: field }: { text: string }): FormOutcome<'attributes'> {
      const text = field.trim();
      if (text === initialText) {
        return 'dismissed';
      }
      const attributes = text ? parseAttributes(`{${text}}`) : null;
      if ((text && !attributes) || !setImageAttributes(editor, attributes)) {
        return { invalid: 'attributes' };
      }
      return 'applied';
    },
  };
}

/** A code block's info string as the toolbar's fields hold it. */
export interface CodeBlockFields {
  language: string;
  caption: string;
  /** Without their braces. */
  attributes: string;
  /**
   * The info string the fields were taken from, which writing them changes
   * only where they differ from it, keeping how the rest is written.
   */
  source: string;
}

export function codeBlockFields(
  infoString: string | null | undefined,
): CodeBlockFields {
  const { language, caption, attributes } = splitCodeBlockInfo(infoString);
  return {
    language,
    caption,
    attributes: attributesText(attributes),
    source: infoString ?? '',
  };
}

/**
 * Moves a caption or attributes typed into the language field, and a title
 * typed among the attributes, to their own fields.
 */
export function sortCodeBlockFields(fields: CodeBlockFields): CodeBlockFields {
  const typed = splitCodeBlockInfo(fields.language);
  const typedAttributes = Object.keys(typed.attributes).length > 0;
  let { caption } = typed.caption ? typed : fields;
  let attributes = typedAttributes
    ? attributesText(typed.attributes)
    : fields.attributes;
  // What is typed into the language field is written as typed.
  const source =
    typed.caption || typedAttributes ? fields.language : fields.source;
  const parsed = parseAttributes(`{${attributes.trim()}}`);
  if (typeof parsed?.title === 'string') {
    const { title, ...rest } = parsed;
    caption = title;
    attributes = attributesText(rest);
  }
  return { language: typed.language, caption, attributes, source };
}

export interface CodeBlockAt {
  pos: number;
  infoString: string | null;
}

function selectedCodeBlock(editor: Editor): CodeBlockAt | null {
  const block = findSelectedCodeBlock(editor.state);
  return block && { pos: block.pos, infoString: block.node.attrs.language };
}

/**
 * The fields of a code block, by default the one holding the selection,
 * filled from its info string as given.
 */
export function openCodeBlockForm(
  editor: Editor,
  block = selectedCodeBlock(editor),
) {
  const initialInfo = block?.infoString ?? null;
  const initial = codeBlockFields(initialInfo);
  return {
    initial,
    apply(
      fields: Partial<CodeBlockFields>,
    ): FormOutcome<'caption' | 'attributes'> {
      const sorted = sortCodeBlockFields({ ...initial, ...fields });
      const text = sorted.attributes.trim();
      const attributes = text ? parseAttributes(`{${text}}`) : {};
      if (!attributes) {
        return { invalid: 'attributes' };
      }
      const joined = joinCodeBlockInfo(sorted.source, {
        language: sorted.language,
        caption: sorted.caption.trim(),
        attributes,
      });
      if ('invalid' in joined) {
        return joined;
      }
      // Left alone, the fields hold the info string from when they were
      // filled, which a collaborator may have edited since.
      if (!block || joined.infoString === (initialInfo ?? '')) {
        return 'dismissed';
      }
      return editor.commands.setCodeBlockInfo(joined.infoString, block.pos)
        ? 'applied'
        : 'dismissed';
    },
  };
}
