import { replaceCategories } from '../categories';
import { serializeNotesheet } from '../storage/NotesheetFormat';
import type { NotesheetData, NotesheetItem, NotesheetPage } from '../types';
import { getItemColumn, moveSheetCard } from '../view/CardPlacement';
import { createInsertControls } from './cardInsert';
import { renderCategoryEditor } from './categoryEditor';
import { button, element, label, select } from './dom';
import { LocalSheets } from './localSheets';
import { renderPages, fitPages } from './pages';
import { openPrintPreview } from './printPreview';
import { isNotesheetFile, markdownCards, newCard, newId, newSheet, readSheet, sideNames, sides } from './sheets';
import type { Side } from './sheets';
import './styles.css';

const fileInput = document.querySelector<HTMLInputElement>('#file-input')!;
const printButton = document.querySelector<HTMLButtonElement>('#print-button')!;
const paperStyle = document.querySelector<HTMLStyleElement>('#paper-style')!;
const library = document.querySelector<HTMLSelectElement>('#saved-sheets')!;
const titleInput = document.querySelector<HTMLInputElement>('#sheet-title')!;
const controls = Array.from(document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-setting]'));
const saveStatus = document.querySelector<HTMLElement>('#save-status')!;
const message = document.querySelector<HTMLElement>('#message')!;
const printWarning = document.querySelector<HTMLElement>('#print-warning')!;
const paperList = document.querySelector<HTMLElement>('#pages')!;
const pageView = document.querySelector<HTMLSelectElement>('#page-view')!;
const dialog = document.querySelector<HTMLDialogElement>('#dialog')!;

const local = new LocalSheets();
let sheet: NotesheetData = local.sheets.get(local.activeId) ?? Array.from(local.sheets.values())[0] ?? newSheet(undefined, local.defaultLayout);
let layoutFrame = 0;
let cancelCardDrag: (() => void) | undefined;

function save(): void {
  const outcome = local.save(sheet);
  saveStatus.classList.toggle('warning', outcome === 'failed');
  saveStatus.textContent = outcome === 'failed' ? 'Autosave unavailable. Download to keep your edits.'
    : outcome === 'copy' ? 'Saved as a copy because this sheet changed in another tab.'
      : 'Saved on this device';
  refreshLibrary();
}

function refreshLibrary(): void {
  const counts = new Map<string, number>();
  for (const entry of local.sheets.values()) counts.set(entry.title, (counts.get(entry.title) ?? 0) + 1);
  const ordinals = new Map<string, number>();
  const options = Array.from(local.sheets, ([id, entry]) => {
    const ordinal = (ordinals.get(entry.title) ?? 0) + 1;
    ordinals.set(entry.title, ordinal);
    return new Option(counts.get(entry.title)! > 1 ? `${entry.title} (${ordinal})` : entry.title, id);
  });
  library.replaceChildren(...options);
  library.value = sheet.id;
}

function showMessage(text = '', warning = false): void {
  message.textContent = text;
  message.hidden = !text;
  message.classList.toggle('warning', warning);
}

function pageFor(side: Side): NotesheetPage {
  return sheet.pages.find(page => page.id === side)!;
}

function openSheet(next: NotesheetData): void {
  sheet = next;
  pageView.value = 'both';
  paperList.dataset.view = 'both';
  local.select(next.id);
  titleInput.value = next.title;
  document.title = `${next.title} · Notesheet`;
  for (const input of controls) {
    const key = input.dataset.setting as keyof NotesheetData['settings'];
    const value = next.settings[key];
    if (input instanceof HTMLInputElement && input.type === 'checkbox') input.checked = value === true;
    else input.value = String(value ?? 'compact');
  }
  saveStatus.classList.remove('warning');
  saveStatus.textContent = 'Saved on this device';
  if (!local.sheets.has(next.id) || local.unsaved.has(next.id)) save();
  refreshLibrary();
  showMessage();
  refreshPages();
}

function checkFit(): boolean {
  const overflow = fitPages(paperList, sheet.settings);
  printWarning.hidden = overflow.length === 0;
  printWarning.textContent = overflow.length
    ? `${overflow.map(side => sideNames[side]).join(' and ')} overflow${overflow.length === 1 ? 's' : ''}. Reposition cards or reduce the text size to print two full pages.`
    : '';
  return overflow.length === 0;
}

function scheduleFit(): void {
  cancelAnimationFrame(layoutFrame);
  layoutFrame = requestAnimationFrame(checkFit);
}

function refreshPages(): void {
  paperStyle.textContent = `@page { size: ${sheet.settings.pageSize === 'a4' ? 'A4' : 'letter'} ${sheet.settings.orientation}; margin: 0; }`;
  cancelCardDrag?.();
  cancelCardDrag = renderPages(paperList, sheet, {
    add: side => editCard(side),
    edit: editCard,
    move: (from, id, to, column, before) => {
      if (moveSheetCard(pageFor(from), id, pageFor(to), sheet.settings.columns, column, before)) {
        save();
        refreshPages();
      }
    }
  });
  checkFit();
  void document.fonts.ready.then(scheduleFit);
}

function openDialog(title: string): HTMLFormElement {
  cancelCardDrag?.();
  const heading = element('h2', '', title);
  heading.id = 'dialog-heading';
  const form = element('form');
  form.method = 'dialog';
  dialog.replaceChildren(heading, form);
  dialog.showModal();
  return form;
}

function dialogActions(form: HTMLFormElement, submit: string): HTMLDivElement {
  const actions = element('div', 'dialog-actions');
  const saveButton = element('button', 'primary', submit);
  saveButton.type = 'submit';
  actions.append(button('Cancel', () => dialog.close()), saveButton);
  form.append(actions);
  return actions;
}

function sideSelect(side: Side): HTMLSelectElement {
  return select(sides.map(value => [value, sideNames[value]]), side);
}

function editCard(from: Side, item?: NotesheetItem): void {
  const page = pageFor(from);
  const currentColumn = item ? getItemColumn(item, page.items.indexOf(item), sheet.settings.columns) : 0;
  const form = openDialog(item ? 'Edit card' : 'Add card');
  const title = element('input');
  title.placeholder = 'e.g. Proof by induction';
  title.value = item?.title ?? '';
  const body = element('textarea');
  body.rows = 8;
  body.value = item?.content ?? '';
  body.setAttribute('aria-describedby', 'markdown-help');
  const hint = element('p', 'field-hint', 'Use Markdown for formatting, $…$ for inline math, and $$…$$ for display math.');
  hint.id = 'markdown-help';
  const side = sideSelect(from);
  const column = select(Array.from({ length: sheet.settings.columns }, (_, index) => [String(index), String(index + 1)]), String(currentColumn));
  const categories: [string, string][] = sheet.categories.map(category => [category.id, category.name]);
  const category = select([['', 'None'], ...categories], item?.categoryId ?? '');
  if (category.selectedIndex < 0) category.value = '';
  const placement = element('div', 'field-row');
  placement.append(label('Side', side), label('Column', column), label('Category', category));
  const error = element('p', 'field-error');
  error.setAttribute('role', 'alert');
  error.hidden = true;
  form.append(label('Card title', title), createInsertControls(form, title, body, error),
    label('Markdown', body), hint, placement, error);
  const actions = dialogActions(form, 'Save card');

  const columnCards = page.items.filter((card, index) =>
    getItemColumn(card, index, sheet.settings.columns) === currentColumn);
  const originalPosition = item ? columnCards.indexOf(item) : -1;
  const otherCards = columnCards.filter(card => card !== item);
  let position = originalPosition;
  if (item) {
    const order = element('div', 'card-order');
    const moveUp = button('Move up', () => {
      position--;
      updateOrderButtons();
    });
    const moveDown = button('Move down', () => {
      position++;
      updateOrderButtons();
    });
    order.append(moveUp, moveDown);
    form.insertBefore(order, error);
    function updateOrderButtons() {
      const sameColumn = side.value === from && Number(column.value) === currentColumn;
      moveUp.disabled = !sameColumn || position <= 0;
      moveDown.disabled = !sameColumn || position >= otherCards.length;
    }
    side.addEventListener('change', updateOrderButtons);
    column.addEventListener('change', updateOrderButtons);
    updateOrderButtons();
    const remove = button('Delete card', () => {
      if (!window.confirm('Delete this card from the sheet?')) return;
      page.items = page.items.filter(card => card !== item);
      finishEdit(from);
    }, 'danger');
    actions.prepend(remove);
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    const name = title.value.trim();
    const content = body.value.trim();
    if (!name && !content) {
      error.textContent = 'Enter a card title or some Markdown.';
      error.hidden = false;
      title.focus();
      return;
    }
    const target = side.value as Side;
    const destination = pageFor(target);
    const destinationColumn = Number(column.value);
    if (item) {
      item.title = name;
      item.content = content;
      item.categoryId = category.value || undefined;
      item.updatedAt = Date.now();
      if (target !== from || destinationColumn !== currentColumn) {
        moveSheetCard(page, item.id, destination, sheet.settings.columns, destinationColumn);
      } else if (position !== originalPosition) {
        moveSheetCard(page, item.id, page, sheet.settings.columns, currentColumn, otherCards[position]?.id);
      }
    } else {
      destination.items.push(newCard(name, content, destinationColumn, category.value || undefined));
    }
    finishEdit(target, item?.id ?? destination.items.at(-1)?.id);
  });

  form.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.shiftKey || event.metaKey || event.ctrlKey)
      && (event.target === title || event.target === body)) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  title.focus();
}

function finishEdit(side: Side, id?: string): void {
  dialog.close();
  save();
  refreshPages();
  if (pageView.value !== 'both') {
    pageView.value = side;
    paperList.dataset.view = side;
    checkFit();
  }
  const panel = paperList.querySelector<HTMLElement>(`[data-side="${side}"]`)!;
  const card = id ? Array.from(panel.querySelectorAll<HTMLElement>('[data-card-id]'))
    .find(node => node.dataset.cardId === id) : undefined;
  (card?.querySelector('button') ?? panel.querySelector<HTMLButtonElement>('.add-card'))?.focus();
}

function pickMarkdownCards(filename: string, source: string): void {
  const cards = markdownCards(source);
  if (!cards.length) throw new Error('No Markdown content was found in this file.');
  const form = openDialog('Import Markdown');
  const noteName = element('p', 'import-filename', filename);
  const side = sideSelect('front');
  const fieldset = element('fieldset', 'import-blocks');
  fieldset.append(element('legend', '', 'Choose blocks to add'));

  const checkboxes = cards.map((card, index) => {
    const option = element('label', 'import-block');
    const checkbox = element('input');
    checkbox.type = 'checkbox';
    checkbox.checked = index === 0;
    const copy = element('span');
    copy.append(element('strong', '', card.title || `Block ${index + 1}`));
    if (card.content) copy.append(element('span', '', card.content));
    option.append(checkbox, copy);
    fieldset.append(option);
    return checkbox;
  });
  form.append(noteName, label('Add to', side), fieldset);
  const actions = dialogActions(form, 'Add selected blocks');
  const submit = actions.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const toggleAll = button('Select all', () => {
    const allSelected = checkboxes.every(checkbox => checkbox.checked);
    for (const checkbox of checkboxes) checkbox.checked = !allSelected;
    updateCount();
  }, 'text-button');
  form.insertBefore(toggleAll, fieldset);
  function updateCount() {
    const count = checkboxes.filter(checkbox => checkbox.checked).length;
    toggleAll.textContent = count === checkboxes.length ? 'Clear selection' : 'Select all';
    submit.disabled = !count;
    submit.textContent = `Add ${count} ${count === 1 ? 'block' : 'blocks'}`;
  }
  fieldset.addEventListener('change', updateCount);
  updateCount();

  form.addEventListener('submit', event => {
    event.preventDefault();
    const target = side.value as Side;
    const page = pageFor(target);
    const selected = cards.filter((_, index) => checkboxes[index].checked);
    if (!selected.length) return;
    const start = page.items.length;
    selected.forEach((card, index) => {
      page.items.push(newCard(card.title, card.content, (start + index) % sheet.settings.columns));
    });
    finishEdit(target);
    showMessage(`Added ${selected.length} ${selected.length === 1 ? 'block' : 'blocks'} to the ${sideNames[target].toLowerCase()}.`);
  });
}

async function importFile(file: File): Promise<void> {
  try {
    const source = await file.text();
    if (isNotesheetFile(file.name, source)) {
      const imported = readSheet(source, file.name.replace(/(?:\.notesheet)?\.[^.]+$/, ''));
      imported.id = newId();
      openSheet(imported);
      showMessage('Imported as a new editable sheet.');
    } else {
      pickMarkdownCards(file.name, source);
    }
  } catch (error) {
    showMessage(error instanceof Error ? error.message : 'Could not import this file.', true);
  }
}

function downloadSheet(): void {
  const filename = sheet.title.replace(/[\\/:*?"<>|]/g, '').trim() || 'Notesheet';
  const url = URL.createObjectURL(new Blob([serializeNotesheet(sheet)], { type: 'text/markdown;charset=utf-8' }));
  const link = element('a');
  link.href = url;
  link.download = `${filename}.notesheet.md`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const settingsButton = document.querySelector<HTMLButtonElement>('#settings-button')!;
const settingsCard = document.querySelector<HTMLElement>('#settings-card')!;
const settingsControl = settingsButton.parentElement!;

function showSettings(open: boolean): void {
  settingsCard.hidden = !open;
  settingsButton.setAttribute('aria-expanded', String(open));
}

settingsButton.addEventListener('click', () => showSettings(settingsCard.hidden));
settingsControl.addEventListener('focusout', event => {
  if (!settingsCard.hidden && event.relatedTarget instanceof Node && !settingsControl.contains(event.relatedTarget)) {
    showSettings(false);
  }
});
settingsControl.addEventListener('keydown', event => {
  if (!settingsCard.hidden && event.key === 'Escape') {
    event.preventDefault();
    showSettings(false);
    settingsButton.focus();
  }
});
document.addEventListener('pointerdown', event => {
  if (!settingsCard.hidden && event.target instanceof Node && !settingsControl.contains(event.target)) {
    showSettings(false);
  }
});

document.querySelector('#manage-categories')!.addEventListener('click', () => {
  showSettings(false);
  settingsButton.focus();
  const form = openDialog('Manage categories');
  const readCategories = renderCategoryEditor(form, sheet.categories);
  dialogActions(form, 'Save categories');

  form.addEventListener('submit', event => {
    event.preventDefault();
    const categories = readCategories();
    if (!categories) return;
    replaceCategories(sheet, categories);
    dialog.close();
    save();
    refreshPages();
  });
});

document.querySelector('#import-button')!.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  fileInput.value = '';
  if (file) void importFile(file);
});
document.querySelector('#download-button')!.addEventListener('click', downloadSheet);
document.querySelector('#new-sheet')!.addEventListener('click', () => {
  showSettings(false);
  openSheet(newSheet(undefined, local.defaultLayout));
  titleInput.focus();
  titleInput.select();
});
library.addEventListener('change', () => {
  const next = local.sheets.get(library.value);
  if (next) openSheet(next);
});
pageView.addEventListener('change', () => {
  paperList.dataset.view = pageView.value;
  checkFit();
});
document.querySelector('#default-layout')!.addEventListener('click', () => {
  const saved = local.saveDefaultLayout(sheet.settings);
  showMessage(saved ? 'Saved this layout for new sheets.' : 'Could not save the default layout.', !saved);
  showSettings(false);
  settingsButton.focus();
});
printButton.addEventListener('click', () => {
  cancelCardDrag?.();
  openPrintPreview(dialog, paperList, document.querySelector<HTMLElement>('#print-output')!, sheet.settings);
});
window.addEventListener('beforeprint', checkFit);
titleInput.addEventListener('input', () => {
  sheet.title = titleInput.value.trim() || 'Untitled notesheet';
  document.title = `${sheet.title} · Notesheet`;
  for (const title of Array.from(paperList.querySelectorAll('.paper-title'))) title.textContent = sheet.title;
  save();
  scheduleFit();
});
titleInput.addEventListener('blur', () => { titleInput.value = sheet.title; });

for (const input of controls) {
  input.addEventListener('change', () => {
    const settings = sheet.settings;
    switch (input.dataset.setting) {
      case 'pageSize': settings.pageSize = input.value === 'a4' ? 'a4' : 'letter'; break;
      case 'orientation': settings.orientation = input.value === 'landscape' ? 'landscape' : 'portrait'; break;
      case 'columns':
        settings.columns = Number(input.value);
        for (const page of sheet.pages) {
          page.items.forEach((item, index) => { item.column = getItemColumn(item, index, settings.columns); });
        }
        break;
      case 'fontSize': {
        const size = Number.parseFloat(input.value);
        if (Number.isFinite(size)) settings.fontSize = Math.max(6, Math.min(12, size));
        input.value = String(settings.fontSize);
        break;
      }
      case 'margins': settings.margins = input.value === 'normal' || input.value === 'tight' ? input.value : 'compact'; break;
      case 'autoFitPage': settings.autoFitPage = (input as HTMLInputElement).checked; break;
      case 'density': settings.density = input.value === 'normal' ? 'normal' : 'compact'; break;
      case 'showCardBackground': settings.showCardBackground = (input as HTMLInputElement).checked; break;
      case 'showCardTitles': settings.showCardTitles = (input as HTMLInputElement).checked; break;
      case 'showPageNumbers': settings.showPageNumbers = (input as HTMLInputElement).checked; break;
      case 'showBorders': settings.showBorders = (input as HTMLInputElement).checked; break;
      case 'showCategoryTitles': settings.showCategoryTitles = (input as HTMLInputElement).checked; break;
    }
    save();
    refreshPages();
  });
}

paperList.addEventListener('load', scheduleFit, true);
new ResizeObserver(scheduleFit).observe(paperList);
openSheet(sheet);
