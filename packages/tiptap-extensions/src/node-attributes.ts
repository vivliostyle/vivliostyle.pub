import { DOMSerializer, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { type EditorState, Plugin, type PluginSpec } from '@tiptap/pm/state';
import type {
  EditorView,
  NodeView,
  NodeViewConstructor,
  ViewMutationRecord,
} from '@tiptap/pm/view';

export type DomAttributes = Readonly<Record<string, string>>;

/** A range of positions in the document. */
export interface Range {
  from: number;
  to: number;
}

/**
 * The attributes a plugin puts on the DOM of a node of one type. The view
 * keeps what it rendered of a node for an equal one, without telling the
 * node view, so outside `update` the node may be another node equal to the
 * one shown, only where the top-level nodes in `changed` are; `shows` tells
 * the view the node of the document it shows then.
 */
export type NodeAttributesOf = (
  node: ProseMirrorNode,
  view: EditorView,
  getPos: () => number | undefined,
  shows: (node: ProseMirrorNode) => void,
  changed: Range | null,
) => DomAttributes | null;

export interface NodeAttributesSpec<State> extends PluginSpec<State> {
  /**
   * By node type, the attributes the plugin puts on nodes. A plugin with a
   * state gives the same attributes to a node as long as its state stays
   * the same object, whatever the node changes to; one without depends on
   * the node alone.
   */
  nodeAttributes: Readonly<Record<string, NodeAttributesOf>>;
}

const sources = new WeakMap<
  Plugin,
  Readonly<Record<string, NodeAttributesOf>>
>();
const viewsOf = new WeakMap<EditorView, Set<AttributedNodeView>>();

const sourcesByType = new WeakMap<
  readonly Plugin[],
  Map<string, readonly Plugin[]>
>();

function sourcesOf(state: EditorState, type: string): readonly Plugin[] {
  let byType = sourcesByType.get(state.plugins);
  if (!byType) {
    byType = new Map();
    sourcesByType.set(state.plugins, byType);
  }
  let found = byType.get(type);
  if (!found) {
    found = state.plugins.filter((plugin) => sources.get(plugin)?.[type]);
    byType.set(type, found);
  }
  return found;
}

/**
 * Where the top-level nodes of `after` are not those of `before` at the
 * same place counted from either end. The view renders the nodes outside
 * it with what it rendered of them.
 */
function changedRange(before: ProseMirrorNode, after: ProseMirrorNode): Range {
  let start = 0;
  let from = 0;
  const shorter = Math.min(before.childCount, after.childCount);
  while (start < shorter && before.child(start) === after.child(start)) {
    from += after.child(start).nodeSize;
    start++;
  }
  let endBefore = before.childCount;
  let endAfter = after.childCount;
  let to = after.content.size;
  while (
    endAfter > start &&
    endBefore > start &&
    before.child(endBefore - 1) === after.child(endAfter - 1)
  ) {
    endBefore--;
    endAfter--;
    to -= after.child(endAfter).nodeSize;
  }
  return { from, to };
}

const createView: NodeViewConstructor = (node, view, getPos) =>
  new AttributedNodeView(node, view, getPos);

/**
 * Renders a node as its schema does, with the attributes the plugins of
 * `nodeAttributesPlugin` give it. Unlike node decorations, the attributes
 * cost the view nothing at the nodes it does not render: a node decoration
 * on a top-level node is looked through for every other top-level node at
 * each update, and mapped by looking for its node among all of them.
 */
class AttributedNodeView implements NodeView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement | null;
  private node: ProseMirrorNode;
  private readonly base: Map<string, string>;
  private readonly given = new Map<
    Plugin,
    { from: unknown; attributes: DomAttributes | null }
  >();
  private applied = new Map<string, string>();

  constructor(
    node: ProseMirrorNode,
    private readonly view: EditorView,
    private readonly getPos: () => number | undefined,
  ) {
    const spec = node.type.spec.toDOM?.(node);
    if (!spec) {
      throw new Error(`${node.type.name} has no DOM to put attributes on`);
    }
    const rendered = DOMSerializer.renderSpec(view.dom.ownerDocument, spec);
    if (!(rendered.dom instanceof HTMLElement)) {
      throw new Error(`${node.type.name} renders no element`);
    }
    this.dom = rendered.dom;
    this.contentDOM = (rendered.contentDOM as HTMLElement | undefined) ?? null;
    this.node = node;
    this.base = new Map(
      [...this.dom.attributes].map((it) => [it.name, it.value]),
    );
    let views = viewsOf.get(view);
    if (!views) {
      views = new Set();
      viewsOf.set(view, views);
    }
    views.add(this);
    this.refresh(null);
  }

  private readonly shows = (node: ProseMirrorNode) => {
    this.node = node;
  };

  update(node: ProseMirrorNode): boolean {
    if (!node.sameMarkup(this.node)) {
      return false;
    }
    this.node = node;
    this.refresh(null);
    return true;
  }

  /** Puts on the attributes the plugins give the node now. */
  refresh(changed: Range | null): void {
    const { state } = this.view;
    const type = this.node.type.name;
    const plugins = sourcesOf(state, type);
    let given = false;
    for (const plugin of plugins) {
      const from = plugin.spec.state ? plugin.getState(state) : this.node;
      if (this.given.get(plugin)?.from === from) {
        continue;
      }
      const attributes =
        sources
          .get(plugin)
          ?.[type]?.(this.node, this.view, this.getPos, this.shows, changed) ??
        null;
      this.given.set(plugin, { from, attributes });
      given = true;
    }
    if (given || this.given.size !== plugins.length) {
      for (const plugin of this.given.keys()) {
        if (!plugins.includes(plugin)) {
          this.given.delete(plugin);
        }
      }
      this.apply();
    }
  }

  private apply(): void {
    const wanted = new Map<string, string>();
    const classes: string[] = [];
    for (const { attributes } of this.given.values()) {
      for (const [name, value] of Object.entries(attributes ?? {})) {
        if (name === 'class') {
          classes.push(value);
        } else {
          wanted.set(name, value);
        }
      }
    }
    const added = new Set(classes.join(' ').split(/\s+/).filter(Boolean));
    const own = new Set((this.base.get('class') ?? '').split(/\s+/));
    for (const name of (this.applied.get('class') ?? '').split(/\s+/)) {
      if (name && !added.has(name) && !own.has(name)) {
        this.dom.classList.remove(name);
      }
    }
    for (const name of added) {
      this.dom.classList.add(name);
    }
    if (this.dom.classList.length === 0) {
      this.dom.removeAttribute('class');
    }
    for (const name of this.applied.keys()) {
      if (name !== 'class' && !wanted.has(name)) {
        const base = this.base.get(name);
        if (base === undefined) {
          this.dom.removeAttribute(name);
        } else {
          this.dom.setAttribute(name, base);
        }
      }
    }
    for (const [name, value] of wanted) {
      if (this.dom.getAttribute(name) !== value) {
        this.dom.setAttribute(name, value);
      }
    }
    wanted.set('class', [...added].join(' '));
    this.applied = wanted;
  }

  // The view would read the attributes put on after it rendered the node as
  // a change of the document.
  ignoreMutation(mutation: ViewMutationRecord): boolean {
    if (mutation.type === 'selection') {
      return false;
    }
    if (!this.contentDOM) {
      return true;
    }
    return mutation.type === 'attributes' && mutation.target === this.dom;
  }

  destroy(): void {
    viewsOf.get(this.view)?.delete(this);
  }
}

/**
 * A plugin that puts attributes on the DOM of nodes, as a node decoration
 * would, by rendering them with a node view. The node types must have no
 * node view of their own.
 */
export function nodeAttributesPlugin<State>(
  spec: NodeAttributesSpec<State>,
): Plugin<State> {
  const { nodeAttributes, ...rest } = spec;
  const types = Object.keys(nodeAttributes);
  const plugin: Plugin<State> = new Plugin<State>({
    ...rest,
    props: {
      ...rest.props,
      nodeViews: {
        ...rest.props?.nodeViews,
        ...Object.fromEntries(types.map((type) => [type, createView])),
      },
    },
    // Nodes that did not change are not rendered again, so they get what
    // the state gives them now from here.
    view: (view) => {
      const own = rest.view?.(view);
      return {
        update(view, prevState) {
          own?.update?.(view, prevState);
          if (
            rest.state &&
            plugin.getState(view.state) !== plugin.getState(prevState)
          ) {
            const changed = changedRange(prevState.doc, view.state.doc);
            for (const nodeView of viewsOf.get(view) ?? []) {
              nodeView.refresh(changed);
            }
          }
        },
        destroy() {
          own?.destroy?.();
        },
      };
    },
  });
  sources.set(plugin, nodeAttributes);
  return plugin;
}

/** A node found to have attributes, where it is. */
export interface FoundNode {
  node: ProseMirrorNode;
  pos: number;
  attributes: DomAttributes;
}

/**
 * Attributes a plugin found for the nodes of a document, kept as its state
 * while transactions leave them as they are. A node that did not change is
 * the same object in later documents, so it is found again as that object.
 * Where the node may be another equal one that the view shows, it is found
 * as the only node equal to it, and failing that by its position, in the
 * view's document found anew where that is another.
 */
export class FoundAttributes {
  // Null where the same node is in the document more than once.
  private readonly byNode = new Map<ProseMirrorNode, FoundNode | null>();
  private readonly byPos = new Map<number, FoundNode>();
  private byJson: Map<string, FoundNode | null> | null = null;

  constructor(
    readonly doc: ProseMirrorNode,
    private readonly found: readonly FoundNode[],
    private readonly findIn: (doc: ProseMirrorNode) => FoundAttributes,
  ) {
    for (const it of found) {
      this.byNode.set(it.node, this.byNode.has(it.node) ? null : it);
      this.byPos.set(it.pos, it);
    }
  }

  get(
    node: ProseMirrorNode,
    view: EditorView,
    getPos: () => number | undefined,
    shows: (node: ProseMirrorNode) => void,
    changed: Range | null,
  ): DomAttributes | null {
    const { doc } = view.state;
    if (changed && doc !== this.doc) {
      return this.findIn(doc).get(node, view, getPos, shows, changed);
    }
    const own = this.byNode.get(node);
    if (own && !(changed && changed.from <= own.pos && own.pos < changed.to)) {
      return own.attributes;
    }
    let found = doc === this.doc ? this.equalTo(node) : null;
    if (!found) {
      const pos = getPos();
      const where = doc === this.doc ? this : this.findIn(doc);
      found = pos === undefined ? null : (where.byPos.get(pos) ?? null);
    }
    if (found && found.node !== node) {
      shows(found.node);
    }
    return found?.attributes ?? null;
  }

  /** The node of the document equal to `node`, where only one is. */
  private equalTo(node: ProseMirrorNode): FoundNode | null {
    if (!this.byJson) {
      this.byJson = new Map();
      for (const found of this.found) {
        const key = JSON.stringify(found.node.toJSON());
        this.byJson.set(key, this.byJson.has(key) ? null : found);
      }
    }
    return this.byJson.get(JSON.stringify(node.toJSON())) ?? null;
  }
}

/**
 * Finds attributes with `find`, once for each document. The view may look
 * for nodes in a document the plugin's state was not found in.
 */
export function attributesFinder(
  find: (doc: ProseMirrorNode) => readonly FoundNode[],
): (doc: ProseMirrorNode) => FoundAttributes {
  const cache = new WeakMap<ProseMirrorNode, FoundAttributes>();
  const findIn = (doc: ProseMirrorNode): FoundAttributes => {
    let found = cache.get(doc);
    if (!found) {
      found = new FoundAttributes(doc, find(doc), findIn);
      cache.set(doc, found);
    }
    return found;
  };
  return findIn;
}
