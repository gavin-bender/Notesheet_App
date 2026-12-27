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
