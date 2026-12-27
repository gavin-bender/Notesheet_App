import type { NotesheetData, NotesheetItem, NotesheetSettings } from '../types';
import { getItemColumn } from '../view/CardPlacement';
import { fitColumns } from '../view/PageFit';
import { button, element } from './dom';
import { renderMarkdown } from './markdown';
import { sideNames, sides } from './sheets';
import type { Side } from './sheets';

interface PageActions {
  add(side: Side): void;
  edit(side: Side, item: NotesheetItem): void;
  move(from: Side, id: string, to: Side, column: number, before?: string): void;
}

const margins = { tight: '0.2in', compact: '0.3in', normal: '0.5in' };

function makeCard(item: NotesheetItem, sheet: NotesheetData, side: Side, actions: PageActions): HTMLElement {
  const card = element('article', 'paper-card');
  card.dataset.cardId = item.id;
  card.draggable = true;
  const category = sheet.categories.find(entry => entry.id === item.categoryId);
  const accent = category?.color ?? item.color;
  if (accent) card.style.setProperty('--card-accent', accent);
  if (category && sheet.settings.showCategoryTitles) card.append(element('div', 'paper-category', category.name));
  const name = item.title?.trim();
  const edit = button('Edit', () => actions.edit(side, item), 'card-edit');
  edit.setAttribute('aria-label', `Edit ${name || 'Markdown card'}`);
  if (!item.content || (name && sheet.settings.showCardTitles)) {
    card.append(element('h3', 'paper-card-title', name || 'Untitled card'));
  }
  if (item.content) {
    const body = element('div', 'paper-card-body');
    body.innerHTML = renderMarkdown(item.content);
    card.append(body);
  }
  card.append(edit);
  card.addEventListener('click', event => {
    if (event.target instanceof Element && !event.target.closest('a, button') && !window.getSelection()?.toString()) {
      actions.edit(side, item);
    }
  });
  return card;
}

export function renderPages(container: HTMLElement, sheet: NotesheetData, actions: PageActions): void {
  container.replaceChildren();
  let dragged: { side: Side; item: NotesheetItem } | undefined;
  let indicator: HTMLElement | undefined;
  const settings = sheet.settings;
  const paper = settings.pageSize === 'a4' ? ['210mm', '297mm'] : ['8.5in', '11in'];
  const [width, height] = settings.orientation === 'landscape' ? paper.reverse() : paper;

  function clearIndicator() {
    indicator?.classList.remove('drop-before', 'drop-end');
    indicator = undefined;
  }

  for (const [sideIndex, side] of sides.entries()) {
    const items = sheet.pages.find(page => page.id === side)?.items ?? [];
    const panel = element('section', 'page-panel');
    panel.dataset.side = side;
    const header = element('div', 'page-panel-header');
    const label = element('div', 'page-caption');
    label.append(element('span', 'page-index', String(sideIndex + 1)), element('h2', '', sideNames[side]));
    const count = element('span', 'card-count', `${items.length} ${items.length === 1 ? 'card' : 'cards'}`);
    label.append(count);
    const add = button('+ Add card', () => actions.add(side), 'add-card');
    add.setAttribute('aria-label', `Add card to ${sideNames[side].toLowerCase()}`);
    header.append(label, add);

    const stage = element('div', 'paper-stage');
    const pageEl = element('div', 'sheet-paper');
    pageEl.style.setProperty('--paper-width', width);
    pageEl.style.setProperty('--paper-height', height);
    pageEl.style.setProperty('--paper-margin', margins[settings.margins]);
    pageEl.style.setProperty('--paper-font-size', `${settings.fontSize}pt`);
    pageEl.style.setProperty('--paper-line-height', String(settings.lineHeight));
    pageEl.classList.toggle('card-borders', settings.showBorders);
    pageEl.classList.toggle('card-backgrounds', settings.showCardBackground === true);
    pageEl.classList.toggle('normal-density', settings.density === 'normal');
    const pageHeader = element('div', 'paper-heading');
    pageHeader.append(element('p', 'paper-title', sheet.title));
    if (settings.showPageNumbers) pageHeader.append(element('span', 'paper-side', sideNames[side]));
    const body = element('div', 'paper-body');
    const grid = element('div', 'paper-grid');
    grid.style.gridTemplateColumns = `repeat(${settings.columns}, minmax(0, 1fr))`;
    const columns = Array.from({ length: settings.columns }, () => element('div', 'paper-column'));

    columns.forEach((column, columnIndex) => {
      const beforeCard = (y: number) => Array.from(column.children).find(node => {
        if (!(node instanceof HTMLElement) || node.dataset.cardId === dragged?.item.id) return false;
        const rect = node.getBoundingClientRect();
        return y < rect.top + rect.height / 2;
      }) as HTMLElement | undefined;

      column.addEventListener('dragover', event => {
        if (!dragged) return;
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
        clearIndicator();
        const before = beforeCard(event.clientY);
        indicator = before ?? column;
        indicator.classList.add(before ? 'drop-before' : 'drop-end');
      });
      column.addEventListener('dragleave', event => {
        if (event.relatedTarget instanceof Node && column.contains(event.relatedTarget)) return;
        clearIndicator();
      });
      column.addEventListener('drop', event => {
        if (!dragged) return;
        event.preventDefault();
        const before = beforeCard(event.clientY)?.dataset.cardId;
        const { side: from, item } = dragged;
        dragged = undefined;
        clearIndicator();
        actions.move(from, item.id, side, columnIndex, before);
      });
    });

    items.forEach((item, index) => {
      const card = makeCard(item, sheet, side, actions);
      card.addEventListener('dragstart', event => {
        if (!event.dataTransfer) return;
        dragged = { side, item };
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('application/x-notesheet-card', item.id);
        card.classList.add('dragging');
        container.classList.add('drag-active');
      });
      card.addEventListener('dragend', () => {
        dragged = undefined;
        clearIndicator();
        card.classList.remove('dragging');
        container.classList.remove('drag-active');
      });
      columns[getItemColumn(item, index, settings.columns)].append(card);
    });

    grid.append(...columns);
    body.append(grid);
    if (!items.length) {
      const empty = element('div', 'paper-empty');
      empty.append(element('span', 'empty-mark', '+'), element('p', '', 'No cards on this side yet'),
        button('Add a card', () => actions.add(side), 'text-button'));
      body.append(empty);
    }
    pageEl.append(pageHeader, body);
    stage.append(pageEl);
    panel.append(header, stage);
    container.append(panel);
  }
  container.classList.remove('drag-active');
}

export function fitPages(container: HTMLElement, settings: NotesheetSettings): Side[] {
  const overflowing: Side[] = [];
  const printing = window.matchMedia('print').matches;
  for (const panel of Array.from(container.querySelectorAll<HTMLElement>('.page-panel'))) {
    const stage = panel.querySelector<HTMLElement>('.paper-stage')!;
    const paper = panel.querySelector<HTMLElement>('.sheet-paper')!;
    const body = panel.querySelector<HTMLElement>('.paper-body')!;
    const grid = panel.querySelector<HTMLElement>('.paper-grid')!;
    const columns = Array.from(grid.querySelectorAll<HTMLElement>('.paper-column'));
    if (!printing) {
      const width = parseFloat(getComputedStyle(paper).width);
      const zoom = String(Math.min(1, Math.max(0.36, (stage.clientWidth - 2) / width)));
      if (paper.style.zoom !== zoom) paper.style.zoom = zoom;
    }
    const { height } = fitColumns(grid, columns, body.clientHeight, settings.autoFitPage !== false);
    const wideContent = Array.from(grid.querySelectorAll<HTMLElement>('.katex-display, .paper-card-body'))
      .some(node => node.scrollWidth > node.clientWidth + 2);
    if (height > body.clientHeight + 1 || wideContent) overflowing.push(panel.dataset.side as Side);
  }
  return overflowing;
}
