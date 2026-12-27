import { App, TFile, Notice } from 'obsidian';
import { BlockManager } from './BlockManager';
import { NoteBlock, uniqueNoteBlock } from './NoteBlocks';
import { NotesheetData, NotesheetItem } from '../types';
import { NotesheetStore } from '../storage/NotesheetStore';

export interface NotesheetSyncSubscriber {
  getNotesheetData(): NotesheetData | null;
  getNotesheetFile(): TFile | null;
  onItemExternalUpdate(pageId: string, item: NotesheetItem): void;
  saveData(): Promise<void>;
}

export class SyncManager {
  private app: App;
  private blockManager: BlockManager;
  private store: NotesheetStore;
  private subscribers: Set<NotesheetSyncSubscriber> = new Set();
  private pendingSyncs = new Map<TFile, number>();
  private unloaded = false;

  constructor(app: App, blockManager: BlockManager, store: NotesheetStore) {
    this.app = app;
    this.blockManager = blockManager;
    this.store = store;
  }

  public unload(): void {
    this.unloaded = true;
    this.pendingSyncs.forEach(timer => window.clearTimeout(timer));
    this.pendingSyncs.clear();
    this.subscribers.clear();
  }

  public registerSubscriber(subscriber: NotesheetSyncSubscriber): void {
    this.subscribers.add(subscriber);
  }

  public unregisterSubscriber(subscriber: NotesheetSyncSubscriber): void {
    this.subscribers.delete(subscriber);
  }

  /**
   * Called whenever any file in vault is modified.
   */
  public onFileModified(file: TFile): void {
    if (this.unloaded || this.store.isNotesheetFile(file) || file.extension !== 'md') return;

    window.clearTimeout(this.pendingSyncs.get(file));
    const timer = window.setTimeout(() => {
      void this.handleFileModify(file, timer).catch(error => {
        console.error('Could not refresh linked Notesheet cards:', error);
      }).finally(() => {
        if (this.pendingSyncs.get(file) === timer) this.pendingSyncs.delete(file);
      });
    }, 350);
    this.pendingSyncs.set(file, timer);
  }

  private async handleFileModify(file: TFile, timer: number): Promise<void> {
    let blocks: NoteBlock[] | undefined;

    // Check all active subscribers (open Notesheet views)
    for (const subscriber of this.subscribers) {
      const data = subscriber.getNotesheetData();
      if (!data) continue;

      let sheetModified = false;

      for (const page of data.pages) {
        for (const item of page.items) {
          if (item.sourceFile === file.path && item.blockId) {
            // Lazy load content once per file
            if (!blocks) {
              blocks = this.blockManager.readBlocks(await this.app.vault.read(file));
            }
            if (this.pendingSyncs.get(file) !== timer) return;
            if (subscriber.getNotesheetData() !== data) break;

            const currentBlockText = uniqueNoteBlock(blocks, item.blockId)?.content;
            if (currentBlockText !== undefined && currentBlockText !== item.content) {
              item.content = currentBlockText;
              item.updatedAt = Date.now();
              sheetModified = true;
              subscriber.onItemExternalUpdate(page.id, item);
            }
          }
        }
      }

      if (sheetModified && subscriber.getNotesheetData() === data) {
        await subscriber.saveData();
      }
    }
  }

  /**
   * Syncs card content edited directly inside the Notesheet back to the source note.
   */
  public async syncCardToSourceNote(item: NotesheetItem, newContent: string, expectedContent = item.content): Promise<boolean> {
    if (!item.sourceFile || !item.blockId) {
      // Standalone card, nothing to sync to note
      return true;
    }

    const file = this.app.vault.getAbstractFileByPath(item.sourceFile);
    if (!(file instanceof TFile)) {
      new Notice(`Notesheet: Could not find source note "${item.sourceFile}".`);
      return false;
    }

    try {
      const { blockId } = item;
      await this.blockManager.modifySource(file, content =>
        this.blockManager.updateBlockInContent(content, blockId, newContent, expectedContent)
      );
      return true;
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Could not update the source block.';
      new Notice(`Could not sync "${file.basename}". ${detail}`);
      return false;
    }
  }

  /**
   * Refreshes all cards in a notesheet from their current source files.
   */
  public async refreshNotesheetFromSources(data: NotesheetData): Promise<boolean> {
    let changed = false;
    const sources = new Map<TFile, NoteBlock[]>();

    for (const page of data.pages) {
      for (const item of page.items) {
        if (!item.sourceFile || !item.blockId) continue;

        const file = this.app.vault.getAbstractFileByPath(item.sourceFile);
        if (file instanceof TFile) {
          try {
            let blocks = sources.get(file);
            if (!blocks) {
              blocks = this.blockManager.readBlocks(await this.app.vault.read(file));
              sources.set(file, blocks);
            }
            const blockText = uniqueNoteBlock(blocks, item.blockId)?.content;
            if (blockText !== undefined && blockText !== item.content) {
              item.content = blockText;
              item.updatedAt = Date.now();
              changed = true;
            }
          } catch (e) {
            console.error(`Error reading ${item.sourceFile}:`, e);
          }
        }
      }
    }

    return changed;
  }
}
