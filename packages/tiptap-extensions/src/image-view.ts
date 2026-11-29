import { DOMSerializer, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { NodeView } from '@tiptap/pm/view';

type ImageViewState = 'loading' | 'error';

// Shown in place of a broken image, so that the browser's own broken-image
// icon and alt text do not draw over the placeholder.
const BLANK =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/**
 * Shows an image as the schema renders it, its state in `data-image-view`
 * until it has loaded, so that the view can stand a placeholder in for it.
 * What is copied and saved stays the schema's: only the view changes.
 */
export class ImageView implements NodeView {
  readonly dom: HTMLElement;
  private readonly img: HTMLImageElement | null;

  constructor(node: ProseMirrorNode, document: Document) {
    const toDOM = node.type.spec.toDOM;
    const { dom } = DOMSerializer.renderSpec(
      document,
      toDOM ? toDOM(node) : ['img'],
    );
    this.dom = dom as HTMLElement;
    this.img = (
      this.dom.nodeName === 'IMG' ? this.dom : this.dom.querySelector('img')
    ) as HTMLImageElement | null;
    const { img } = this;
    if (!img) {
      return;
    }
    if (node.isBlock) {
      img.dataset.imageBlock = '';
    }
    // The load events of an image that has loaded already are still to come.
    if (!(img.complete && img.naturalWidth > 0)) {
      this.show('loading');
    }
    img.addEventListener('load', this.onLoad);
    img.addEventListener('error', this.onError);
  }

  private show(state: ImageViewState | null): void {
    if (!this.img) {
      return;
    }
    if (state) {
      this.img.dataset.imageView = state;
    } else {
      delete this.img.dataset.imageView;
    }
  }

  private readonly onLoad = (): void => {
    this.show(null);
  };

  private readonly onError = (): void => {
    this.stopListening();
    this.show('error');
    if (this.img) {
      this.img.srcset = BLANK;
    }
  };

  private stopListening(): void {
    this.img?.removeEventListener('load', this.onLoad);
    this.img?.removeEventListener('error', this.onError);
  }

  // What the view sets on the image is not content ProseMirror reads.
  ignoreMutation(): boolean {
    return true;
  }

  destroy(): void {
    this.stopListening();
  }
}
