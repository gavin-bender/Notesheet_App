import type { NotesheetData, NotesheetItem, NotesheetSettings } from '../types';
import { getItemColumn } from '../view/CardPlacement';
import { cardDisplayContent, cleanCardTitle } from '../view/CardText';
import { fitColumns } from '../view/PageFit';
import { createCardDrag } from './cardDrag';
import { button, element } from './dom';
import { makeIcon } from './icons';
import { renderIconText, renderMarkdown } from './markdown';
import { sideNames, sides } from './sheets';
import type { Side } from './sheets';

interface PageActions {
  add(side: Side): void;
  edit(side: Side, item: NotesheetItem): void;
  move(from: Side, id: string, to: Side, column: number, before?: string): void;
}

const margins = { tight: '0.2in', compact: '0.3in', normal: '0.5in' };

function makeCard(
  item: NotesheetItem, sheet: NotesheetData,
  repeatedCategory: boolean, repeatedTitle: boolean
) {
  const card = element('article', 'paper-card');
  const category = sheet.categories.find(entry => entry.id === item.categoryId);
  const accent = category?.color ?? item.color;
  if (accent) card.style.setProperty('--card-accent', accent);
  if (category && sheet.settings.showCategoryTitles && !repeatedCategory) {
    const label = element('div', 'paper-category');
    label.innerHTML = renderIconText(category.name);
    card.append(label);
  }
  const displayTitle = cleanCardTitle(item.title ?? '', true);
  if (displayTitle && sheet.settings.showCardTitles && !repeatedTitle) {
    const heading = element('h3', 'paper-card-title');
    heading.innerHTML = renderIconText(displayTitle);
    card.append(heading);
  }
  if (item.content) {
    const body = element('div', 'paper-card-body');
    body.innerHTML = renderMarkdown(cardDisplayContent(item.content, displayTitle, sheet.settings.showCardTitles));
    card.append(body);
  }
  return card;
}

function addCardControls(card: HTMLElement, item: NotesheetItem, side: Side, actions: PageActions) {
  card.dataset.cardId = item.id;
  card.draggable = true;
  const handle = element('span', 'card-drag-handle');
  handle.title = 'Drag to move this card';
  handle.setAttribute('aria-hidden', 'true');
  const grip = makeIcon('grip-vertical');
  if (grip) handle.append(grip);
  card.prepend(handle);
  const name = cleanCardTitle(item.title ?? '') || 'Markdown card';
  const edit = button('Edit', () => actions.edit(side, item), 'card-edit');
  edit.setAttribute('aria-label', `Edit ${name}`);
  card.append(edit);
  card.addEventListener('click', event => {
    if (event.target instanceof Element && !event.target.closest('a, button, .card-drag-handle') && !window.getSelection()?.toString()) {
      actions.edit(side, item);
    }
  });
  return { card, handle, name, side, id: item.id };
}

function makePaper(sheet: NotesheetData, side: Side) {
  const settings = sheet.settings;
  const paper = settings.pageSize === 'a4' ? ['210mm', '297mm'] : ['8.5in', '11in'];
  const [width, height] = settings.orientation === 'landscape' ? paper.reverse() : paper;

  const items = sheet.pages.find(page => page.id === side)?.items ?? [];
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
  if (settings.showPageNumbers) pageHeader.append(element('span', 'paper-side', `Page ${sides.indexOf(side) + 1} · ${sideNames[side]}`));
  const body = element('div', 'paper-body');
  const grid = element('div', 'paper-grid');
  grid.style.gridTemplateColumns = `repeat(${settings.columns}, minmax(0, 1fr))`;
  const columns = Array.from({ length: settings.columns }, () => element('div', 'paper-column'));
  const cards: { card: HTMLElement; item: NotesheetItem }[] = [];

  const itemsByColumn: NotesheetItem[][] = columns.map(() => []);
  items.forEach((item, index) => itemsByColumn[getItemColumn(item, index, settings.columns)].push(item));
  itemsByColumn.forEach((columnItems, columnIndex) => columnItems.forEach((item, row) => {
    const neighbors = [columnItems[row - 1], itemsByColumn[columnIndex - 1]?.[row]];
    const title = cleanCardTitle(item.title ?? '').toLowerCase();
    const repeatedCategory = !!item.categoryId && neighbors.some(neighbor => neighbor?.categoryId === item.categoryId);
    const repeatedTitle = !!title && neighbors.some(neighbor => cleanCardTitle(neighbor?.title ?? '').toLowerCase() === title);
    const card = makeCard(item, sheet, repeatedCategory, repeatedTitle);
    columns[columnIndex].append(card);
    cards.push({ card, item });
  }));
  grid.append(...columns);
  body.append(grid);
  pageEl.append(pageHeader, body);
  return { pageEl, body, columns, cards };
}

export function renderThumbnail(sheet: NotesheetData): HTMLElement[] {
  return sides.map(side => makePaper(sheet, side).pageEl);
}

export function renderPages(container: HTMLElement, sheet: NotesheetData, actions: PageActions): () => void {
  container.replaceChildren();
  const drag = createCardDrag(container, actions.move);

  for (const side of sides) {
    const { pageEl, body, columns, cards } = makePaper(sheet, side);
    const panel = element('section', 'page-panel');
    panel.dataset.side = side;
    const header = element('div', 'page-panel-header');
    const label = element('div', 'page-caption');
    label.append(element('h2', '', sideNames[side]));
    const count = element('span', 'card-count', `${cards.length} ${cards.length === 1 ? 'card' : 'cards'}`);
    label.append(count);
    const add = button('+ Add card', () => actions.add(side), 'add-card');
    add.setAttribute('aria-label', `Add card to ${sideNames[side].toLowerCase()}`);
    header.append(label, add);
    const stage = element('div', 'paper-stage');

    drag.bindPage(pageEl, columns, side);
    for (const { card, item } of cards) drag.bindCard(addCardControls(card, item, side, actions));

    if (!cards.length) {
      const empty = element('div', 'paper-empty');
      empty.append(element('span', 'empty-mark', '+'), element('p', '', 'No cards on this side yet'),
        button('Add a card', () => actions.add(side), 'text-button'));
      body.append(empty);
    }
    stage.append(pageEl);
    panel.append(header, stage);
    container.append(panel);
  }
  return drag.cancel;
}

export function fitPages(container: HTMLElement, settings: NotesheetSettings, previewZoom?: number): Side[] {
  const overflowing: Side[] = [];
  const printing = window.matchMedia('print').matches;
  for (const panel of Array.from(container.querySelectorAll<HTMLElement>('.page-panel'))) {
    const stage = panel.querySelector<HTMLElement>('.paper-stage')!;
    const paper = panel.querySelector<HTMLElement>('.sheet-paper')!;
    const body = panel.querySelector<HTMLElement>('.paper-body')!;
    const grid = panel.querySelector<HTMLElement>('.paper-grid')!;
    const columns = Array.from(grid.querySelectorAll<HTMLElement>('.paper-column'));
    if (!printing && !stage.clientWidth) continue;
    if (!printing) {
      const width = parseFloat(getComputedStyle(paper).width);
      const zoom = String(previewZoom ?? Math.min(1, Math.max(0.36, (stage.clientWidth - 2) / width)));
      if (paper.style.zoom !== zoom) {
        paper.style.zoom = zoom;
        paper.style.setProperty('--paper-display-zoom', zoom);
      }
    }
    const { height } = fitColumns(grid, columns, body.clientHeight, settings.autoFitPage !== false);
    const wideContent = Array.from(grid.querySelectorAll<HTMLElement>('.katex-display, .paper-card-body'))
      .some(node => node.scrollWidth > node.clientWidth + 2);
    if (height > body.clientHeight + 1 || wideContent) overflowing.push(panel.dataset.side as Side);
  }
  return overflowing;
}
