import './stubs/install-symbol-dispose';
import './stubs/install-process-global';
import path from 'node:path';
import type stream from 'node:stream';
import { toTreeSync } from '@jsonjoy.com/fs-print';
import {
  fromBinarySnapshot as _fromBinarySnapshot,
  toBinarySnapshot as _toBinarySnapshot,
  type AsyncSnapshotOptions,
  type SnapshotNode,
  toSnapshotSync,
} from '@jsonjoy.com/fs-snapshot';
import {
  createVitePlugin,
  build as vivliostyleBuild,
  create as vivliostyleCreate,
} from '@vivliostyle/cli';
import type { VivliostyleInlineConfig } from '@vivliostyle/cli/schema';
import connect from 'connect';
import { type Zippable, type ZippableFile, zipSync } from 'fflate';
import { fs, vol } from 'memfs';
import type { MockResponse, RequestMethod } from 'node-mocks-http';
import { transform } from 'rolldown/experimental';
import { createServer, type HotPayload, type ViteDevServer } from 'vite';

import { createMocks } from './http';
import { vsCustomHmrPlugin } from './vite-plugin';
import { restoreBundledNodeModules } from './volume';

const commonHeaders = {
  'cache-control': 'no-store',
  'cross-origin-embedder-policy': 'require-corp',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'cross-origin',
};

// Read by the preview stage (`@v/viewer`), which reloads in place; no Vite
// client ever connects to this server.
const hmrChannel = new BroadcastChannel('@v:cli-bundle:vite-hmr');
function sendHotPayload(payload: HotPayload) {
  hmrChannel.postMessage(payload);
}

let server: ViteDevServer | undefined;
let setupServerPromise: Promise<void> | undefined;

// Memoized: callers race (preview pane, print tab, EPUB/WebPub exports), and a
// second createServer would orphan the first instance's middleware stack.
export function setupServer() {
  setupServerPromise ??= doSetupServer().catch((error) => {
    setupServerPromise = undefined;
    throw error;
  });
  return setupServerPromise;
}

async function doSetupServer() {
  // The @rolldown/browser WASI binding finishes its top-level await
  // (`init_rolldown_binding_wasi_browser`) when the napi instance exists,
  // but the WASI Worker (`/_cli/rolldown-wasi-worker.js`) is spawned
  // lazily on the first `pthread_create` from WASM and is still loading
  // when control returns. If the dev server starts accepting requests
  // before that worker is ready, the first sync transform call (vite's
  // CSS pipeline driving `builtin:oxc-runtime`) blocks on `Atomics.wait`
  // against an unnotified SharedArrayBuffer and our `serve()` calls
  // eventually time out to a 500.
  //
  // Driving any *async* napi API through rolldown forces the same
  // pthread spawn but doesn't park the JS thread, so the spawn / load
  // / first-`loaded` round-trip can complete and the returned promise
  // settles only after the worker is fully usable. A throwaway transform
  // is the smallest such call.
  await transform('warmup.js', '');
  server = await createServer({
    root: '/workdir',
    appType: 'custom',
    server: {
      middlewareMode: true,
      allowedHosts: true,
      watch: {
        // The CLI writes its outputs (manuscript HTML, the manifest) into its
        // workspace as it serves them. Seen by the watcher, each write makes
        // Vite or the CLI ask the preview to reload once more.
        ignored: ['**/.vivliostyle/**'],
      },
    },
    plugins: [
      createVitePlugin({
        cwd: '/workdir',
        logLevel: 'info',
      }),
      vsCustomHmrPlugin({
        sendHotPayload,
      }),
    ],
  });
}

export async function teardownServer() {
  setupServerPromise = undefined;
  await server?.close();
  server = undefined;
}

function zipDirectory(pwd: string) {
  const out = toSnapshotSync({ fs, path: pwd });
  function toZippable(
    snapshot: typeof out,
    path = '.',
  ): ZippableFile | undefined {
    if (!snapshot) {
      return;
    }
    switch (snapshot[0]) {
      case 0 /* Folder */:
        {
          const [, , entries] = snapshot;
          return Object.fromEntries(
            Object.entries(entries).flatMap(([name, entry]) => {
              if (
                path === '.' &&
                (name.startsWith('.') || name === 'node_modules')
              ) {
                return [];
              }
              const value = toZippable(
                entry,
                [path, name].filter(Boolean).join('/'),
              );
              return value ? [[name, value]] : [];
            }),
          );
        }
      case 1 /* File */:
        {
          const [, , data] = snapshot;
          return data;
        }
    }
  }
  const files = toZippable(out);
  if (!files) {
    throw new Error(`Failed to create zip: ${pwd}`);
  }
  const zip = zipSync(files as Zippable);
  return zip;
}

export async function serve(
  ...[request, init]: ConstructorParameters<typeof Request>
) {
  const url = request as Exclude<RequestInfo, Request>;
  const headers = init?.headers as Exclude<HeadersInit, Headers>;
  const method = init?.method;
  // TODO: Handle body
  // const body = init?.body as Extract<BodyInit, string | ArrayBuffer>;

  return await new Promise<ConstructorParameters<typeof Response>>(
    (resolve, reject) => {
      if (!server) {
        throw new Error('Server is not ready');
      }
      const { req, res } = createMocks({
        url: new URL(url).pathname,
        headers: Array.isArray(headers) ? Object.fromEntries(headers) : headers,
        method: method as RequestMethod,
        // body, // TODO
      });
      res.on('end', () => {
        const response: MockResponse<Response> = res;
        const buffer = response._getBuffer();
        const body = buffer.length ? buffer : response._getData();
        resolve([
          body,
          {
            headers: {
              ...(response._getHeaders() as Record<string, string>),
              ...commonHeaders,
            },
            status: response._getStatusCode(),
            statusText: response._getStatusMessage(),
          },
        ]);
      });
      connect()
        .use(server.middlewares)
        .handle(req, res, (err: unknown) => {
          if (err) {
            return reject(err);
          }
          resolve([
            null,
            {
              headers: { ...commonHeaders },
              status: 404,
              statusText: 'Not Found',
            },
          ]);
        });
    },
  );
}

export async function buildEpub() {
  await setupServer();
  await vivliostyleBuild({
    cwd: '/workdir',
    logLevel: 'info',
    output: '/out/dist.epub',
    disableServerStartup: true,
  });
  return fs.readFileSync('/out/dist.epub') as Uint8Array;
}

export async function buildWebPub() {
  await setupServer();
  await vivliostyleBuild({
    cwd: '/workdir',
    logLevel: 'info',
    output: '/out/dist',
    disableServerStartup: true,
  });
  return zipDirectory('/out/dist');
}

export async function exportProjectZip() {
  return zipDirectory('/workdir');
}

export async function setupTemplate(options: VivliostyleInlineConfig) {
  fs.rmSync('/workdir', { recursive: true, force: true });
  fs.mkdirSync('/workdir', { recursive: true });
  await vivliostyleCreate({
    ...options,
    logger: {
      info: (message) => {
        console.log(`INFO: ${message}`);
      },
      warn: (message) => {
        console.warn(`WARN: ${message}`);
      },
      error: (message) => {
        console.warn(`ERROR: ${message}`);
      },
    },
    stdout: {
      write: () => true,
    } as unknown as stream.Writable,
    cwd: '/workdir',
    logLevel: 'debug',
    projectPath: '.',
    installDependencies: false,
  });
  restoreBundledNodeModules();
}

export type CborUint8Array<T> = Uint8Array & {
  __BRAND__: 'cbor';
  __TYPE__: T;
};

export const fromBinarySnapshot = (
  uint8: Uint8Array,
  options: Omit<AsyncSnapshotOptions, 'fs'>,
) =>
  _fromBinarySnapshot(uint8 as CborUint8Array<SnapshotNode>, {
    ...options,
    fs: fs.promises,
  });

export const toBinarySnapshot = (options: Omit<AsyncSnapshotOptions, 'fs'>) =>
  _toBinarySnapshot({
    ...options,
    fs: fs.promises,
  }) as Promise<Uint8Array>;

export const read = (
  ...args: Parameters<typeof fs.promises.readFile>
): Promise<string | Buffer> =>
  fs.promises.readFile(...args) as Promise<string | Buffer>;
export const write = (...args: Parameters<typeof fs.promises.writeFile>) =>
  fs.promises.writeFile(...args);
export const rm = (...args: Parameters<typeof fs.promises.rm>) =>
  fs.promises.rm(...args);
export const fromJSON = async (
  json: { [key: string]: string | Uint8Array | null },
  cwd: string,
) => {
  for (const filename in json) {
    const data = json[filename];
    const fullPath = path.resolve(cwd, filename);
    if (data !== null) {
      const dir = path.dirname(fullPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(fullPath, data);
    } else {
      fs.rmSync(fullPath, { force: true, recursive: true });
    }
  }
};
export const toJSON = (...args: Parameters<typeof vol.toJSON>) =>
  vol.toJSON(...args);

export const printTree = () => {
  console.log(toTreeSync(fs));
};
