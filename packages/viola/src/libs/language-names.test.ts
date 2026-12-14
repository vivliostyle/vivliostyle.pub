import { LANGUAGES } from '@vivliostyle/cli/constants';
import { describe, expect, it } from 'vitest';

import { buildLanguageNames, getLanguageNames } from './language-names';

describe('buildLanguageNames', () => {
  it('names languages in the given locale', () => {
    const languages = { en: 'English', ja: 'Japanese' };
    expect(buildLanguageNames('ja', languages).nameOf('ja')).toBe('日本語');
    expect(buildLanguageNames('ja', languages).nameOf('en')).toBe('英語');
    expect(buildLanguageNames('en', languages).nameOf('ja')).toBe('Japanese');
  });

  it('orders the options by their names in the locale', () => {
    const languages = { de: 'German', en: 'English', ja: 'Japanese' };
    expect(
      buildLanguageNames('en', languages).options.map(({ code }) => code),
    ).toEqual(['en', 'de', 'ja']);
    expect(
      buildLanguageNames('ja', { ...languages, fr: 'French' }).options.map(
        ({ name }) => name,
      ),
    ).toEqual(['ドイツ語', 'フランス語', '英語', '日本語']);
  });

  it('puts a regional variant right after its language', () => {
    const names = buildLanguageNames('en', {
      'en-US': 'English (United States)',
      es: 'Spanish',
      en: 'English',
    });
    expect(names.options.map(({ name }) => name)).toEqual([
      'English',
      'English (United States)',
      'Spanish',
    ]);
  });

  it('falls back to the English name for a code it cannot name', () => {
    const names = buildLanguageNames('ja', {
      ja: 'Japanese',
      qaa: 'Reserved',
      '!': 'Malformed',
    });
    expect(names.nameOf('qaa')).toBe('Reserved');
    expect(names.nameOf('!')).toBe('Malformed');
    expect(names.nameOf('ja')).toBe('日本語');
  });

  it('orders the languages it names before those it cannot', () => {
    const names = buildLanguageNames('ja', {
      qaa: 'Reserved',
      ja: 'Japanese',
      '!': 'Malformed',
      de: 'German',
    });
    expect(names.options.map(({ name }) => name)).toEqual([
      'ドイツ語',
      '日本語',
      'Malformed',
      'Reserved',
    ]);
  });

  it('orders English names it falls back to among the others in English', () => {
    const names = buildLanguageNames('en-GB', {
      qaa: 'Reserved',
      ja: 'Japanese',
      de: 'German',
    });
    expect(names.options.map(({ name }) => name)).toEqual([
      'German',
      'Japanese',
      'Reserved',
    ]);
    expect(
      buildLanguageNames('en', { qaa: 'Afar', ja: 'Japanese' }).options.map(
        ({ name }) => name,
      ),
    ).toEqual(['Afar', 'Japanese']);
  });

  it('names no code outside the list', () => {
    expect(buildLanguageNames('en', { ja: 'Japanese' }).nameOf('en')).toBe(
      undefined,
    );
  });
});

describe('getLanguageNames', () => {
  it('offers every language of the CLI once', () => {
    const codes = getLanguageNames('ja').options.map(({ code }) => code);
    expect(codes.toSorted()).toEqual(Object.keys(LANGUAGES).toSorted());
  });

  it('builds the names once per locale', () => {
    expect(getLanguageNames('ja')).toBe(getLanguageNames('ja'));
    expect(getLanguageNames('en')).not.toBe(getLanguageNames('ja'));
  });
});
