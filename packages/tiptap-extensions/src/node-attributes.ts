import { DOMSerializer, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { type EditorState, Plugin, type PluginSpec } from '@tiptap/pm/state';
import type {
  EditorView,
  NodeView,
  NodeViewConstructor,
  ViewMutationRecord,
} from '@tiptap/pm/view';

export type DomAttributes = Readonly<Record<string, string>>;

/**
 * The attributes a plugin puts on the DOM of a node of one type. The view
 * keeps a node it did not render anew where the document has an equal one,
 * such as after the same content was loaded again; `shows` tells it the
 * node of the document it shows then.
 */
export type NodeAttributesOf = (
  node: ProseMirrorNode,
  view: EditorView,
  getPos: () => number | undefined,
  shows: (node: ProseMirrorNode) => void,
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

function sourcesOf(state: EditorState, type: string): Plugin[] {
  return state.plugins.filter((plugin) => sources.get(plugin)?.[type]);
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
    this.refresh();
  }

  private readonly shows = (node: ProseMirrorNode) => {
    this.node = node;
  };

  update(node: ProseMirrorNode): boolean {
    if (!node.sameMarkup(this.node)) {
      return false;
    }
    this.node = node;
    this.refresh();
    return true;
  }

  /** Puts on the attributes the plugins give the node now. */
  refresh(): void {
    const { state } = this.view;
    const type = this.node.type.name;
    const plugins = sourcesOf(state, type);
    let changed = false;
    for (const plugin of plugins) {
      const from = plugin.spec.state ? plugin.getState(state) : this.node;
      const given = this.given.get(plugin);
      if (given?.from === from) {
        continue;
      }
      const attributes =
        sources
          .get(plugin)
          ?.[type]?.(this.node, this.view, this.getPos, this.shows) ?? null;
      this.given.set(plugin, { from, attributes });
      changed = true;
    }
    if (changed || this.given.size !== plugins.length) {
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
            for (const nodeView of viewsOf.get(view) ?? []) {
              nodeView.refresh();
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

const AMBIGUOUS: DomAttributes = {};

/**
 * Attributes a plugin found for the nodes of a document, kept as its state
 * while transactions leave them as they are. A node that did not change is
 * the same object in later documents, so it is found again as that object.
 * The view keeps a node it did not render anew where the document has an
 * equal one, such as after the same content was loaded again, so a node is
 * found by what it is next. One that is in the document more than once, or
 * not there, is found by its position, in the view's document found anew
 * where that is another.
 */
export class FoundAttributes {
  private readonly byNode = new Map<ProseMirrorNode, DomAttributes>();
  private readonly byPos = new Map<number, FoundNode>();
  private byJson: Map<string, FoundNode | null> | null = null;

  constructor(
    readonly doc: ProseMirrorNode,
    private readonly found: readonly FoundNode[],
    private readonly findIn: (doc: ProseMirrorNode) => FoundAttributes,
  ) {
    for (const { node, pos, attributes } of found) {
      this.byNode.set(node, this.byNode.has(node) ? AMBIGUOUS : attributes);
      this.byPos.set(pos, { node, pos, attributes });
    }
  }

  get(
    node: ProseMirrorNode,
    view: EditorView,
    getPos: () => number | undefined,
    shows: (node: ProseMirrorNode) => void,
  ): DomAttributes | null {
    const own = this.byNode.get(node);
    if (own && own !== AMBIGUOUS) {
      return own;
    }
    const { doc } = view.state;
    let found = doc === this.doc && !own ? this.equalTo(node) : null;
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
