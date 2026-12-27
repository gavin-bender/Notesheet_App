import { getNotesheetPayload } from '../storage/NotesheetFormat';
import { readNoteBlocks } from '../sync/NoteBlocks';
import { createDefaultNotesheetData, DEFAULT_NOTESHEET_SETTINGS } from '../types';
import type { NotesheetCategory, NotesheetData, NotesheetItem, NotesheetSettings } from '../types';

export type Side = 'front' | 'back';
export const sides: Side[] = ['front', 'back'];
export const sideNames = { front: 'Front', back: 'Back' };

export function newId(): string {
  return crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-');
}

export function newSheet(title = 'Untitled notesheet', layout?: NotesheetSettings): NotesheetData {
  const sheet = createDefaultNotesheetData(title);
  sheet.id = newId();
  if (layout) sheet.settings = { ...layout };
  sheet.settings.showSourceLinks = false;
  return sheet;
}

export function newCard(title: string, content: string, column: number, categoryId?: string): NotesheetItem {
  const now = Date.now();
  return {
    id: newId(),
    title,
    content,
    column,
    categoryId,
    order: now,
    updatedAt: now,
    sourceFile: '',
    blockId: ''
  };
}

function record(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  return {};
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function within(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function color(value: unknown): string | undefined {
  return typeof value === 'string' && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value) ? value : undefined;
}

export function readSettings(value: unknown): NotesheetSettings {
  const settings = record(value);
  const defaults = DEFAULT_NOTESHEET_SETTINGS;
  return {
    pageSize: settings.pageSize === 'a4' ? 'a4' : 'letter',
    orientation: settings.orientation === 'landscape' ? 'landscape' : 'portrait',
    columns: Math.round(within(settings.columns, 1, 4, defaults.columns)),
    fontSize: within(settings.fontSize, 6, 12, defaults.fontSize),
    lineHeight: within(settings.lineHeight, 1, 1.5, defaults.lineHeight),
    margins: settings.margins === 'tight' || settings.margins === 'normal' ? settings.margins : 'compact',
    density: settings.density === 'normal' ? 'normal' : 'compact',
    autoFitPage: flag(settings.autoFitPage, true),
    showBorders: flag(settings.showBorders, defaults.showBorders),
    showCardBackground: flag(settings.showCardBackground, false),
    showCardTitles: flag(settings.showCardTitles, defaults.showCardTitles),
    showSourceLinks: false,
    showPageNumbers: flag(settings.showPageNumbers, defaults.showPageNumbers),
    showCategoryTitles: flag(settings.showCategoryTitles, defaults.showCategoryTitles)
  };
}

function readCategories(values: unknown[]): NotesheetCategory[] {
  const seen = new Set<string>();
  return values.map(record).flatMap(category => {
    const id = text(category.id);
    const name = text(category.name).trim();
    if (!id || !name || seen.has(id)) return [];
    seen.add(id);
    return [{ id, name, color: color(category.color) ?? '#64748b' }];
  });
}

export function readSheet(source: string, fallbackTitle = 'Imported notesheet'): NotesheetData {
  const trimmed = source.trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(getNotesheetPayload(trimmed) ?? trimmed);
  } catch {
    throw new Error('This notesheet file could not be read.');
  }
  const data = record(parsed);
  if (!Array.isArray(data.pages) || (data.version !== undefined && data.version !== 1)) {
    throw new Error('This file does not contain a supported Notesheet sheet.');
  }

  const sheet = newSheet(text(data.title).trim() || fallbackTitle);
  sheet.id = text(data.id) || sheet.id;
  sheet.settings = readSettings(data.settings);
  if (Array.isArray(data.categories)) sheet.categories = readCategories(data.categories);

  const pages = data.pages.map(record);
  const seen = new Set<string>();
  for (const page of pages) {
    if (page.id !== 'front' && page.id !== 'back' && Array.isArray(page.items) && page.items.length) {
      throw new Error('This sheet has cards on extra pages. Move them to the front or back before importing.');
    }
  }
  for (const page of sheet.pages) {
    const matches = pages.filter(candidate => candidate.id === page.id);
    if (matches.length > 1 || (matches.length === 1 && !Array.isArray(matches[0].items))) {
      throw new Error('This notesheet has an invalid front or back page.');
    }
    const items: unknown[] = Array.isArray(matches[0]?.items) ? matches[0].items : [];
    page.items = items.map((value, index) => {
      const item = record(value);
      if (typeof item.content !== 'string') throw new Error('This notesheet has a card without Markdown content.');
      const column = typeof item.column === 'number' && Number.isInteger(item.column)
        && item.column >= 0 && item.column < sheet.settings.columns ? item.column : index % sheet.settings.columns;
      const card = newCard(text(item.title), item.content, column, text(item.categoryId) || undefined);
      const id = text(item.id);
      if (id && !seen.has(id)) card.id = id;
      seen.add(card.id);
      card.color = color(item.color);
      card.order = typeof item.order === 'number' ? item.order : card.order;
      card.updatedAt = typeof item.updatedAt === 'number' ? item.updatedAt : card.updatedAt;
      return card;
    });
  }
  return sheet;
}

export function isNotesheetFile(filename: string, source: string): boolean {
  return /(?:\.notesheet(?:\.md|\.markdown)?|\.json)$/i.test(filename) || getNotesheetPayload(source) !== undefined;
}

export function markdownCards(source: string): { title: string; content: string }[] {
  const cards: { title: string; content: string }[] = [];
  let title = '';
  for (const block of readNoteBlocks(source)) {
    const heading = /^#{1,6}[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/u.exec(block.content);
    if (heading) {
      if (title) cards.push({ title, content: '' });
      title = heading[1].trim();
    } else {
      cards.push({ title, content: block.content });
      title = '';
    }
  }
  if (title) cards.push({ title, content: '' });
  return cards;
}
