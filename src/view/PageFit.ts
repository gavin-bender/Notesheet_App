export interface PageFitResult {
  scale: number;
  height: number;
}

/** Find the largest usable zoom, including the text reflow caused by CSS zoom. */
export function fitColumns(
  grid: HTMLElement,
  columns: HTMLElement[],
  availableHeight: number,
  autoFit: boolean
): PageFitResult {
  const minimum = 0.65;
  const measure = (scale: number): number => {
    const zoom = String(scale);
    if (grid.style.zoom !== zoom) grid.style.zoom = zoom;
    // scrollHeight is in local, unzoomed CSS pixels, even when zoom is applied.
    return Math.max(...columns.map(col => col.scrollHeight)) * scale;
  };

  // An overflowing page at the minimum cannot fit at a higher zoom.
  const minimumHeight = autoFit && grid.style.zoom === String(minimum) ? measure(minimum) : undefined;
  if (minimumHeight !== undefined && minimumHeight > availableHeight) {
    return { scale: minimum, height: minimumHeight };
  }
  let height = measure(1);
  if (!autoFit || height <= availableHeight) return { scale: 1, height };

  // Search thousandths so repeated fits always settle on the same value.
  let low = minimum * 1000;
  let high = 1000;
  height = minimumHeight ?? measure(minimum);
  if (height > availableHeight) return { scale: minimum, height };
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (measure(mid / 1000) <= availableHeight) low = mid;
    else high = mid;
  }
  const scale = low / 1000;
  return { scale, height: measure(scale) };
}
