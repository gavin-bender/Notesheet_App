import { App, FuzzyMatch, FuzzySuggestModal, getIcon, getIconIds } from 'obsidian';
import { getIconShortcodesApi, getSelectedIconId } from './IconShortcodesApi';
import { insertAtCursor } from './InsertIcon';

export { insertAtCursor } from './InsertIcon';

/**
 * Common Lucide & academic/exam icons available in Obsidian
 */
const COMMON_LUCIDE_ICONS = [
  'layers',
  'mouse-pointer',
  'code',
  'terminal',
  'cpu',
  'database',
  'binary',
  'hash',
  'calculator',
  'sigma',
  'function-square',
  'book',
  'book-open',
  'bookmark',
  'file-code',
  'file-text',
  'sparkles',
  'lightbulb',
  'zap',
  'flame',
  'check',
  'check-circle',
  'x-circle',
  'alert-triangle',
  'alert-circle',
  'info',
  'clock',
  'timer',
  'atom',
  'compass',
  'git-branch',
  'git-commit',
  'workflow',
  'share-2',
  'shield',
  'key',
  'lock',
  'star',
  'heart',
  'flag',
  'tag',
  'table',
  'list',
  'list-ordered',
  'bar-chart',
  'activity',
  'eye',
  'search',
  'wrench'
];

export class FallbackIconPickerModal extends FuzzySuggestModal<string> {
  private onChoose: (shortcode: string) => void;

  constructor(app: App, onChoose: (shortcode: string) => void) {
    super(app);
    this.onChoose = onChoose;
    this.setPlaceholder('Search icon (e.g. layers, mouse-pointer, code, book)...');
  }

  getItems(): string[] {
    try {
      if (typeof getIconIds === 'function') {
        const all = getIconIds();
        if (all && all.length > 0) {
          return all;
        }
      }
    } catch {
      // ignore
    }
    return COMMON_LUCIDE_ICONS;
  }

  getItemText(item: string): string {
    return `:luc_${item}: ${item}`;
  }

  renderSuggestion(item: FuzzyMatch<string>, el: HTMLElement): void {
    el.empty();
    el.addClass('notesheet-icon-suggest-item');

    const iconSpan = el.createSpan({ cls: 'notesheet-icon-preview' });
    const svg = getIcon(item.item);
    if (svg) {
      svg.addClass('notesheet-icon-svg');
      iconSpan.appendChild(svg);
    }

    el.createSpan({ text: `:luc_${item.item}:`, cls: 'notesheet-icon-suggest-name' });
  }

  onChooseItem(item: string, evt: MouseEvent | KeyboardEvent): void {
    const code = item.startsWith('luc_') ? item : `luc_${item}`;
    this.onChoose(`:${code}: `);
  }
}

/**
 * Opens the user's icon plugin picker (or fallback Lucide modal) and inserts into target element.
 */
export async function openIconPickerForElement(
  app: App,
  target: HTMLInputElement | HTMLTextAreaElement
): Promise<void> {
  // 1. Check if user's "Icon Shortcodes" plugin is active and provides getIconFromUser
  const api = getIconShortcodesApi(target.ownerDocument.defaultView);
  if (typeof api?.getIconFromUser === 'function') {
    try {
      const result = await api.getIconFromUser();
      if (result) {
        const rawId = getSelectedIconId(result);
        if (rawId) {
          const formatted = rawId.startsWith(':') && rawId.endsWith(':') ? `${rawId} ` : `:${rawId}: `;
          insertAtCursor(target, formatted);
          return;
        }
      } else {
        // User cancelled the picker modal
        target.focus();
        return;
      }
    } catch (err) {
      console.debug('Error using IconSCAPIv0 picker:', err);
    }
  }

  // 2. Fallback: Open built-in icon picker modal with all Obsidian & Lucide icons
  new FallbackIconPickerModal(app, (shortcode) => {
    insertAtCursor(target, shortcode);
  }).open();
}
