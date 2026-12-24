import { invariant } from 'outvariant';

import { type OfficialTemplateId, officialTemplates } from '../catalog';
import type { RemoteCli } from '../proxies/cli';

/** A template inside the npm package of a theme. */
export interface ThemeTemplate {
  packageName: string;
  /** The exact version whose tarball the template is taken from. */
  version: string;
  /** The directory of the template in the package, e.g. `./templates/default`. */
  path: string;
}

// Outside `/workdir`, which `setupTemplate` empties before it reads the template
const THEME_TEMPLATE_DIR = '/tmp/theme-template';

/**
 * Runs `callback` with a template source for `vivliostyle create`. The files
 * of a theme's template are in the worker's file system only meanwhile.
 */
export async function withTemplateSource<T>(
  { template, cli }: { template: string | ThemeTemplate; cli: RemoteCli },
  callback: (source: string) => Promise<T>,
): Promise<T> {
  if (typeof template === 'string') {
    const official = officialTemplates[template as OfficialTemplateId];
    invariant(official, 'Template not found: %s', template);
    return await callback(official.source);
  }
  const { fetchPackageDirectory } = await import('@v/theme-registry');
  const files = await fetchPackageDirectory({
    packageName: template.packageName,
    version: template.version,
    directory: template.path,
  });
  const clean = () =>
    cli.rm(THEME_TEMPLATE_DIR, { recursive: true, force: true });
  await clean();
  try {
    await cli.fromJSON(files, THEME_TEMPLATE_DIR);
    return await callback(THEME_TEMPLATE_DIR);
  } finally {
    await clean();
  }
}
