import { type RefObject, useLayoutEffect, useState } from 'react';

export interface VirtualRows {
  /** The rows to render: those in view and `overscan` more on each side. */
  start: number;
  end: number;
  /** The rows in view, at least partly. */
  visibleStart: number;
  visibleEnd: number;
  totalHeight: number;
}

/**
 * Which rows of a list of rows of one height, laid out from the top of the
 * element `scrollRef` scrolls, are in view.
 */
export function useVirtualRows(
  scrollRef: RefObject<HTMLElement | null>,
  count: number,
  rowHeight: number,
  overscan = 4,
): VirtualRows {
  const [viewport, setViewport] = useState({ top: 0, height: 0 });

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) {
      return;
    }
    const update = () => {
      const top = element.scrollTop;
      const height = element.clientHeight;
      setViewport((prev) =>
        prev.top === top && prev.height === height ? prev : { top, height },
      );
    };
    update();
    element.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => {
      element.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, [scrollRef]);

  const visibleStart = Math.min(count, Math.floor(viewport.top / rowHeight));
  const visibleEnd = Math.min(
    count,
    Math.ceil((viewport.top + viewport.height) / rowHeight),
  );
  return {
    start: Math.max(0, visibleStart - overscan),
    end: Math.min(count, visibleEnd + overscan),
    visibleStart,
    visibleEnd,
    totalHeight: count * rowHeight,
  };
}
