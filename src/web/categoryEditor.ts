import { CATEGORY_COLORS } from '../categories';
import type { NotesheetCategory } from '../types';
import { button, element } from './dom';
import { newId } from './sheets';

export function renderCategoryEditor(
  form: HTMLFormElement,
  categories: NotesheetCategory[]
): () => NotesheetCategory[] | undefined {
  const rows = new Map<string, { name: HTMLInputElement; color: HTMLInputElement }>();
  const list = element('div', 'category-list');
  const empty = element('p', 'category-empty', 'No categories yet.');
  const colors = element('datalist');
  colors.id = 'notesheet-category-colors';
  for (const preset of CATEGORY_COLORS) colors.append(new Option(preset.name, preset.color));

  const add = button('+ Add category', () => {
    const newColor = CATEGORY_COLORS[rows.size % CATEGORY_COLORS.length].color;
    addRow({ id: newId(), name: '', color: newColor }).focus();
  }, 'add-category');

  function addRow(category: NotesheetCategory): HTMLInputElement {
    const row = element('div', 'category-row');
    row.setAttribute('role', 'group');
    const name = element('input');
    name.type = 'text';
    name.placeholder = 'Category name';
    name.value = category.name;
    name.required = true;
    name.setAttribute('aria-label', 'Category name');
    const color = element('input', 'category-color');
    color.type = 'color';
    color.value = category.color.length === 4
      ? '#' + [...category.color.slice(1)].map(digit => digit + digit).join('')
      : category.color;
    color.setAttribute('list', colors.id);
    color.setAttribute('aria-label', 'Category color');
    const remove = button('Remove', () => {
      const next = row.nextElementSibling ?? row.previousElementSibling;
      rows.delete(category.id);
      row.remove();
      empty.hidden = rows.size > 0;
      (next?.querySelector('input') ?? add).focus();
    }, 'remove-category');
    function updateLabels(): void {
      const currentName = name.value.trim() || 'New category';
      row.setAttribute('aria-label', currentName);
      remove.setAttribute('aria-label', `Remove ${currentName}`);
    }
    name.addEventListener('input', () => {
      name.setCustomValidity('');
      updateLabels();
    });
    updateLabels();
    row.append(name, color, remove);
    list.append(row);
    rows.set(category.id, { name, color });
    empty.hidden = true;
    return name;
  }

  form.append(
    element('p', 'category-help', 'Removing a category clears it from its cards.'),
    colors, empty, list, add
  );
  for (const category of categories) addRow(category);
  (list.querySelector('input') ?? add).focus();

  return () => {
    const next: NotesheetCategory[] = [];
    for (const [id, fields] of rows) {
      const name = fields.name.value.trim();
      if (!name) {
        fields.name.setCustomValidity('Enter a category name.');
        fields.name.reportValidity();
        return undefined;
      }
      next.push({ id, name, color: fields.color.value });
    }
    return next;
  };
}
