import type { NotesheetItem, NotesheetPage } from '../types';

export function getItemColumn(item: NotesheetItem, index: number, columns: number): number {
  return Number.isInteger(item.column) && item.column >= 0 && item.column < columns
    ? item.column
    : index % columns;
}

export function moveSheetCard(
  source: NotesheetPage,
  id: string,
  target: NotesheetPage,
  columns: number,
  column: number,
  beforeId?: string
): boolean {
  const fromIndex = source.items.findIndex(item => item.id === id);
  if (fromIndex === -1) return false;
  const item = source.items[fromIndex];
  if (source === target && getItemColumn(item, fromIndex, columns) === column) {
    const nextItem = source.items.find((candidate, index) =>
      index > fromIndex && getItemColumn(candidate, index, columns) === column);
    if (nextItem?.id === beforeId) return false;
  }

  // Legacy cards can resolve their column from array position. Keep their
  // visible columns stable when a drop shifts those positions.
  const affectedPages = new Set([source, target]);
  const previousColumns = new Map<NotesheetItem, number>();
  for (const page of affectedPages) {
    page.items.forEach((candidate, index) => {
      if (candidate !== item) previousColumns.set(candidate, getItemColumn(candidate, index, columns));
    });
  }

  item.column = column;
  source.items.splice(fromIndex, 1);
  const beforeIndex = target.items.findIndex(candidate => candidate.id === beforeId);
  target.items.splice(beforeIndex === -1 ? target.items.length : beforeIndex, 0, item);

  for (const page of affectedPages) {
    page.items.forEach((candidate, index) => {
      const previousColumn = previousColumns.get(candidate);
      if (previousColumn !== undefined && previousColumn !== getItemColumn(candidate, index, columns)) {
        candidate.column = previousColumn;
      }
    });
  }
  return true;
}

export function getCardDropPlacement(
  columns: HTMLElement[], x: number, y: number, draggedCard: HTMLElement
) {
  const bounds = columns.map(column => column.getBoundingClientRect());
  const distance = (rect: DOMRect) => Math.max(rect.left - x, x - rect.right, 0);
  const column = bounds.reduce((closest, rect, index) =>
    distance(rect) < distance(bounds[closest]) ? index : closest, 0);
  const columnBounds = bounds[column];
  const cards = columns[column].children as HTMLCollectionOf<HTMLElement>;

  // Find the first card whose midpoint is below the pointer.
  let first = 0;
  let last = cards.length;
  while (first < last) {
    const middle = Math.floor((first + last) / 2);
    const rect = cards[middle].getBoundingClientRect();
    if (y < (rect.top + rect.bottom) / 2) last = middle;
    else first = middle + 1;
  }
  const before = cards[first] === draggedCard ? cards[first + 1] : cards[first];
  const previous = cards[first - 1] === draggedCard ? cards[first - 2] : cards[first - 1];
  const top = before?.getBoundingClientRect().top;
  const bottom = previous?.getBoundingClientRect().bottom;
  const markerY = top !== undefined && bottom !== undefined ? (top + bottom) / 2 : top ?? bottom ?? columnBounds.top;
  return { column, columnBounds, before, markerY };
}
