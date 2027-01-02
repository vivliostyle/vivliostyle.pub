// @vitest-environment happy-dom
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { proxy } from 'valtio';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Pane } from './pane.new-project';

const { useMoleculeMock } = vi.hoisted(() => ({
  useMoleculeMock: vi.fn(),
}));

vi.mock('bunshi/react', () => ({
  ScopeProvider: ({ children }: { children: ReactNode }) => children,
  useMolecule: useMoleculeMock,
}));
vi.mock('./new-project/store', () => ({
  NewProjectPaneScope: Symbol(),
  TemplateStoreMolecule: Symbol(),
}));
vi.mock('./new-project/template-select-form', () => ({
  TemplateSelectForm: () => null,
}));
vi.mock('./new-project/project-detail-form', () => ({
  ProjectDetailForm: () => 'Project details',
}));
vi.mock('./util', () => ({
  createPane: (definition: unknown) => definition,
  PaneContainer: ({ children }: { children: ReactNode }) => children,
  ScrollOverflow: ({ children }: { children: ReactNode }) => children,
}));

describe('new project pane', () => {
  let container: HTMLDivElement;
  let root: Root;
  const templateStoreProxy = proxy({
    selected: undefined as string | undefined,
    selectTemplate(value: string) {
      this.selected = value;
      return Promise.resolve();
    },
  });

  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    templateStoreProxy.selected = undefined;
    useMoleculeMock.mockReturnValue({ templateStoreProxy });
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(() => root.unmount());
    container.remove();
    vi.clearAllMocks();
  });

  it('initially selects the blank template when requested', async () => {
    await act(() =>
      root.render(createElement(Pane.content, { initialTemplate: 'blank' })),
    );

    expect(templateStoreProxy.selected).toBe('blank');
    expect(container.textContent).toContain('Project details');
  });

  it('defaults to the basic template', async () => {
    await act(() => root.render(createElement(Pane.content, {})));

    expect(templateStoreProxy.selected).toBe('basic');
  });
});
