import { isMacOS } from '@tiptap/core';

/** Formats a TipTap shortcut such as `Mod-Shift-s` for display. */
export function formatShortcut(shortcut: string): string {
  const parts = shortcut.split('-');
  const key = parts.pop() ?? '';
  const modifiers = new Set(parts);
  const keyLabel = key.length === 1 ? key.toUpperCase() : key;
  if (isMacOS()) {
    return [
      modifiers.has('Ctrl') ? '⌃' : '',
      modifiers.has('Alt') ? '⌥' : '',
      modifiers.has('Shift') ? '⇧' : '',
      modifiers.has('Mod') ? '⌘' : '',
      keyLabel,
    ].join('');
  }
  return [
    modifiers.has('Mod') || modifiers.has('Ctrl') ? 'Ctrl' : '',
    modifiers.has('Alt') ? 'Alt' : '',
    modifiers.has('Shift') ? 'Shift' : '',
    keyLabel,
  ]
    .filter(Boolean)
    .join('+');
}

/**
 * Spells a TipTap shortcut out in words, for a screen reader, which reads the
 * symbols `formatShortcut` uses on macOS poorly or not at all.
 */
export function speakShortcut(shortcut: string): string {
  const parts = shortcut.split('-');
  const key = parts.pop() ?? '';
  const modifiers = new Set(parts);
  const names: [modifier: string, name: string][] = isMacOS()
    ? [
        ['Ctrl', 'Control'],
        ['Alt', 'Option'],
        ['Shift', 'Shift'],
        ['Mod', 'Command'],
      ]
    : [
        ['Mod', 'Ctrl'],
        ['Ctrl', 'Ctrl'],
        ['Alt', 'Alt'],
        ['Shift', 'Shift'],
      ];
  const spoken = new Set(
    names
      .filter(([modifier]) => modifiers.has(modifier))
      .map(([, name]) => name),
  );
  return [...spoken, key.length === 1 ? key.toUpperCase() : key].join('+');
}
