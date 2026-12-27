import { App, ItemView, WorkspaceLeaf, TFile, Notice, setIcon, Modal, Setting, ViewStateResult } from 'obsidian';
import { NotesheetData, NotesheetItem, NotesheetPage, createDefaultNotesheetData } from '../types';
import { NotesheetStore } from '../storage/NotesheetStore';
import { SyncManager, NotesheetSyncSubscriber } from '../sync/SyncManager';
import { BlockManager } from '../sync/BlockManager';
import { NotesheetToolbar, PageView, SheetSide } from './Toolbar';
import { NotesheetCard } from './NotesheetCard';
import { BlockPickerModal } from './BlockPickerModal';
import { CategoryManagerModal } from './CategoryManagerModal';
import { PrintPreviewModal } from './PrintPreviewModal';
import { fitColumns } from './PageFit';
import { makeTracePrintPage } from './TracePrint';

export const NOTESHEET_VIEW_TYPE = 'notesheet-view';
export type PrintMode = 'standard' | 'trace';

const PRINT_MARGINS_INCHES = { tight: 0.2, compact: 0.3, normal: 0.5 };
const CARD_DRAG_TYPE = 'application/x-obsidian-notesheet-card';

function getItemColumn(item: NotesheetItem, index: number, columns: number): number {
  return Number.isInteger(item.column) && item.column >= 0 && item.column < columns
    ? item.column
    : index % columns;
}

export class NotesheetView extends ItemView implements NotesheetSyncSubscriber {
  private store: NotesheetStore;
  private syncManager: SyncManager;
  private blockManager: BlockManager;
  private data: NotesheetData;
  private currentFile: TFile | null = null;
  public file: TFile | null = null;
  private pageView: PageView = 'both';
  private draggedCard: { page: NotesheetPage; id: string } | null = null;
  private dropIndicator: HTMLElement | null = null;
  private cardComponents: Map<string, NotesheetCard> = new Map();
  private initialEditCardId: string | null = null;
  private pageObservers: ResizeObserver[] = [];

  private get paperMarginInches(): number {
    return PRINT_MARGINS_INCHES[this.data.settings.margins] ?? PRINT_MARGINS_INCHES.compact;
  }

  private isAnyCardEditing(): boolean {
    for (const card of this.cardComponents.values()) {
      if (card.getIsEditing()) return true;
    }
    return false;
  }

  constructor(
    leaf: WorkspaceLeaf,
    store: NotesheetStore,
    syncManager: SyncManager,
    blockManager: BlockManager
  ) {
    super(leaf);
    this.store = store;
    this.syncManager = syncManager;
    this.blockManager = blockManager;
    this.data = createDefaultNotesheetData();
    this.navigation = true;
  }

  getViewType(): string {
    return NOTESHEET_VIEW_TYPE;
  }

  getDisplayText(): string {
    return this.data?.title || this.currentFile?.basename.replace(/\.notesheet$/, '') || 'Exam Notesheet';
  }

  getIcon(): string {
    return 'file-spreadsheet';
  }

  public getState(): Record<string, unknown> {
    const state = super.getState();
    state.file = this.currentFile?.path;
    return state;
  }

  public async setState(state: any, result?: ViewStateResult): Promise<void> {
    if (result) {
      await super.setState(state, result);
    } else {
      await super.setState(state);
    }

    if (state?.file) {
      const file = this.app.vault.getAbstractFileByPath(state.file);
      if (file instanceof TFile) {
        await this.setFile(file);
      }
    }
  }

  async onload() {
    super.onload();
    this.syncManager.registerSubscriber(this);
    window.addEventListener('beforeprint', this.handleBeforePrint);
    window.addEventListener('afterprint', this.handleAfterPrint);

    // Add view action icon to switch to raw markdown if desired
    this.addAction('file-code', 'Open as markdown', () => {
      this.openAsMarkdown();
    });
  }

  async onunload() {
    window.removeEventListener('beforeprint', this.handleBeforePrint);
    window.removeEventListener('afterprint', this.handleAfterPrint);
    this.clearCardDrag();
    this.pageObservers.forEach(obs => obs.disconnect());
    this.pageObservers = [];
    this.cleanPrintContainer();
    this.syncManager.unregisterSubscriber(this);
    super.onunload();
  }

  public getNotesheetData(): NotesheetData | null {
    return this.data;
  }

  public getNotesheetFile(): TFile | null {
    return this.currentFile;
  }

  public async setFile(file: TFile): Promise<void> {
    if (this.currentFile?.path !== file.path) this.pageView = 'both';
    this.currentFile = file;
    this.file = file;
    this.data = await this.store.loadNotesheet(file);
    await this.render();
    (this.leaf as any).updateHeader?.();
  }

  public onFileRenamed(file: TFile): void {
    this.currentFile = file;
    this.file = file;
    (this.leaf as any).updateHeader?.();
  }

  public async openAsMarkdown(): Promise<void> {
    if (!this.currentFile) return;
    const file = this.currentFile;
    const leaf = this.leaf;
    (leaf as any)._notesheetViewMode = 'markdown';
    await leaf.setViewState({
      type: 'markdown',
      state: { file: file.path },
      active: true
    });
  }

  public async saveData(): Promise<void> {
    if (this.currentFile) {
      await this.store.saveNotesheet(this.currentFile, this.data);
    }
  }

  public onItemExternalUpdate(pageId: string, item: NotesheetItem): void {
    const cardComp = this.cardComponents.get(item.id);
    if (cardComp) {
      cardComp.updateContent(item.content);
    }
  }

  public async addItem(item: NotesheetItem, targetPageId = 'front'): Promise<void> {
    let page = this.data.pages.find(p => p.id === targetPageId);
    if (!page) {
      page = this.data.pages[0];
    }
    if (page) {
      page.items.push(item);
      await this.saveData();
      await this.render();
    }
  }

  public async render(): Promise<void> {
    const container = this.containerEl.children[1] as HTMLElement;
    container.empty();
    container.addClass('notesheet-view-root');
    container.removeClass('density-compact', 'density-normal');
    container.addClass(`density-${this.data.settings.density || 'compact'}`);

    // Dynamic CSS variables for typography and density
    container.style.setProperty('--notesheet-font-size', `${this.data.settings.fontSize}pt`);
    container.style.setProperty('--notesheet-columns', `${this.data.settings.columns}`);

    // Toolbar
    const toolbar = new NotesheetToolbar(this.data, this.pageView, {
      onSettingChange: async () => {
        container.removeClass('density-compact', 'density-normal');
        container.addClass(`density-${this.data.settings.density || 'compact'}`);
        container.style.setProperty('--notesheet-font-size', `${this.data.settings.fontSize}pt`);
        container.style.setProperty('--notesheet-columns', `${this.data.settings.columns}`);
        await this.saveData();
        this.renderPages(pagesWrapper);
      },
      onAddCard: (side) => this.promptAddCard(side),
      onOpenPicker: (side) => this.openBlockPicker(side),
      onPrintPreview: () => {
        new PrintPreviewModal(this.app, this.data, this).open();
      },
      onPageViewChange: (view) => {
        this.pageView = view;
        this.updatePageVisibility(pagesWrapper);
        pagesWrapper.scrollTop = 0;
      },
      onSyncAll: async () => {
        const changed = await this.syncManager.refreshNotesheetFromSources(this.data);
        if (changed) {
          await this.saveData();
          new Notice('Notesheet: Refreshed all cards from source notes.');
        } else {
          new Notice('Notesheet: All cards are up to date.');
        }
        await this.render();
      },
      onTitleChange: async (newTitle) => {
        this.data.title = newTitle;
        pagesWrapper.querySelectorAll('.footer-title').forEach(el => el.setText(newTitle));
        await this.saveData();
        (this.leaf as any).updateHeader?.();
      },
      onOpenCategoryManager: () => {
        new CategoryManagerModal(this.app, this.data, async () => {
          await this.saveData();
          await this.render();
        }).open();
      }
    });

    toolbar.render(container);

    // Pages scroll wrapper
    const pagesWrapper = container.createDiv({ cls: 'notesheet-pages-wrapper' });
    this.renderPages(pagesWrapper);
  }

  private renderPages(container: HTMLElement): void {
    this.clearCardDrag();
    this.pageObservers.forEach(obs => obs.disconnect());
    this.pageObservers = [];
    container.empty();
    this.cardComponents.clear();

    for (const page of this.data.pages) {
      this.renderSinglePage(container, page);
    }

    this.updatePageVisibility(container);
  }

  private updatePageVisibility(container: HTMLElement): void {
    for (const page of Array.from(container.querySelectorAll<HTMLElement>(':scope > .notesheet-page-sheet'))) {
      page.hidden = this.pageView !== 'both' && page.dataset.pageId !== this.pageView;
      if (!page.hidden) this.updatePageFit(page);
    }
  }

  private clearCardDrag(): void {
    this.draggedCard = null;
    this.dropIndicator?.remove();
    this.dropIndicator = null;
  }

  private getCardDropPlacement(columns: HTMLElement[], x: number, y: number, draggedId: string) {
    const bounds = columns.map(col => col.getBoundingClientRect());
    const distance = (rect: DOMRect) => Math.max(rect.left - x, x - rect.right, 0);
    const column = bounds.reduce((closest, rect, index) =>
      distance(rect) < distance(bounds[closest]) ? index : closest, 0);
    const columnBounds = bounds[column];
    let previousBottom: number | undefined;
    for (const card of Array.from(columns[column].querySelectorAll<HTMLElement>(':scope > .notesheet-card'))) {
      if (card.dataset.itemId === draggedId) continue;
      // Client rectangles include the grid's Fit Page zoom.
      const rect = card.getBoundingClientRect();
      if (y < (rect.top + rect.bottom) / 2) {
        return {
          column,
          columnBounds,
          beforeId: card.dataset.itemId,
          markerY: previousBottom === undefined ? rect.top : (previousBottom + rect.top) / 2
        };
      }
      previousBottom = rect.bottom;
    }
    return { column, columnBounds, beforeId: undefined, markerY: previousBottom ?? columnBounds.top };
  }

  private moveCard(
    source: NotesheetPage,
    id: string,
    target: NotesheetPage,
    column: number,
    beforeId?: string
  ): boolean {
    const fromIndex = source.items.findIndex(item => item.id === id);
    if (fromIndex === -1) return false;
    const columns = Math.max(1, this.data.settings.columns);
    const item = source.items[fromIndex];
    if (source === target && getItemColumn(item, fromIndex, columns) === column) {
      const nextItem = source.items.find((candidate, index) =>
        index > fromIndex && getItemColumn(candidate, index, columns) === column);
      if (nextItem?.id === beforeId) return false;
    }

    // Legacy cards can resolve their column from array position. Keep their
    // visible columns stable when a drop shifts those positions.
    const affectedPages = new Set([source, target]);
    const previousColumns = new Map<NotesheetItem, number>();
    for (const page of affectedPages) {
      page.items.forEach((candidate, index) => {
        if (candidate !== item) previousColumns.set(candidate, getItemColumn(candidate, index, columns));
      });
    }

    item.column = column;
    source.items.splice(fromIndex, 1);
    const beforeIndex = target.items.findIndex(candidate => candidate.id === beforeId);
    target.items.splice(beforeIndex === -1 ? target.items.length : beforeIndex, 0, item);

    for (const page of affectedPages) {
      page.items.forEach((candidate, index) => {
        const previousColumn = previousColumns.get(candidate);
        if (previousColumn !== undefined && previousColumn !== getItemColumn(candidate, index, columns)) {
          candidate.column = previousColumn;
        }
      });
    }
    return true;
  }

  private renderSinglePage(container: HTMLElement, page: NotesheetPage): void {
    const pageSheet = container.createDiv({
      cls: `notesheet-page-sheet paper-${this.data.settings.pageSize} margin-${this.data.settings.margins}`,
      attr: { id: `notesheet-page-${page.id}`, 'data-page-id': page.id }
    });

    // Page Header (Front / Back label and card count)
    const pageHeader = pageSheet.createDiv({ cls: 'notesheet-page-header' });
    const headerLeft = pageHeader.createDiv({ cls: 'page-header-left' });
    headerLeft.createSpan({ text: page.name, cls: 'page-title' });

    const count = page.items.length;
    pageHeader.createSpan({
      text: `${count} card${count !== 1 ? 's' : ''}`,
      cls: 'page-stats'
    });

    // Page Columns Grid
    const columnsGrid = pageSheet.createDiv({
      cls: `notesheet-columns-grid cols-${this.data.settings.columns}`
    });

    if (page.items.length === 0) {
      const emptyNotice = columnsGrid.createDiv({ cls: 'notesheet-empty-state' });
      const icon = emptyNotice.createSpan();
      setIcon(icon, 'sparkles');
      emptyNotice.createEl('h3', { text: `No cards on ${page.name} yet` });
      emptyNotice.createEl('p', {
        text: 'Drag a card here or import a block from a note.'
      });

      const quickImportBtn = emptyNotice.createEl('button', {
        text: 'Import from Note',
        cls: 'mod-cta'
      });
      quickImportBtn.addEventListener('click', () => this.openBlockPicker(page.id));
    }

    // Distribute cards into columns (balanced)
    const numCols = Math.max(1, this.data.settings.columns);
    const colContainers: HTMLElement[] = [];

    for (let c = 0; c < numCols; c++) {
      const colEl = columnsGrid.createDiv({ cls: 'notesheet-column' });
      colEl.style.gridColumnStart = String(c + 1);
      colContainers.push(colEl);
    }

    pageSheet.addEventListener('dragover', (e) => {
      if (!this.draggedCard || !e.dataTransfer?.types.includes(CARD_DRAG_TYPE)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';

      const { columnBounds, markerY } = this.getCardDropPlacement(
        colContainers, e.clientX, e.clientY, this.draggedCard.id
      );
      if (!this.dropIndicator) {
        this.dropIndicator = pageSheet.createDiv({ cls: 'notesheet-drop-indicator' });
      } else if (this.dropIndicator.parentElement !== pageSheet) {
        pageSheet.appendChild(this.dropIndicator);
      }
      const pageBounds = pageSheet.getBoundingClientRect();
      this.dropIndicator.style.left = `${(columnBounds.left - pageBounds.left) / pageBounds.width * 100}%`;
      this.dropIndicator.style.width = `${columnBounds.width / pageBounds.width * 100}%`;
      this.dropIndicator.style.top = `${(markerY - pageBounds.top) / pageBounds.height * 100}%`;
    });

    pageSheet.addEventListener('dragleave', (e) => {
      if (this.dropIndicator?.parentElement === pageSheet && !pageSheet.contains(e.relatedTarget as Node | null)) {
        this.dropIndicator.remove();
      }
    });

    pageSheet.addEventListener('drop', async (e) => {
      const dragged = this.draggedCard;
      if (!dragged || e.dataTransfer?.getData(CARD_DRAG_TYPE) !== dragged.id) return;
      e.preventDefault();
      const { column, beforeId } = this.getCardDropPlacement(colContainers, e.clientX, e.clientY, dragged.id);
      this.clearCardDrag();
      if (this.moveCard(dragged.page, dragged.id, page, column, beforeId)) {
        this.renderPages(container);
        await this.saveData();
      }
    });

    // Helper to clean title for adjacency comparison
    const cleanTitle = (t?: string) => {
      if (!t) return '';
      return t
        .replace(/:[a-zA-Z0-9_-]+:\s*/g, '')
        .replace(/^#{1,6}\s+/, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/_([^_]+)_/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/[:\s-]+$/, '')
        .trim()
        .toLowerCase();
    };

    // Group items into their respective columns
    const itemsByCol: NotesheetItem[][] = Array.from({ length: numCols }, () => []);
    page.items.forEach((item, index) => {
      itemsByCol[getItemColumn(item, index, numCols)].push(item);
    });

    const otherSide = page.id === 'front' ? 'back' : 'front';
    const otherPage = this.data.pages.find(candidate => candidate.id === otherSide);

    // Render cards column by column with LR to TD adjacency deduplication (Highest left title wins)
    for (let c = 0; c < numCols; c++) {
      const targetCol = colContainers[c];
      const colItems = itemsByCol[c];

      for (let r = 0; r < colItems.length; r++) {
        const item = colItems[r];

        // Adjacency check for Category Title:
        // Highest left title wins:
        // 1. Top neighbor (TD): item directly above in same column
        // 2. Left neighbor (LR): item directly to left in column c - 1
        let hideCategoryBanner = false;
        if (item.categoryId) {
          if (r > 0 && colItems[r - 1].categoryId === item.categoryId) {
            hideCategoryBanner = true;
          } else if (c > 0 && r < itemsByCol[c - 1].length && itemsByCol[c - 1][r].categoryId === item.categoryId) {
            hideCategoryBanner = true;
          }
        }

        // Adjacency check for Card Title:
        let hideCardTitle = false;
        const currentTitle = cleanTitle(item.title);
        if (currentTitle) {
          if (r > 0 && cleanTitle(colItems[r - 1].title) === currentTitle) {
            hideCardTitle = true;
          } else if (c > 0 && r < itemsByCol[c - 1].length && cleanTitle(itemsByCol[c - 1][r].title) === currentTitle) {
            hideCardTitle = true;
          }
        }

        const cardComp = new NotesheetCard(
          this.app,
          this,
          this.syncManager,
          item,
          this.data.settings,
          this.data.categories,
          {
            onUpdate: async (updatedItem) => {
              const idx = page.items.findIndex(it => it.id === updatedItem.id);
              if (idx !== -1) {
                page.items[idx] = updatedItem;
              }
              await this.saveData();
            },
            onDelete: async (deletedItem) => {
              page.items = page.items.filter(it => it.id !== deletedItem.id);
              await this.saveData();
              await this.render();
              new Notice(`Removed "${deletedItem.title || 'Card'}" from notesheet.`);
            },
            onMoveOrder: async (movedItem, direction) => {
              if (direction === 'up' ? r === 0 : r === colItems.length - 1) return;
              const before = direction === 'up' ? colItems[r - 1] : colItems[r + 2];
              if (this.moveCard(page, movedItem.id, page, c, before?.id)) {
                this.renderPages(container);
                await this.saveData();
              }
            },
            onMovePage: async (movedItem) => {
              if (otherPage && this.moveCard(page, movedItem.id, otherPage, c)) {
                this.renderPages(container);
                await this.saveData();
                new Notice(`Moved to ${otherPage.name}.`);
              }
            },
            onCategoryChange: async (catItem, categoryId) => {
              catItem.categoryId = categoryId;
              await this.saveData();
              await this.render();
            },
            onOpenCategoryManager: () => {
              new CategoryManagerModal(this.app, this.data, async () => {
                await this.saveData();
                await this.render();
              }).open();
            }
          },
          {
            hideCategoryBanner,
            hideCardTitle,
            otherPageName: otherPage && (otherSide === 'front' ? 'Front' : 'Back'),
            canMoveUp: r > 0,
            canMoveDown: r < colItems.length - 1,
            notesheetFile: this.currentFile,
            startInEditMode: this.initialEditCardId === item.id
          }
        );

        if (this.initialEditCardId === item.id) {
          this.initialEditCardId = null;
        }

        const cardEl = cardComp.render(targetCol);

        // Dragstart event for card: Disabled if editing
        cardEl.addEventListener('dragstart', (e) => {
          if (e.target !== cardEl || !e.dataTransfer) return;
          if (cardComp.getIsEditing() || this.isAnyCardEditing()) {
            e.preventDefault();
            return;
          }
          this.draggedCard = { page, id: item.id };
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData(CARD_DRAG_TYPE, item.id);
        });
        cardEl.addEventListener('dragend', () => this.clearCardDrag());

        this.cardComponents.set(item.id, cardComp);
      }
    }

    // Page Footer (for exam print verification)
    if (this.data.settings.showPageNumbers) {
      const pageFooter = pageSheet.createDiv({ cls: 'notesheet-page-footer' });
      pageFooter.createSpan({ text: this.data.title, cls: 'footer-title' });
      pageFooter.createSpan({
        text: page.id === 'front' ? 'Page 1 (Front)' : 'Page 2 (Back)',
        cls: 'footer-page-num'
      });
    }

    // Observe page resizing to keep scale and page boundaries strictly WYSIWYG
    const runFit = () => {
      this.updatePageFit(pageSheet);
    };

    if (typeof ResizeObserver !== 'undefined') {
      let rAF: number | null = null;
      const observer = new ResizeObserver(() => {
        if (rAF) cancelAnimationFrame(rAF);
        rAF = requestAnimationFrame(() => {
          runFit();
        });
      });
      observer.observe(pageSheet);
      // Math, images and synced edits can change content without resizing the paper.
      colContainers.forEach(col => observer.observe(col));
      this.pageObservers.push(observer);
    }
    setTimeout(runFit, 100);
    setTimeout(runFit, 300);
  }

  public updatePageFit(pageSheet: HTMLElement): void {
    const grid = pageSheet.querySelector<HTMLElement>('.notesheet-columns-grid');
    if (!grid || grid.clientWidth === 0) return;
    const headerEl = pageSheet.querySelector<HTMLElement>('.notesheet-page-header');
    const footerEl = pageSheet.querySelector<HTMLElement>('.notesheet-page-footer');
    const statsEl = pageSheet.querySelector<HTMLElement>('.page-stats');

    const paperHeight = this.data.settings.pageSize === 'a4' ? 297 * 96 / 25.4 : 11 * 96;
    const marginPx = this.paperMarginInches * 96;
    const headerH = headerEl ? headerEl.offsetHeight : 0;
    const footerH = footerEl ? footerEl.offsetHeight : 0;
    const headerGap = headerEl ? parseFloat(getComputedStyle(headerEl).marginBottom) || 0 : 0;
    const footerGap = footerEl ? parseFloat(getComputedStyle(footerEl).marginTop) || 0 : 0;
    const availableHeight = paperHeight - (marginPx * 2) - headerH - footerH - headerGap - footerGap - 6;

    const cols = Array.from(grid.querySelectorAll<HTMLElement>('.notesheet-column'));
    if (cols.length === 0) return;

    const itemCount = cols.reduce((acc, c) => acc + c.querySelectorAll('.notesheet-card').length, 0);
    const autoFit = this.data.settings.autoFitPage !== false;
    const { scale: targetScale, height: maxColH } = fitColumns(grid, cols, availableHeight, autoFit);

    if (maxColH > availableHeight + 1) {
      pageSheet.classList.add('is-overflowing');
      if (statsEl) {
        statsEl.setText(`${itemCount} cards • ⚠️ Overflows page (+${Math.ceil(maxColH - availableHeight)}px)`);
        statsEl.addClass('overflow-warn');
        statsEl.removeClass('fit-active');
      }
    } else if (autoFit && targetScale < 1) {
      pageSheet.classList.remove('is-overflowing');
      if (statsEl) {
        statsEl.setText(`${itemCount} cards • ${(targetScale * 100).toFixed(0)}% fit`);
        statsEl.removeClass('overflow-warn');
        statsEl.addClass('fit-active');
      }
    } else {
      pageSheet.classList.remove('is-overflowing');
      if (statsEl) {
        statsEl.setText(`${itemCount} card${itemCount !== 1 ? 's' : ''}`);
        statsEl.removeClass('overflow-warn', 'fit-active');
      }
    }
  }

  private openBlockPicker(side: string): void {
    new BlockPickerModal(this.app, this.blockManager, side, async (item, target) => {
      if (this.pageView !== 'both' && (target === 'front' || target === 'back')) this.pageView = target;
      await this.addItem(item, target);
      this.contentEl.querySelector(`[data-item-id="${CSS.escape(item.id)}"]`)?.scrollIntoView({ block: 'nearest' });
    }).open();
  }

  private async promptAddCard(side: SheetSide): Promise<void> {
    const targetPage = this.data.pages.find(p => p.id === side);
    if (!targetPage) return;

    const newItem: NotesheetItem = {
      id: 'item-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
      sourceFile: '',
      blockId: '',
      title: 'New Card',
      content: '',
      column: 0,
      order: Date.now(),
      updatedAt: Date.now()
    };

    targetPage.items.push(newItem);
    this.initialEditCardId = newItem.id;
    await this.saveData();
    await this.render();
  }

  private handleBeforePrint = () => {
    if (!document.body.querySelector(':scope > .notesheet-print-container')
        && this.app.workspace.getActiveViewOfType(NotesheetView) === this) {
      this.setupPrintContainer();
    }
  };

  private handleAfterPrint = () => {
    this.cleanPrintContainer();
  };

  public createPrintPageElements(): HTMLElement[] {
    const pages: HTMLElement[] = [];
    const pageEls = this.contentEl.querySelectorAll<HTMLElement>('.notesheet-page-sheet');
    pageEls.forEach((pageEl) => {
      const clone = pageEl.cloneNode(true) as HTMLElement;
      clone.hidden = false;
      clone.classList.remove('is-overflowing');
      clone.style.setProperty('--notesheet-paper-margin', `${this.paperMarginInches}in`);

      // Strip non-print controls (copy buttons, edit forms, drag handles, buttons)
      clone.querySelectorAll(
        'pre button, .copy-code-button, button.copy-code-button, div.copy-code-button, .code-block-action, .copy-code-button-text, .code-block-flair, [aria-label*="copy" i], [title*="copy" i], [class*="copy" i], .notesheet-card-actions, .notesheet-card-drag-handle, .notesheet-card-edit-wrapper, .notesheet-drop-indicator'
      ).forEach((el) => {
        if (el.tagName === 'BUTTON' || el.classList.contains('copy-code-button') || el.classList.contains('code-block-action') || el.getAttribute('aria-label')?.toLowerCase().includes('copy') || !el.classList.contains('notesheet-card-body')) {
          el.remove();
        }
      });

      // If card header is now empty (no title), remove it so it takes zero space
      clone.querySelectorAll('.notesheet-card-header').forEach((header) => {
        if (!header.querySelector('.notesheet-card-title') || header.textContent?.trim() === '') {
          header.remove();
        }
      });

      pages.push(clone);
    });
    return pages;
  }

  public preparePrintPage(page: HTMLElement, mode: PrintMode): void {
    this.updatePageFit(page);
    if (mode === 'trace') makeTracePrintPage(page);
  }

  public setupPrintContainer(mode: PrintMode = 'standard'): HTMLElement {
    this.cleanPrintContainer();
    const printContainer = document.body.createDiv({
      cls: `print notesheet-print-container notesheet-print-layout density-${this.data.settings.density || 'compact'}`
    });
    printContainer.style.setProperty('--notesheet-font-size', `${this.data.settings.fontSize}pt`);
    printContainer.style.setProperty('--notesheet-columns', `${this.data.settings.columns}`);

    // Inject dynamic @page style for margins and page size
    const dynamicStyle = document.createElement('style');
    dynamicStyle.id = 'notesheet-print-dynamic-style';
    dynamicStyle.textContent = `@page { size: ${this.data.settings.pageSize} portrait; margin: ${this.paperMarginInches}in; }`;
    document.head.appendChild(dynamicStyle);

    const pages = this.createPrintPageElements();
    // Print cards use the same content width and typography during measurement.
    printContainer.classList.add('notesheet-print-measuring');
    pages.forEach((pageEl) => {
      printContainer.appendChild(pageEl);
      this.preparePrintPage(pageEl, mode);
    });
    printContainer.classList.remove('notesheet-print-measuring');

    return printContainer;
  }

  public cleanPrintContainer(): void {
    document.body.querySelector(':scope > .notesheet-print-container')?.remove();
    document.getElementById('notesheet-print-dynamic-style')?.remove();
  }

  public printNotesheet(mode: PrintMode = 'standard'): void {
    new Notice(mode === 'trace' ? 'Notesheet: Preparing Trace Print…' : 'Notesheet: Preparing 2-page print & PDF export…');
    this.setupPrintContainer(mode);

    setTimeout(() => {
      let cleaned = false;
      const doCleanup = () => {
        if (cleaned) return;
        cleaned = true;
        this.cleanPrintContainer();
        window.removeEventListener('afterprint', doCleanup);
      };

      window.addEventListener('afterprint', doCleanup, { once: true });
      window.print();
      setTimeout(doCleanup, 5000);
    }, 150);
  }
}
