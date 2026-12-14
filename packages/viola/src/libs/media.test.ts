import { describe, expect, it } from 'vitest';

import {
  availableAssetPath,
  categorizeAsset,
  DEFAULT_MEDIA_FILE_SIZE_LIMIT,
  formatFileSize,
  getMediaAccept,
  getMimeTypeByExtension,
  partitionByMediaFileSize,
} from './media';

describe('categorizeAsset', () => {
  it('classifies by extension, ignoring case', () => {
    expect(categorizeAsset('assets/cover.PNG')).toBe('image');
    expect(categorizeAsset('fonts/body.woff2')).toBe('font');
    expect(categorizeAsset('audio/intro.m4a')).toBe('audio');
    expect(categorizeAsset('video/clip.webm')).toBe('video');
  });

  it('returns null for non-media files and paths without an extension', () => {
    expect(categorizeAsset('chapter.md')).toBeNull();
    expect(categorizeAsset('assets/README')).toBeNull();
  });
});

describe('getMediaAccept', () => {
  it('lists the dotted extensions of a category', () => {
    expect(getMediaAccept('font')).toBe('.woff,.woff2,.ttf,.otf');
  });
});

describe('getMimeTypeByExtension', () => {
  it('maps known extensions, ignoring case', () => {
    expect(getMimeTypeByExtension('JPG')).toBe('image/jpeg');
    expect(getMimeTypeByExtension('svg')).toBe('image/svg+xml');
  });

  it('returns undefined for unknown extensions', () => {
    expect(getMimeTypeByExtension('md')).toBeUndefined();
  });
});

describe('availableAssetPath', () => {
  it('numbers a path that is taken', () => {
    const existing = ['assets/fonts/a.ttf', 'assets/fonts/a-2.ttf'];
    const exists = (path: string) => existing.includes(path);
    expect(availableAssetPath('assets/fonts/b.ttf', exists)).toBe(
      'assets/fonts/b.ttf',
    );
    expect(availableAssetPath('assets/fonts/a.ttf', exists)).toBe(
      'assets/fonts/a-3.ttf',
    );
  });
});

describe('partitionByMediaFileSize', () => {
  const file = (name: string, size: number) => ({ name, size });

  it('takes a file of exactly the limit', () => {
    const exact = file('exact.png', DEFAULT_MEDIA_FILE_SIZE_LIMIT);
    expect(
      partitionByMediaFileSize([exact], DEFAULT_MEDIA_FILE_SIZE_LIMIT),
    ).toEqual({ accepted: [exact], oversized: [] });
  });

  it('turns away a file one byte over the limit', () => {
    expect(
      partitionByMediaFileSize(
        [file('over.png', DEFAULT_MEDIA_FILE_SIZE_LIMIT + 1)],
        DEFAULT_MEDIA_FILE_SIZE_LIMIT,
      ),
    ).toEqual({
      accepted: [],
      oversized: [
        { filename: 'over.png', limit: DEFAULT_MEDIA_FILE_SIZE_LIMIT },
      ],
    });
  });

  it('keeps the other files, in order, when some are over', () => {
    const a = file('a.png', 10);
    const b = file('b.woff2', 11);
    const c = file('c.png', 5);
    expect(partitionByMediaFileSize([a, b, c], 10)).toEqual({
      accepted: [a, c],
      oversized: [{ filename: 'b.woff2', limit: 10 }],
    });
  });

  it('judges by the limit it is given', () => {
    const big = file('big.png', 2_000);
    expect(partitionByMediaFileSize([big], 1_000).oversized).toEqual([
      { filename: 'big.png', limit: 1_000 },
    ]);
    expect(partitionByMediaFileSize([big], 2_000).accepted).toEqual([big]);
  });
});

describe('formatFileSize', () => {
  it('shows the default limit in decimal megabytes', () => {
    expect(formatFileSize(DEFAULT_MEDIA_FILE_SIZE_LIMIT, 'en')).toBe('100 MB');
  });

  it('switches to megabytes where kilobytes would round up to 1,000', () => {
    expect(formatFileSize(999_949, 'en')).toBe('999.9 kB');
    expect(formatFileSize(999_950, 'en')).toBe('1 MB');
  });

  it('writes bytes in full, in the plural where it takes one', () => {
    expect(formatFileSize(1, 'en')).toBe('1 byte');
    expect(formatFileSize(999, 'en')).toBe('999 bytes');
  });

  it('puts no space before a unit written in full-width characters', () => {
    expect(formatFileSize(999, 'ja')).toBe('999バイト');
    expect(formatFileSize(1_000, 'ja')).toBe('1 KB');
  });
});
