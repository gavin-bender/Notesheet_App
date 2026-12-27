import type { NotesheetData, NotesheetSettings } from '../types';
import { newId, readSettings, readSheet } from './sheets';

const prefix = 'notesheet:web:sheet:';
const activeKey = 'notesheet:web:active';
const defaultsKey = 'notesheet:web:default-layout';

export class LocalSheets {
  readonly sheets = new Map<string, NotesheetData>();
  private readonly revisions = new Map<string, string>();
  readonly unsaved = new Set<string>();
  activeId = '';
  defaultLayout?: NotesheetSettings;

  constructor() {
    try {
      const storage = window.localStorage;
      this.activeId = storage.getItem(activeKey) ?? '';
      for (let index = 0; index < storage.length; index++) {
        const key = storage.key(index);
        if (!key?.startsWith(prefix)) continue;
        const source = storage.getItem(key);
        if (!source) continue;
        this.remember(key.slice(prefix.length), source);
      }
    } catch (error) {
      console.warn('Browser storage is unavailable.', error);
    }
    try {
      const saved = window.localStorage.getItem(defaultsKey);
      if (saved) this.defaultLayout = readSettings(JSON.parse(saved));
    } catch (error) {
      console.warn('Could not read the default layout.', error);
    }
  }

  private remember(id: string, source: string): void {
    try {
      const sheet = readSheet(source);
      if (sheet.id === id) {
        this.sheets.set(id, sheet);
        this.revisions.set(id, source);
      }
    } catch (error) {
      console.warn('Could not open a saved notesheet.', error);
    }
  }

  select(id: string): void {
    this.activeId = id;
    try {
      window.localStorage.setItem(activeKey, id);
    } catch {
      // The active sheet still works in memory.
    }
  }

  saveDefaultLayout(settings: NotesheetSettings): boolean {
    try {
      window.localStorage.setItem(defaultsKey, JSON.stringify(settings));
      this.defaultLayout = { ...settings };
      return true;
    } catch (error) {
      console.warn('Could not save the default layout.', error);
      return false;
    }
  }

  save(sheet: NotesheetData): 'saved' | 'copy' | 'failed' {
    this.sheets.set(sheet.id, sheet);
    try {
      const storage = window.localStorage;
      const current = storage.getItem(prefix + sheet.id);
      const conflict = current !== (this.revisions.get(sheet.id) ?? null);
      const saved = conflict ? { ...sheet, id: newId() } : sheet;
      const revision = JSON.stringify(saved);
      storage.setItem(prefix + saved.id, revision);
      this.revisions.set(saved.id, revision);
      this.unsaved.delete(sheet.id);
      if (conflict) {
        this.sheets.delete(sheet.id);
        this.revisions.delete(sheet.id);
        if (current !== null) this.remember(sheet.id, current);
        sheet.id = saved.id;
        this.sheets.set(sheet.id, sheet);
        this.select(sheet.id);
      }
      return conflict ? 'copy' : 'saved';
    } catch (error) {
      this.unsaved.add(sheet.id);
      console.warn('Could not autosave the notesheet.', error);
      return 'failed';
    }
  }
}
