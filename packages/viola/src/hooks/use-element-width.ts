import { useLayoutEffect, useState } from 'react';

/** The element's border-box width, following its resizes; 0 without one. */
export function useElementWidth(element: HTMLElement | null): number {
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    if (!element) {
      setWidth(0);
      return;
    }
    const measure = () => setWidth(element.getBoundingClientRect().width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  return width;
}
