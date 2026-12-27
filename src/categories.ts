import type { NotesheetCategory, NotesheetData } from './types';

export const CATEGORY_COLORS = [
  { name: 'Blue', color: '#2563eb' },
  { name: 'Green', color: '#16a34a' },
  { name: 'Purple', color: '#9333ea' },
  { name: 'Amber', color: '#d97706' },
  { name: 'Red', color: '#dc2626' },
  { name: 'Teal', color: '#0d9488' },
  { name: 'Pink', color: '#db2777' },
  { name: 'Indigo', color: '#4f46e5' },
  { name: 'Orange', color: '#ea580c' },
  { name: 'Gray', color: '#4b5563' }
];

export function replaceCategories(data: NotesheetData, categories: NotesheetCategory[]): void {
  const removedIds = new Set(data.categories.map(category => category.id));
  for (const category of categories) removedIds.delete(category.id);
  data.categories = categories;

  if (!removedIds.size) return;
  for (const page of data.pages) {
    for (const item of page.items) {
      if (item.categoryId && removedIds.has(item.categoryId)) item.categoryId = undefined;
    }
  }
}
