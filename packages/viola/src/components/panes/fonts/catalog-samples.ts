import { useEffect, useState } from 'react';

import { type FontCatalog, loadFontCatalog } from '../../../libs/fonts/catalog';
import type { CatalogSampleFace } from '../../../libs/fonts/catalog-selection';
import { scanFontCss } from '../../../libs/fonts/font-css';
import type { FontProvider } from '../../../libs/fonts/provider';
import { readBoundedText } from '../../../libs/fonts/stylesheet-url';

export type CatalogLoad =
  | { ok: true; catalog: FontCatalog }
  | { ok: false; error: unknown };

const catalogs = new Map<string, Promise<CatalogLoad>>();

/** The provider's catalog, loaded once for the page unless it failed. */
export function loadProviderCatalog(
  provider: FontProvider,
): Promise<CatalogLoad> {
  let promise = catalogs.get(provider.id);
  if (!promise) {
    const { catalogUrl } = provider;
    promise = catalogUrl
      ? loadFontCatalog(catalogUrl, provider.id).then(
          (catalog) => ({ ok: true as const, catalog }),
          (error: unknown) => ({ ok: false as const, error }),
        )
      : Promise.resolve({ ok: false as const, error: new Error('No catalog') });
    catalogs.set(provider.id, promise);
  }
  return promise;
}

export function forgetProviderCatalog(provider: FontProvider) {
  catalogs.delete(provider.id);
}

const STYLESHEET_TIMEOUT_MS = 20_000;
let lastAlias = 0;

/**
 * Faces of a catalog's families, put in the document under names of their
 * own, so that they never mix with the project's fonts of the same names.
 */
export interface SampleFonts {
  /** Resolves to the family name the face of `url` is shown by. */
  load: (url: string, face: CatalogSampleFace, text: string) => Promise<string>;
  /** The family name of a face of `url` already loaded. */
  peek: (url: string) => string | undefined;
  /** Takes every face out of the document; faces loaded later are put in again. */
  dispose: () => void;
}

export function createSampleFonts(): SampleFonts {
  const loads = new Map<string, Promise<string>>();
  const loaded = new Map<string, string>();
  const added: FontFace[] = [];
  // Bumped by `dispose`, so that loads it outlives leave the document alone
  let generation = 0;

  const fetchFaces = async (url: string) => {
    const response = await fetch(url, {
      credentials: 'omit',
      signal: AbortSignal.timeout(STYLESHEET_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`${response.status} ${response.statusText}`);
    }
    const alias = `v-font-sample-${++lastAlias}`;
    const faces = scanFontCss(await readBoundedText(response)).faces.flatMap(
      ({ descriptors }) => {
        const value = (name: string) => descriptors[name]?.value;
        const src = value('src');
        if (!src) {
          return [];
        }
        const options: FontFaceDescriptors = {};
        if (value('font-style')) options.style = value('font-style');
        if (value('font-weight')) options.weight = value('font-weight');
        if (value('font-stretch')) options.stretch = value('font-stretch');
        if (value('unicode-range')) {
          options.unicodeRange = value('unicode-range');
        }
        try {
          return [new FontFace(alias, src, options)];
        } catch {
          return [];
        }
      },
    );
    return { alias, faces };
  };

  return {
    load(url, { style, axes }, text) {
      let promise = loads.get(url);
      if (!promise) {
        const started = generation;
        const stale = () => started !== generation;
        promise = fetchFaces(url).then(async ({ alias, faces }) => {
          if (stale()) {
            throw new Error('Disposed');
          }
          for (const face of faces) {
            document.fonts.add(face);
            added.push(face);
          }
          const faceSet = await document.fonts.load(
            `${style} ${axes.wght ?? 400} 16px "${alias}"`,
            text,
          );
          if (!faceSet.some((it) => it.status === 'loaded')) {
            throw new Error(`No face of ${url} loaded`);
          }
          if (stale()) {
            throw new Error('Disposed');
          }
          loaded.set(url, alias);
          return alias;
        });
        loads.set(url, promise);
        promise.catch(() => {
          if (loads.get(url) === promise) {
            loads.delete(url);
          }
        });
      }
      return promise;
    },
    peek: (url) => loaded.get(url),
    dispose() {
      generation++;
      for (const face of added) {
        document.fonts.delete(face);
      }
      added.length = 0;
      loads.clear();
      loaded.clear();
    },
  };
}

export type SampleState =
  | { state: 'idle' | 'loading' | 'failed' }
  | { state: 'loaded'; family: string };

// A row passed over while scrolling is gone before this, and loads nothing
const LOAD_DELAY_MS = 150;

/**
 * The family to show `text` in the face of `url` by, once loaded. Nothing is
 * loaded while `url` is undefined.
 */
export function useSampleFont(
  samples: SampleFonts,
  url: string | undefined,
  face: CatalogSampleFace,
  text: string,
): SampleState {
  const [result, setResult] = useState<{ url: string; state: SampleState }>();
  const { style } = face;
  const weight = face.axes.wght;

  useEffect(() => {
    if (!url || samples.peek(url)) {
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      samples
        .load(
          url,
          { style, axes: weight === undefined ? {} : { wght: weight } },
          text,
        )
        .then(
          (family) => {
            if (!cancelled) {
              setResult({ url, state: { state: 'loaded', family } });
            }
          },
          (error: unknown) => {
            console.warn(error);
            if (!cancelled) {
              setResult({ url, state: { state: 'failed' } });
            }
          },
        );
    }, LOAD_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [samples, url, style, weight, text]);

  if (!url) {
    return { state: 'idle' };
  }
  const family = samples.peek(url);
  if (family) {
    return { state: 'loaded', family };
  }
  return result?.url === url ? result.state : { state: 'loading' };
}
