import { type TarLocalFile, untar } from '@andrewbranch/untar.js';
import { Gunzip } from 'fflate';
import { invariant } from 'outvariant';
import { satisfies as semverSatisfies } from 'semver';

import { locateDefaultThemeFile, normalizePath } from './css-bundler';
import { npa } from './npm-package-arg';
import {
  contentCache,
  fileMap,
  metadataCache,
  mountPackageContent,
  type RegistryUrl,
} from './store';
import type { IdealTree, PackageJson, PackageMetadata } from './type';
import { validate as validatePackageName } from './validate-npm-package-name';

export { bundleCss } from './css-bundler';

export function isValidPackageName(name: string): boolean {
  return validatePackageName(name).validForNewPackages;
}

export function isPackageInstalled(packageName: string): boolean {
  return fileMap.has(`node_modules/${packageName}/package.json`);
}

const registryOrigin = 'https://registry.npmjs.org';

export function parseSpecifier(specifier: string) {
  const { name, type, fetchSpec } = npa(specifier);
  if (
    !name ||
    !fetchSpec ||
    (type !== 'range' && type !== 'version' && type !== 'tag')
  ) {
    throw new Error(`Unsupported specifier: ${specifier}`);
  }
  return { name, type, fetchSpec };
}

export async function fetchPackageMetadata(packageName: string) {
  const cached = metadataCache.get(packageName);
  if (cached) {
    return cached;
  }
  const response = await fetch(`${registryOrigin}/${packageName}`);
  if (!response.ok) {
    throw new Error(`Failed to fetch npm metadata: ${packageName}`);
  }
  const metadata = (await response.json()) as PackageMetadata;
  metadataCache.set(packageName, metadata);
  return metadata;
}

async function fetchTarball(
  pkg: Pick<PackageJson, 'name'> & { dist: NonNullable<PackageJson['dist']> },
): Promise<TarLocalFile[]> {
  const tarballUrl = pkg.dist.tarball as RegistryUrl;
  const cached = contentCache.get(tarballUrl);
  if (cached) {
    return cached;
  }
  const response = await fetch(tarballUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch the tarball of package ${pkg.name}`);
  }
  const tarball = await response.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-1', tarball);
  const hash = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  if (hash !== pkg.dist.shasum) {
    throw new Error(`Incorrect shasum for package ${pkg.name}`);
  }
  // https://github.com/101arrowz/fflate/issues/207
  let unzipped: Uint8Array | undefined;
  new Gunzip((chunk) => {
    unzipped = chunk;
  }).push(new Uint8Array(tarball), true);
  invariant(unzipped, `Failed to unzip tarball for package ${pkg.name}`);
  const files = untar(unzipped as unknown as ArrayBuffer).map((file) => ({
    ...file,
    name: file.name.replace(/^package\//, ''),
  }));
  contentCache.set(tarballUrl, files);
  return files;
}

/**
 * The files under `directory` of one published version, by their paths in it.
 * They are not mounted: the version asked for may differ from the one that is
 * installed as a theme.
 */
export async function fetchPackageDirectory({
  packageName,
  version,
  directory,
}: {
  packageName: string;
  version: string;
  directory: string;
}): Promise<Record<string, Uint8Array>> {
  const { versions } = await fetchPackageMetadata(packageName);
  const pkg = versions[version];
  if (!pkg?.dist) {
    throw new Error(`Cannot find package ${packageName}@${version}`);
  }
  const root = normalizePath(directory);
  if (root === undefined) {
    throw new Error(
      `The path ${directory} escapes the package directory: ${packageName}`,
    );
  }
  const prefix = root && `${root}/`;
  const files = Object.fromEntries(
    (await fetchTarball({ name: pkg.name, dist: pkg.dist }))
      .filter(({ name }) => name.startsWith(prefix))
      .map(({ name, fileData }) => [name.slice(prefix.length), fileData]),
  );
  if (Object.keys(files).length === 0) {
    throw new Error(
      `The package ${packageName}@${version} has no files in ${directory}`,
    );
  }
  return files;
}

export async function fetchPackageContent(
  idealTree: IdealTree,
): Promise<Map<string, Uint8Array>> {
  const normalize = (
    tree: IdealTree,
    p = '',
  ): [string, Omit<PackageJson, 'dependencies'>][] =>
    Object.values(tree).flatMap((pkg) => {
      const pkgPath = [p, 'node_modules', pkg.name].filter(Boolean).join('/');
      return [[pkgPath, pkg] as const, ...normalize(pkg.dependencies, pkgPath)];
    });
  return (
    await Promise.all(
      normalize(idealTree).map(async ([pkgPath, pkg]) => {
        if (!pkg.dist) {
          return [];
        }
        const tarballUrl = pkg.dist.tarball as RegistryUrl;
        const data = await fetchTarball({ name: pkg.name, dist: pkg.dist });

        // A cached tarball may have been mounted at another path, or another
        // version may occupy this one, so the mount is refreshed every time.
        mountPackageContent(pkgPath, tarballUrl, data);
        return data.map((file) => ({
          ...file,
          name: [pkgPath, file.name].join('/'),
        }));
      }),
    )
  )
    .flat()
    .reduce((map, { name, fileData }) => {
      map.set(name, fileData);
      return map;
    }, new Map<string, Uint8Array>());
}

export async function buildTreeFromRegistry(
  specifier: string,
): Promise<IdealTree> {
  async function build(
    specifier: string,
    isRoot = false,
  ): Promise<IdealTree[string]> {
    const { name, type, fetchSpec } = parseSpecifier(specifier);
    const { versions, 'dist-tags': distTags } =
      await fetchPackageMetadata(name);
    const pkg =
      type === 'tag'
        ? versions[distTags[fetchSpec]]
        : fetchSpec === '*'
          ? versions[distTags.latest]
          : Object.entries(versions).findLast(([v]) =>
              semverSatisfies(v, fetchSpec),
            )?.[1];
    if (!pkg) {
      throw new Error(`Cannot find package ${name}@${fetchSpec}`);
    }
    if (isRoot) {
      // Ensure the package is a Vivliostyle theme package
      locateDefaultThemeFile({ packageJson: pkg });
    }
    return {
      ...pkg,
      dependencies: Object.fromEntries(
        await Promise.all(
          Object.entries(pkg.dependencies ?? {}).map(
            async ([name, version]) => [
              name,
              await build(`${name}@${version}`),
            ],
          ),
        ),
      ),
    };
  }

  const { name: packageName } = parseSpecifier(specifier);
  const rootTree: IdealTree = {
    [packageName]: await build(specifier, true),
  };
  const flattenTree = _flattenTree(rootTree);
  return flattenTree;
}

function _flattenTree(tree: IdealTree): IdealTree {
  const flatten = (tree: IdealTree, rootTree: IdealTree) => {
    const hoisted: IdealTree[string][] = [];
    for (const pkg of Object.values(tree)) {
      if (!(pkg.name in rootTree)) {
        rootTree[pkg.name] = pkg;
        delete tree[pkg.name];
        hoisted.push(pkg);
      } else {
        const { dependencies } = pkg;
        const newDeps: IdealTree = {};
        pkg.dependencies = newDeps;
        flatten(dependencies, newDeps);
      }
    }
    for (const pkg of hoisted) {
      flatten(pkg.dependencies ?? {}, rootTree);
    }
    return rootTree;
  };
  return flatten(tree, {});
}
