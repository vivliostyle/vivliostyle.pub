import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import * as mupdf from 'mupdf';
import * as tar from 'tar';

import {
  type OfficialTheme,
  officialThemes,
} from '../src/stores/official-themes.ts';

const REGISTRY_URL = 'https://registry.npmjs.org';
// Cards show thumbnails up to about half this size, on 2x displays
const THUMBNAIL_LONG_EDGE = 640;
const THUMBNAIL_QUALITY = 80;

const root = fileURLToPath(new URL('..', import.meta.url));
const publicDir = path.join(root, 'public');

const run = promisify(execFile);

async function fetchOk(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url} answered ${response.status}`);
  }
  return response;
}

async function extractPackage(
  packageName: string,
  version: string,
  cwd: string,
) {
  const { dist } = (await (
    await fetchOk(`${REGISTRY_URL}/${packageName}/${version}`)
  ).json()) as { dist: { tarball: string; integrity: string } };
  const { tarball, integrity } = dist;
  const data = Buffer.from(await (await fetchOk(tarball)).arrayBuffer());
  const digest = createHash('sha512').update(data).digest('base64');
  if (integrity !== `sha512-${digest}`) {
    throw new Error(`Incorrect integrity of ${tarball}`);
  }
  await mkdir(cwd);
  const file = path.join(cwd, 'package.tgz');
  await writeFile(file, data);
  await tar.extract({ file, cwd, strip: 1 });
}

async function renderFirstPage(pdf: Uint8Array): Promise<Buffer> {
  const page = mupdf.Document.openDocument(pdf, 'application/pdf').loadPage(0);
  const [x0, y0, x1, y1] = page.getBounds();
  const longEdge = Math.max(x1 - x0, y1 - y0);
  // Drawn larger and scaled down, which keeps thin strokes of small text
  const scale = (THUMBNAIL_LONG_EDGE * 2) / longEdge;
  const image = await loadImage(
    page
      .toPixmap(mupdf.Matrix.scale(scale, scale), mupdf.ColorSpace.DeviceRGB)
      .asPNG(),
  );
  const canvas = createCanvas(
    Math.round(image.width / 2),
    Math.round(image.height / 2),
  );
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.encode('webp', THUMBNAIL_QUALITY);
}

async function renderThumbnail(packageName: string, theme: OfficialTheme) {
  const workDir = await mkdtemp(path.join(tmpdir(), 'official-theme-'));
  try {
    const [template] = theme.templates;
    if (template) {
      await extractPackage(
        packageName,
        theme.version,
        path.join(workDir, 'package'),
      );
    } else {
      await cp(
        path.join(root, 'templates/basic'),
        path.join(workDir, 'basic'),
        {
          recursive: true,
        },
      );
    }
    await run(
      'vivliostyle',
      [
        'create',
        'book',
        ...['--template', template ? `package/${template.path}` : 'basic'],
        ...['--theme', `${packageName}@${theme.version}`],
        ...['--title', theme.title],
        ...['--author', 'Vivliostyle'],
        ...['--language', 'en'],
        ...['--size', 'A5'],
        '--no-install-dependencies',
      ],
      { cwd: workDir },
    );
    const bookDir = path.join(workDir, 'book');
    await run('vivliostyle', ['build', '--output', 'book.pdf'], {
      cwd: bookDir,
    });
    const webp = await renderFirstPage(
      await readFile(path.join(bookDir, 'book.pdf')),
    );
    const output = path.join(publicDir, theme.thumbnail);
    await mkdir(path.dirname(output), { recursive: true });
    await writeFile(output, webp);
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

// Drawing depends on the browser and fonts of the machine, so thumbnails that
// exist are only drawn again for the packages named in the arguments
const requested = process.argv.slice(2);
const unknown = requested.filter((name) => !(name in officialThemes));
if (unknown.length > 0) {
  throw new Error(`Not in the catalog: ${unknown.join(', ')}`);
}
for (const [packageName, theme] of Object.entries(officialThemes)) {
  if (
    requested.length > 0
      ? !requested.includes(packageName)
      : existsSync(path.join(publicDir, theme.thumbnail))
  ) {
    continue;
  }
  console.log(`Drawing the thumbnail of ${packageName}@${theme.version}`);
  await renderThumbnail(packageName, theme);
}
