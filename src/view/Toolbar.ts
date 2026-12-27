import { onUiAction } from '../utils/uiAction';
import { setIcon } from 'obsidian';
import { NotesheetData } from '../types';

export type SheetSide = 'front' | 'back';
export type PageView = 'both' | SheetSide;

export interface ToolbarCallbacks {
  onSettingChange: () => Promise<void>;
  onAddCard: (side: SheetSide) => Promise<void>;
  onOpenPicker: (side: SheetSide) => void;
  onPrintPreview: () => void;
  onSyncAll: () => Promise<void>;
  onTitleChange: (newTitle: string) => Promise<void>;
  onOpenCategoryManager: () => void;
  onPageViewChange: (view: PageView) => void;
}

let nextToolbarId = 0;

export class NotesheetToolbar {
  constructor(
    private readonly data: NotesheetData,
    private pageView: PageView,
    private readonly callbacks: ToolbarCallbacks
  ) {}

  public render(container: HTMLElement): HTMLElement {
    const toolbar = container.createDiv({ cls: 'notesheet-toolbar' });
    const title = toolbar.createEl('input', {
      cls: 'notesheet-title-input',
      type: 'text',
      value: this.data.title || 'Exam Notesheet',
      attr: { 'aria-label': 'Notesheet title' }
    });
    title.addEventListener('change', onUiAction(async () => {
      title.value = title.value.trim() || 'Exam Notesheet';
      await this.callbacks.onTitleChange(title.value);
    }));

    const actions = toolbar.createDiv({ cls: 'notesheet-toolbar-actions', attr: { 'aria-label': 'Notesheet actions' } });
    const toolbarId = ++nextToolbarId;
    let activePanel: { trigger: HTMLButtonElement; panel: HTMLElement } | null = null;

    const closePanel = (restoreFocus = false) => {
      if (!activePanel) return;
      const { trigger, panel } = activePanel;
      activePanel = null;
      trigger.setAttribute('aria-expanded', 'false');
      panel.hidden = true;
      if (restoreFocus) trigger.focus();
    };

    const makePanel = (key: string, label: string, text: string, icon?: string) => {
      const id = `notesheet-${key}-${toolbarId}`;
      const trigger = actions.createEl('button', {
        cls: 'notesheet-btn-toolbar',
        text,
        attr: { type: 'button', 'aria-label': label, 'aria-expanded': 'false', 'aria-controls': id, title: label }
      });
      if (icon) setIcon(trigger, icon);

      // Keep each panel immediately after its trigger in keyboard navigation order.
      const panel = actions.createDiv({
        cls: `notesheet-toolbar-panel notesheet-${key}-panel`,
        attr: { id, role: 'group', 'aria-label': label }
      });
      panel.hidden = true;

      trigger.addEventListener('click', () => {
        const wasOpen = activePanel?.panel === panel;
        closePanel();
        if (!wasOpen) {
          activePanel = { trigger, panel };
          panel.hidden = false;
          trigger.setAttribute('aria-expanded', 'true');
        }
      });
      return { trigger, panel };
    };

    toolbar.addEventListener('focusout', (event) => {
      const next = event.relatedTarget as Node | null;
      if (activePanel && next !== activePanel.trigger && !activePanel.panel.contains(next)) closePanel();
    });
    toolbar.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && activePanel) {
        event.preventDefault();
        event.stopPropagation();
        closePanel(true);
      }
    });

    const add = makePanel('add', 'Add', '+ Add');
    add.trigger.addClass('mod-cta', 'notesheet-add-button');
    let destination: SheetSide = 'front';
    const side = selectField<SheetSide>(add.panel, 'Add to', destination, [
      ['front', 'Front'],
      ['back', 'Back']
    ], (value) => { destination = value; });
    const updateDestination = () => {
      side.parentElement!.hidden = this.pageView !== 'both';
    };
    updateDestination();

    const addToPage = (callback: (side: SheetSide) => void | Promise<void>) => {
      const side = this.pageView === 'both' ? destination : this.pageView;
      closePanel(true);
      return callback(side);
    };
    panelAction(add.panel, 'New card', 'plus', () => addToPage(this.callbacks.onAddCard));
    panelAction(add.panel, 'Import from note', 'file-input', () => addToPage(this.callbacks.onOpenPicker));

    this.renderLayout(makePanel('layout', 'Layout', 'Layout').panel);

    const print = actions.createEl('button', {
      cls: 'notesheet-btn-toolbar',
      text: 'Print / PDF',
      attr: { type: 'button', 'aria-label': 'Print / PDF', title: 'Preview front and back for printing or PDF export' }
    });
    print.addEventListener('click', () => {
      closePanel();
      this.callbacks.onPrintPreview();
    });

    const more = makePanel('more', 'More sheet actions', '', 'more-horizontal');
    panelAction(more.panel, 'Manage categories', 'palette', () => {
      closePanel(true);
      this.callbacks.onOpenCategoryManager();
    });
    const refresh = panelAction(more.panel, 'Refresh from source notes', 'refresh-cw', async () => {
      closePanel(true);
      refresh.disabled = true;
      try {
        await this.callbacks.onSyncAll();
      } finally {
        refresh.disabled = false;
      }
    });
    selectField<PageView>(more.panel, 'Show pages', this.pageView, [
      ['both', 'Both'],
      ['front', 'Front'],
      ['back', 'Back']
    ], (value) => {
      this.pageView = value;
      updateDestination();
      this.callbacks.onPageViewChange(value);
    });

    return toolbar;
  }

  private renderLayout(panel: HTMLElement): void {
    const { settings } = this.data;
    const change = this.callbacks.onSettingChange;

    const page = panel.createEl('fieldset');
    page.createEl('legend', { text: 'Page' });
    selectField(page, 'Paper', settings.pageSize, [
      ['letter', 'US Letter'],
      ['a4', 'A4']
    ], (value) => { settings.pageSize = value; return change(); });
    selectField(page, 'Margins', settings.margins, [
      ['tight', 'Tight (0.2 in)'],
      ['compact', 'Compact (0.3 in)'],
      ['normal', 'Normal (0.5 in)']
    ], (value) => { settings.margins = value; return change(); });
    selectField(page, 'Columns', settings.columns, [1, 2, 3, 4].map(value => [value, String(value)]),
      (value) => { settings.columns = value; return change(); });
    checkboxField(page, 'Fit content to one page', settings.autoFitPage !== false,
      (checked) => { settings.autoFitPage = checked; return change(); });

    const cards = panel.createEl('fieldset');
    cards.createEl('legend', { text: 'Cards' });
    const sizes = [...new Set([6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10, 11, 12, settings.fontSize])].sort((a, b) => a - b);
    selectField(cards, 'Font size', settings.fontSize, sizes.map(value => [value, `${value} pt`]),
      (value) => { settings.fontSize = value; return change(); });
    selectField(cards, 'Density', settings.density || 'compact', [
      ['compact', 'Compact'],
      ['normal', 'Normal']
    ], (value) => { settings.density = value; return change(); });
    checkboxField(cards, 'Borders', settings.showBorders,
      (checked) => { settings.showBorders = checked; return change(); });
    checkboxField(cards, 'Background', Boolean(settings.showCardBackground),
      (checked) => { settings.showCardBackground = checked; return change(); });
    checkboxField(cards, 'Category titles', settings.showCategoryTitles,
      (checked) => { settings.showCategoryTitles = checked; return change(); });
    checkboxField(cards, 'Card titles', settings.showCardTitles,
      (checked) => { settings.showCardTitles = checked; return change(); });
  }
}

function selectField<T extends string | number>(
  parent: HTMLElement,
  label: string,
  selected: T,
  options: [T, string][],
  onChange: (value: T) => void | Promise<void>
): HTMLSelectElement {
  const field = parent.createEl('label', { cls: 'notesheet-panel-field', text: label });
  const select = field.createEl('select', { cls: 'notesheet-select' });
  for (const [value, text] of options) {
    select.createEl('option', { text, value: String(value) });
  }
  select.value = String(selected);
  select.addEventListener('change', onUiAction(async () => {
    const option = options[select.selectedIndex];
    if (option) await onChange(option[0]);
  }));
  return select;
}

function checkboxField(
  parent: HTMLElement,
  label: string,
  checked: boolean,
  onChange: (checked: boolean) => Promise<void>
): void {
  const field = parent.createEl('label', { cls: 'notesheet-panel-checkbox' });
  const checkbox = field.createEl('input', { type: 'checkbox' });
  checkbox.checked = checked;
  field.createSpan({ text: label });
  checkbox.addEventListener('change', onUiAction(() => onChange(checkbox.checked)));
}

function panelAction(
  parent: HTMLElement,
  label: string,
  icon: string,
  action: () => void | Promise<void>
): HTMLButtonElement {
  const button = parent.createEl('button', { cls: 'notesheet-panel-action', attr: { type: 'button' } });
  setIcon(button.createSpan(), icon);
  button.createSpan({ text: label });
  button.addEventListener('click', onUiAction(action));
  return button;
}
