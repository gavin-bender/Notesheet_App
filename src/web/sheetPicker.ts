import type { NotesheetData } from '../types';
import { button, element } from './dom';
import { renderThumbnail } from './pages';

export function renderSheetChoices(
  list: HTMLUListElement, sheets: ReadonlyMap<string, NotesheetData>, activeId: string,
  openSheet: (sheet: NotesheetData) => void
): () => void {
  const counts = new Map<string, number>();
  const ordinals = new Map<string, number>();
  for (const sheet of sheets.values()) counts.set(sheet.title, (counts.get(sheet.title) ?? 0) + 1);

  const previews = new Map<Element, NotesheetData>();
  const observer = new IntersectionObserver(entries => {
    for (const { isIntersecting, target } of entries) {
      const sheet = previews.get(target);
      if (!isIntersecting || !sheet) continue;
      target.replaceChildren(...renderThumbnail(sheet));
      previews.delete(target);
      observer.unobserve(target);
    }
  }, { root: list, rootMargin: '64px' });

  for (const [id, sheet] of sheets) {
    const ordinal = (ordinals.get(sheet.title) ?? 0) + 1;
    ordinals.set(sheet.title, ordinal);
    const name = counts.get(sheet.title)! > 1 ? `${sheet.title} (${ordinal})` : sheet.title;
    const tile = element('li', 'sheet-choice');
    const preview = element('div', 'sheet-thumbnail');
    preview.dataset.orientation = sheet.settings.orientation;
    preview.inert = true;
    preview.setAttribute('aria-hidden', 'true');
    const choice = button(name, () => openSheet(sheet), 'sheet-choice-button');
    choice.title = name;
    if (id === activeId) choice.setAttribute('aria-current', 'true');
    tile.append(preview, choice);
    list.append(tile);
    previews.set(preview, sheet);
    observer.observe(preview);
  }

  return () => {
    observer.disconnect();
    previews.clear();
    list.replaceChildren();
  };
}
