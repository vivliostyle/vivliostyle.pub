import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { serializeFontCatalog } from '../src/libs/fonts/catalog.ts';
import {
  GOOGLE_FONTS_CATALOG_URL,
  normalizeGoogleFonts,
} from '../src/libs/fonts/catalog-google.ts';

// An error response or a truncated list must not replace the snapshot
const MIN_FAMILIES = 1000;

const output = fileURLToPath(
  new URL('../public/_font-catalogs/google.json', import.meta.url),
);

const key = process.env.GOOGLE_FONTS_API_KEY;
if (!key) {
  throw new Error('GOOGLE_FONTS_API_KEY is not set');
}
// The key goes in a header, so that no log of the URL holds it
const response = await fetch(GOOGLE_FONTS_CATALOG_URL, {
  headers: { 'X-Goog-Api-Key': key },
});
if (!response.ok) {
  throw new Error(
    `Google Fonts answered ${response.status}: ${await response.text()}`,
  );
}
const catalog = normalizeGoogleFonts(await response.json());
if (catalog.families.length < MIN_FAMILIES) {
  throw new Error(
    `Google Fonts listed only ${catalog.families.length} families`,
  );
}
await mkdir(dirname(output), { recursive: true });
await writeFile(output, serializeFontCatalog(catalog));
console.log(`Wrote ${catalog.families.length} families to ${output}`);
