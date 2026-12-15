import { invariant } from 'outvariant';
import { proxy, subscribe } from 'valtio';

import { type AwaiterOptions, awaiter } from '../libs/awaiter';
import { account } from './proxies/account';
import { extensions } from './proxies/extension';
import { draftProjectId, projects } from './proxies/project';
import { sandboxes } from './proxies/sandbox';
import { session } from './proxies/session';
import { ui } from './proxies/ui';

export {
  account as $account,
  extensions as $extensions,
  projects as $projects,
  sandboxes as $sandboxes,
  session as $session,
  ui as $ui,
};

function createProxyGetter<S extends unknown[], T>(
  dependencies: S,
  getter: (...args: S) => T,
  message: string,
) {
  const proxied = proxy({
    _dependencies: dependencies,
    value() {
      return getter(...this._dependencies);
    },
    valueOrThrow() {
      const value = this.value();
      invariant(value, message);
      return value;
    },
    // Subscribing to `this` reaches the root proxies through `_dependencies`.
    awaiter(options?: AwaiterOptions) {
      return awaiter({
        subscribe: (onChange) => subscribe(this, onChange),
        getter: () => this.value(),
        name: message,
        ...options,
      });
    },
  });

  return proxied as Omit<typeof proxied, '_dependencies'>;
}

export const $project = createProxyGetter(
  [projects],
  (projects) =>
    projects.currentProjectId && projects.value[projects.currentProjectId],
  '$project is not available',
);

export const $draftProject = createProxyGetter(
  [projects],
  (projects) => projects.value[draftProjectId],
  '$draftProject is not available',
);

export const $content = createProxyGetter(
  [$project],
  (project) => project.value()?.content,
  '$content is not available',
);

export const $sandbox = createProxyGetter(
  [$project],
  (project) => project.value()?.sandbox,
  '$sandbox is not available',
);

export const $cli = createProxyGetter(
  [$sandbox],
  (sandbox) => sandbox.value()?.cli,
  '$cli is not available',
);

export const $theme = createProxyGetter(
  [$project],
  (project) => project.value()?.theme,
  '$theme is not available',
);
