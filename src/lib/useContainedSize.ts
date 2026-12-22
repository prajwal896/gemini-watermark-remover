import { useEffect, useState, type RefObject } from 'react';

export interface ContainedSize {
  width: number;
  height: number;
}

/**
 * Computes the exact aspect-locked pixel dimensions for displaying a media frame
 * (image or video) inside a container with max height, ensuring zero letterboxing
 * so overlays (target box, split divider) align pixel-for-pixel with the media.
 */
export function useContainedSize(
  containerRef: RefObject<HTMLElement | null>,
  mediaWidth: number,
  mediaHeight: number,
  maxHeight: number,
  active = true,
): ContainedSize | null {
  const [size, setSize] = useState<ContainedSize | null>(null);

  useEffect(() => {
    if (!active || !mediaWidth || !mediaHeight) {
      setSize(null);
      return;
    }

    const compute = () => {
      const el = containerRef.current;
      if (!el) return;
      const style = window.getComputedStyle(el);
      const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
      const padY = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
      const availW = Math.max(1, el.clientWidth - padX);
      const availH = Math.max(1, maxHeight - padY);
      const scale = Math.min(availW / mediaWidth, availH / mediaHeight);
      const width = Math.max(1, Math.round(mediaWidth * scale));
      const height = Math.max(1, Math.round(mediaHeight * scale));
      setSize((prev) => (prev && prev.width === width && prev.height === height ? prev : { width, height }));
    };

    compute();

    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', compute);
      return () => window.removeEventListener('resize', compute);
    }

    const ro = new ResizeObserver(compute);
    ro.observe(el);
    window.addEventListener('resize', compute);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', compute);
    };
  }, [containerRef, mediaWidth, mediaHeight, maxHeight, active]);

  return size;
}
