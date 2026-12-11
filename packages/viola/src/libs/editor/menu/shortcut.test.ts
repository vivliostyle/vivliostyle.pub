import { afterEach, describe, expect, it, vi } from 'vitest';

import { speakShortcut } from './shortcut';

function onPlatform(platform: string) {
  vi.stubGlobal('navigator', { platform });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('speakShortcut', () => {
  it('names the modifiers macOS has', () => {
    onPlatform('MacIntel');
    expect(speakShortcut('Shift-Alt-m')).toBe('Option+Shift+M');
    expect(speakShortcut('Mod-Ctrl-Tab')).toBe('Control+Command+Tab');
  });

  it('names the modifiers other systems have', () => {
    onPlatform('Win32');
    expect(speakShortcut('Ctrl-m')).toBe('Ctrl+M');
    expect(speakShortcut('Mod-Shift-Alt-x')).toBe('Ctrl+Alt+Shift+X');
  });
});
