import type React from 'react';
import { useLayoutEffect, useRef } from 'react';

import { ImageOff, Loader2 } from '@v/ui/icon';

const SVG_NS = 'http://www.w3.org/2000/svg';
const ICON_COLOR = '#888';

function cssUrl(svg: SVGSVGElement): string {
  const markup = new XMLSerializer().serializeToString(svg);
  return `url("data:image/svg+xml,${encodeURIComponent(markup)}")`;
}

// The app spins the icon with `animate-spin`, which cannot reach into an
// image: the image has to run the rotation itself.
function spinning(svg: SVGSVGElement): SVGSVGElement {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const group = copy.ownerDocument.createElementNS(SVG_NS, 'g');
  group.append(...copy.childNodes);
  const rotate = copy.ownerDocument.createElementNS(SVG_NS, 'animateTransform');
  for (const [name, value] of Object.entries({
    attributeName: 'transform',
    type: 'rotate',
    from: '0 12 12',
    to: '360 12 12',
    dur: '1s',
    repeatCount: 'indefinite',
  })) {
    rotate.setAttribute(name, value);
  }
  group.append(rotate);
  copy.append(group);
  return copy;
}

/**
 * Gives the editor's CSS the icons of an image's placeholder. The placeholder
 * is the image element itself, so the CSS draws them as its background.
 */
export function ImagePlaceholderIcons({ children }: React.PropsWithChildren) {
  const rootRef = useRef<HTMLDivElement>(null);
  const iconsRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const [loading, error] = iconsRef.current?.querySelectorAll('svg') ?? [];
    if (!root || !loading || !error) {
      return;
    }
    root.style.setProperty(
      '--content-editor-image-loading',
      cssUrl(spinning(loading)),
    );
    root.style.setProperty('--content-editor-image-error', cssUrl(error));
  }, []);

  return (
    <div ref={rootRef} style={{ display: 'contents' }}>
      <span ref={iconsRef} hidden>
        <Loader2 color={ICON_COLOR} />
        <ImageOff color={ICON_COLOR} />
      </span>
      {children}
    </div>
  );
}
