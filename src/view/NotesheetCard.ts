import { onUiAction } from '../utils/uiAction';
import { App, Component, MarkdownRenderer, Notice, TFile, setIcon, Menu } from 'obsidian';
import { NotesheetItem, NotesheetSettings, NotesheetCategory } from '../types';
import { SyncManager } from '../sync/SyncManager';
import { renderTextWithIcons } from './IconRenderer';
import { openIconPickerForElement } from './IconPickerHelper';
import { normalizeCodeLanguages, highlightCodeBlocks } from './CodeHighlightHelper';
import { formatStandaloneMath } from './MathFormatting';
import { CardImagePicker, imageFileAccept, importCardImage, isImageFile } from './CardImages';

export interface CardActionCallbacks {
  onUpdate: (item: NotesheetItem) => Promise<void>;
  onDelete: (item: NotesheetItem) => Promise<void>;
  onMoveOrder: (item: NotesheetItem, direction: 'up' | 'down') => Promise<void>;
  onMovePage: (item: NotesheetItem) => Promise<void>;
  onCategoryChange: (item: NotesheetItem, categoryId?: string) => Promise<void>;
  onOpenCategoryManager?: () => void;
}

export interface CardRenderOptions {
  hideCategoryBanner?: boolean;
  hideCardTitle?: boolean;
  startInEditMode?: boolean;
  notesheetFile?: TFile | null;
  otherPageName?: string;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
}

export class NotesheetCard {
  private app: App;
  private component: Component;
  private syncManager: SyncManager;
  private item: NotesheetItem;
  private settings: NotesheetSettings;
  private categories: NotesheetCategory[];
  private callbacks: CardActionCallbacks;
  private options: CardRenderOptions;
  private cardEl: HTMLElement;
  private isEditing = false;

  constructor(
    app: App,
    component: Component,
    syncManager: SyncManager,
    item: NotesheetItem,
    settings: NotesheetSettings,
    categories: NotesheetCategory[],
    callbacks: CardActionCallbacks,
    options?: CardRenderOptions
  ) {
    this.app = app;
    this.component = component;
    this.syncManager = syncManager;
    this.item = item;
    this.settings = settings;
    this.categories = categories;
    this.callbacks = callbacks;
    this.options = options || {};
    if (this.options.startInEditMode) {
      this.isEditing = true;
    }
  }

  public getIsEditing(): boolean {
    return this.isEditing;
  }

  private get markdownSourcePath(): string {
    return this.item.sourceFile || this.options.notesheetFile?.path || '';
  }

  public startEditing(focus = true): void {
    if (this.isEditing) return;
    this.isEditing = true;
    if (this.cardEl) {
      this.cardEl.setAttribute('draggable', 'false');
      this.cardEl.addClass('is-editing');
      this.renderEditMode();
      if (focus) {
        window.setTimeout(() => {
          const titleInput = this.cardEl?.querySelector<HTMLInputElement>('.notesheet-card-title-input');
          if (titleInput) {
            titleInput.focus();
            titleInput.select();
          }
        }, 50);
      }
    }
  }

  public render(container: HTMLElement): HTMLElement {
    const category = this.categories.find(c => c.id === this.item.categoryId);

    const hasBorder = this.settings.showBorders;
    const hasBg = Boolean(this.settings.showCardBackground);
    this.cardEl = container.createDiv({
      cls: `notesheet-card ${hasBorder ? 'has-border' : 'no-border'} ${hasBg ? 'has-background' : 'no-background'} ${category ? 'has-category' : ''} ${this.isEditing ? 'is-editing' : ''}`
    });
    this.cardEl.dataset.itemId = this.item.id;
    this.cardEl.setAttribute('draggable', this.isEditing ? 'false' : 'true');
    this.cardEl.addEventListener('dblclick', (event) => {
      const target = event.target as Element;
      if (this.isEditing || target.closest('button, a, .notesheet-card-drag-handle')) return;
      event.preventDefault();
      event.stopPropagation();
      this.startEditing(true);
    });

    if (category) {
      this.cardEl.style.setProperty('--card-cat-color', category.color);
    } else {
      this.cardEl.style.removeProperty('--card-cat-color');
    }

    if (this.isEditing) {
      this.renderEditMode();
      if (this.options.startInEditMode) {
        window.setTimeout(() => {
          const titleInput = this.cardEl?.querySelector<HTMLInputElement>('.notesheet-card-title-input');
          if (titleInput) {
            titleInput.focus();
            titleInput.select();
          }
        }, 50);
      }
    } else {
      this.renderViewMode();
    }

    return this.cardEl;
  }

  public moveTo(container: HTMLElement, callbacks: CardActionCallbacks, options: CardRenderOptions): HTMLElement {
    const headingsChanged = this.options.hideCategoryBanner !== options.hideCategoryBanner ||
      this.options.hideCardTitle !== options.hideCardTitle;
    this.callbacks = callbacks;
    this.options = options;
    if (headingsChanged && !this.isEditing) {
      this.cardEl.querySelectorAll(':scope > .notesheet-category-banner, :scope > .notesheet-card-header')
        .forEach(el => el.remove());
      const body = this.cardEl.querySelector(':scope > .notesheet-card-body');
      this.renderHeadings(this.cleanFormatting(this.item.title || '', true));
      if (body) this.cardEl.appendChild(body);
    }
    container.appendChild(this.cardEl);
    return this.cardEl;
  }

  private renderHeadings(displayTitle: string): void {
    const category = this.categories.find(c => c.id === this.item.categoryId);

    // Optional Category Title Header Banner (if category exists, showCategoryTitles is enabled, and not suppressed by adjacency)
    if (category && this.settings.showCategoryTitles && !this.options.hideCategoryBanner) {
      const banner = this.cardEl.createDiv({ cls: 'notesheet-category-banner' });
      banner.style.setProperty('--notesheet-category-tint', `${category.color}18`);

      const dot = banner.createSpan({ cls: 'category-color-dot' });
      dot.style.backgroundColor = category.color;

      const title = banner.createSpan({ cls: 'category-banner-title' });
      renderTextWithIcons(title, category.name);
    }

    // Top action bar
    const headerEl = this.cardEl.createDiv({ cls: 'notesheet-card-header' });

    const headerLeft = headerEl.createDiv({ cls: 'notesheet-card-header-left' });
    const dragHandle = headerLeft.createSpan({ cls: 'notesheet-card-drag-handle' });
    setIcon(dragHandle, 'grip-vertical');
    dragHandle.title = 'Drag to move card within or between pages';
    dragHandle.setAttribute('aria-hidden', 'true');

    const hasVisibleTitle = Boolean(this.settings.showCardTitles && displayTitle && !this.options.hideCardTitle);

    if (hasVisibleTitle) {
      this.cardEl.removeClass('has-no-title');
      const titleEl = headerLeft.createSpan({ cls: 'notesheet-card-title' });
      renderTextWithIcons(titleEl, displayTitle);
      titleEl.title = this.cleanFormatting(displayTitle, false);
    } else {
      this.cardEl.addClass('has-no-title');
    }

    const actions = headerEl.createDiv({ cls: 'notesheet-card-actions' });
    const cardName = this.cleanFormatting(displayTitle, false) || 'untitled card';
    const editBtn = actions.createEl('button', {
      cls: 'notesheet-btn-icon',
      attr: { type: 'button', 'aria-label': `Edit ${cardName}`, title: 'Edit card' }
    });
    setIcon(editBtn, 'pencil');
    editBtn.addEventListener('click', () => this.startEditing(true));

    const moreBtn = actions.createEl('button', {
      cls: 'notesheet-btn-icon',
      attr: {
        type: 'button',
        'aria-label': `Actions for ${cardName}`,
        'aria-haspopup': 'menu',
        title: 'More card actions'
      }
    });
    setIcon(moreBtn, 'more-horizontal');
    moreBtn.addEventListener('click', () => this.openCardMenu(moreBtn));
  }

  private renderViewMode(): void {
    this.cardEl.empty();
    const displayTitle = this.cleanFormatting(this.item.title || '', true);
    this.renderHeadings(displayTitle);

    // Card Body: Render Markdown (with duplicate title stripped if header already shows it)
    const bodyEl = this.cardEl.createDiv({ cls: 'notesheet-card-body' });
    const displayContent = this.getDisplayContent(
      this.item.content,
      displayTitle,
      this.settings.showCardTitles
    );
    const contentToRender = formatStandaloneMath(normalizeCodeLanguages(displayContent));

    const stripCodeActions = () => {
      if (!bodyEl.isConnected) return;
      bodyEl.querySelectorAll(
        'pre button, .copy-code-button, button.copy-code-button, div.copy-code-button, .code-block-action, .copy-code-button-text, .code-block-flair, pre [class*="copy" i], [aria-label*="copy" i], [title*="copy" i], div[aria-label*="copy" i]'
      ).forEach((el) => {
        if (el.tagName === 'BUTTON' || el.classList.contains('copy-code-button') || el.classList.contains('code-block-action') || el.getAttribute('aria-label')?.toLowerCase().includes('copy') || !el.classList.contains('notesheet-card-body')) {
          el.remove();
        }
      });
    };

    if (typeof MutationObserver !== 'undefined') {
      const observer = new MutationObserver(() => {
        stripCodeActions();
      });
      observer.observe(bodyEl, { childList: true, subtree: true });
    }

    void MarkdownRenderer.render(
      this.app,
      contentToRender,
      bodyEl,
      this.markdownSourcePath,
      this.component
    ).then(() => {
      stripCodeActions();
      window.requestAnimationFrame(stripCodeActions);
      window.setTimeout(stripCodeActions, 50);
      if (bodyEl.isConnected) void highlightCodeBlocks(bodyEl);
    }).catch((error: unknown) => console.error('Could not render the Notesheet card:', error));
  }

  /**
   * Cleans icon shortcodes, markdown markers, and trailing punctuation from titles.
   */
  private cleanFormatting(text: string, preserveShortcodes = false): string {
    if (!text) return '';
    let res = text
      .replace(/^#{1,6}\s+/, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/_([^_]+)_/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/[:\s-]+$/, '')
      .trim();

    if (!preserveShortcodes) {
      res = res.replace(/:[a-zA-Z0-9_-]+:\s*/g, '').trim();
    }

    return res;
  }

  /**
   * Strips duplicate leading title lines from the card body when the header displays it.
   */
  private getDisplayContent(content: string, title?: string, showTitleHeader = true): string {
    if (!content) return '';
    if (!showTitleHeader || !title) return content;

    const lines = content.trimStart().split('\n');
    if (lines.length <= 1) {
      return content;
    }
    if (/^(?:\$|\\boxed[ \t]*\{)/.test(lines[0]) || lines[0].includes('![')) return content;

    const cleanFirstLine = this.cleanFormatting(lines[0], false).toLowerCase();
    const cleanTitle = this.cleanFormatting(title, false).toLowerCase();

    if (cleanFirstLine && cleanTitle) {
      if (
        cleanFirstLine === cleanTitle ||
        cleanFirstLine.startsWith(cleanTitle) ||
        cleanTitle.startsWith(cleanFirstLine)
      ) {
        const rest = lines.slice(1).join('\n').trim();
        if (rest.length > 0) {
          return rest;
        }
      }
    }

    return content;
  }

  private showMenu(menu: Menu, anchor: HTMLButtonElement): void {
    const { left, bottom } = anchor.getBoundingClientRect();
    menu.setUseNativeMenu?.(false);
    menu.showAtPosition({ x: left, y: bottom }, anchor.ownerDocument);
  }

  private openCardMenu(anchor: HTMLButtonElement): void {
    const menu = new Menu();
    if (this.item.sourceFile) {
      menu.addItem(item => item.setTitle('Open source note').setIcon('file-text').onClick(() => this.openSourceNote()));
    }

    menu.addItem(item => item.setTitle('Change category').setIcon('tag').onClick(() => {
      window.setTimeout(() => {
        if (anchor.isConnected) this.openCategoryMenu(anchor);
      }, 0);
    }));

    menu.addSeparator();
    if (this.options.otherPageName) {
      menu.addItem(item => item.setTitle(`Move to ${this.options.otherPageName}`)
        .setIcon('arrow-right').onClick(() => this.callbacks.onMovePage(this.item)));
    }
    menu.addItem(item => item.setTitle('Move up').setIcon('chevron-up')
      .setDisabled(!this.options.canMoveUp).onClick(() => this.callbacks.onMoveOrder(this.item, 'up')));
    menu.addItem(item => item.setTitle('Move down').setIcon('chevron-down')
      .setDisabled(!this.options.canMoveDown).onClick(() => this.callbacks.onMoveOrder(this.item, 'down')));

    menu.addSeparator();
    menu.addItem(item => item.setTitle('Remove from notesheet').setIcon('trash-2')
      .onClick(() => this.callbacks.onDelete(this.item)));
    this.showMenu(menu, anchor);
  }

  private openCategoryMenu(anchor: HTMLButtonElement): void {
    const menu = new Menu();

    menu.addItem(item => {
      item
        .setTitle('None (No Category)')
        .setChecked(!this.item.categoryId)
        .onClick(async () => {
          this.item.categoryId = undefined;
          await this.callbacks.onCategoryChange(this.item, undefined);
        });
    });

    menu.addSeparator();

    for (const cat of this.categories) {
      menu.addItem(item => {
        item
          .setTitle(cat.name)
          .setChecked(this.item.categoryId === cat.id)
          .onClick(async () => {
            this.item.categoryId = cat.id;
            await this.callbacks.onCategoryChange(this.item, cat.id);
          });
      });
    }

    if (this.callbacks.onOpenCategoryManager) {
      menu.addSeparator();
      menu.addItem(item => {
        item
          .setTitle('Manage categories')
          .setIcon('palette')
          .onClick(() => {
            this.callbacks.onOpenCategoryManager?.();
          });
      });
    }

    this.showMenu(menu, anchor);
  }

  private renderEditMode(): void {
    this.cardEl.empty();
    this.cardEl.setAttribute('draggable', 'false');
    this.cardEl.addClass('is-editing');

    const editWrapper = this.cardEl.createDiv({ cls: 'notesheet-card-edit-wrapper' });

    // Top inputs: Title & Category Selector
    const inputsRow = editWrapper.createDiv({ cls: 'notesheet-card-inputs-row' });

    const titleInput = inputsRow.createEl('input', {
      type: 'text',
      cls: 'notesheet-card-title-input',
      value: this.item.title || ''
    });
    titleInput.placeholder = 'Card title (optional)';
    titleInput.setAttribute('aria-label', 'Card title');

    const catSelect = inputsRow.createEl('select', { cls: 'notesheet-select', attr: { 'aria-label': 'Category' } });
    const defaultOpt = catSelect.createEl('option', { text: '-- No Category --', value: '' });
    if (!this.item.categoryId) defaultOpt.selected = true;

    for (const cat of this.categories) {
      const opt = catSelect.createEl('option', { text: `● ${cat.name}`, value: cat.id });
      if (this.item.categoryId === cat.id) opt.selected = true;
    }

    // Source note notification (Sync info shown in edit mode)
    const linked = Boolean(this.item.sourceFile && this.item.blockId);
    if (linked) {
      const syncInfo = editWrapper.createEl('button', {
        cls: 'notesheet-sync-notice',
        attr: { type: 'button' }
      });
      setIcon(syncInfo, 'refresh-cw');
      const filename = this.item.sourceFile.split('/').pop()?.replace('.md', '') || this.item.sourceFile;
      syncInfo.createSpan({
        text: ` Live-linked to "${filename}". Changes will update note.`
      });
      syncInfo.title = `Source note: ${this.item.sourceFile} (Click to open note)`;
      syncInfo.addEventListener('click', onUiAction(() => this.openSourceNote()));
    }

    const textareaToolbar = editWrapper.createDiv({ cls: 'notesheet-card-textarea-toolbar' });
    const insertBtn = textareaToolbar.createEl('button', {
      cls: 'notesheet-btn-toolbar notesheet-insert-button',
      text: 'Insert',
      attr: { type: 'button', 'aria-haspopup': 'menu' }
    });
    setIcon(insertBtn.createSpan(), 'chevron-down');
    const imageInput = textareaToolbar.createEl('input', { type: 'file' });
    imageInput.hidden = true;
    imageInput.accept = imageFileAccept;
    imageInput.multiple = true;

    const shortcutHint = textareaToolbar.createSpan({ cls: 'notesheet-toolbar-hint' });
    shortcutHint.setText('Shift+Enter to save');

    // Markdown Textarea
    const textarea = editWrapper.createEl('textarea', {
      cls: 'notesheet-card-textarea',
      attr: { 'aria-label': 'Card content' }
    });
    textarea.value = this.item.content;
    textarea.rows = Math.min(15, Math.max(3, this.item.content.split('\n').length + 1));

    const insertImages = (files: TFile[]) => {
      if (!files.length || !editWrapper.isConnected) return;
      const embeds = files.map(file => `!${this.app.fileManager.generateMarkdownLink(file, this.markdownSourcePath)}`);
      const { value, selectionStart, selectionEnd } = textarea;
      const lineBefore = value.slice(0, selectionStart).split('\n').pop() ?? '';
      const atLineEnd = selectionEnd === value.length || value[selectionEnd] === '\n';
      // Leave a standalone equation or closing fence intact when appending an image.
      const preserveLine = atLineEnd && (lineBefore.trimEnd().endsWith('$$') ||
        /^ {0,3}(?:`{3,}|~{3,})\s*$/.test(lineBefore) || formatStandaloneMath(lineBefore) !== lineBefore);
      textarea.setRangeText(`${preserveLine ? '\n' : ''}${embeds.join(' ')}`, selectionStart, selectionEnd, 'end');
      textarea.focus();
    };

    let importingImages = false;
    const importImages = async (images: File[]) => {
      if (!images.length || importingImages || saveBtn.disabled || !editWrapper.isConnected) return;
      importingImages = true;
      insertBtn.disabled = saveBtn.disabled = cancelBtn.disabled = true;
      textarea.readOnly = true;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const attachments: TFile[] = [];
      try {
        for (const image of images) {
          if (!editWrapper.isConnected) break;
          if (!isImageFile(image.name)) {
            new Notice(`Notesheet: Unsupported image format for "${image.name}".`);
            continue;
          }
          try {
            attachments.push(await importCardImage(this.app, image, this.markdownSourcePath));
          } catch {
            new Notice(`Notesheet: Could not import "${image.name}".`);
          }
        }
        textarea.setSelectionRange(start, end);
        insertImages(attachments);
      } finally {
        textarea.readOnly = false;
        insertBtn.disabled = saveBtn.disabled = cancelBtn.disabled = false;
        importingImages = false;
      }
    };

    insertBtn.addEventListener('click', () => {
      const menu = new Menu();
      const pickIcon = (target: HTMLInputElement | HTMLTextAreaElement) => {
        window.setTimeout(() => {
          if (editWrapper.isConnected) void openIconPickerForElement(this.app, target);
        }, 0);
      };
      menu.addItem(item => item.setTitle('Icon in title').setIcon('smile').onClick(() => pickIcon(titleInput)));
      menu.addItem(item => item.setTitle('Icon in content').setIcon('sparkles').onClick(() => pickIcon(textarea)));
      menu.addSeparator();
      menu.addItem(item => item.setTitle('Image from vault').setIcon('image').onClick(() => {
        window.setTimeout(() => {
          if (editWrapper.isConnected) new CardImagePicker(this.app, file => insertImages([file])).open();
        }, 0);
      }));
      menu.addItem(item => item.setTitle('Upload image from device').setIcon('upload').onClick(() => imageInput.click()));
      this.showMenu(menu, insertBtn);
    });
    imageInput.addEventListener('change', () => {
      const images = Array.from(imageInput.files ?? []);
      imageInput.value = '';
      void importImages(images);
    });
    textarea.addEventListener('paste', (event) => {
      const images = Array.from(event.clipboardData?.files ?? []).filter(file => file.type.startsWith('image/'));
      if (!images.length) return;
      event.preventDefault();
      void importImages(images);
    });

    // Hotkey & inline :: triggers for titleInput and textarea
    const handleKeydown = (e: KeyboardEvent, el: HTMLInputElement | HTMLTextAreaElement) => {
      // Shift+Enter, Cmd+Enter, or Ctrl+Enter finishes edit and saves
      if (e.key === 'Enter' && (e.shiftKey || e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        e.stopPropagation();
        void handleSave();
        return;
      }

      // Enter in Title input finishes edit and saves
      if (el === titleInput && e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        void handleSave();
        return;
      }

      // Cmd+I / Ctrl+I to open icon picker
      if ((e.metaKey || e.ctrlKey) && (e.key === 'i' || e.key === 'I')) {
        e.preventDefault();
        if (el !== textarea || !importingImages) void openIconPickerForElement(this.app, el);
      }
    };

    const handleInput = (e: Event, el: HTMLInputElement | HTMLTextAreaElement) => {
      const cursor = el.selectionStart ?? el.value.length;
      const textBefore = el.value.substring(0, cursor);
      if (textBefore.endsWith('::')) {
        void openIconPickerForElement(this.app, el);
      }
    };

    titleInput.addEventListener('keydown', (e) => handleKeydown(e, titleInput));
    titleInput.addEventListener('input', (e) => handleInput(e, titleInput));
    textarea.addEventListener('keydown', (e) => handleKeydown(e, textarea));
    textarea.addEventListener('input', (e) => handleInput(e, textarea));

    // Save and Cancel button bar
    const btnRow = editWrapper.createDiv({ cls: 'notesheet-card-edit-buttons' });

    const cancelBtn = btnRow.createEl('button', { text: 'Cancel', attr: { type: 'button' } });
    cancelBtn.addEventListener('click', () => {
      this.isEditing = false;
      this.cardEl.setAttribute('draggable', 'true');
      this.cardEl.removeClass('is-editing');
      this.renderViewMode();
    });

    const saveBtn = btnRow.createEl('button', {
      text: linked ? 'Save & Sync' : 'Save card',
      cls: 'mod-cta',
      attr: { type: 'button' }
    });

    let initialContent = textarea.value.trim();
    const handleSave = async () => {
      if (saveBtn.disabled) return;
      const newContent = textarea.value.trim();
      const newTitle = titleInput.value.trim();
      const newCatId = catSelect.value || undefined;

      const contentChanged = newContent !== initialContent;
      saveBtn.disabled = true;
      cancelBtn.disabled = true;
      try {
        if (contentChanged && linked) {
          saveBtn.setText('Syncing…');
          const ok = await this.syncManager.syncCardToSourceNote(this.item, newContent, initialContent);
          if (!ok) return;
        }

        this.item.title = newTitle;
        if (contentChanged) this.item.content = newContent;
        initialContent = newContent;
        this.item.categoryId = newCatId;
        this.item.updatedAt = Date.now();
        await this.callbacks.onUpdate(this.item);
      } catch (error) {
        console.error('Could not save the Notesheet card:', error);
        new Notice('Could not save the card. Your edits are still open.');
        return;
      } finally {
        saveBtn.disabled = false;
        cancelBtn.disabled = false;
        saveBtn.setText(linked ? 'Save & Sync' : 'Save card');
      }

      this.isEditing = false;
      this.cardEl.setAttribute('draggable', 'true');
      this.cardEl.removeClass('is-editing');
      this.renderViewMode();
    };

    saveBtn.addEventListener('click', onUiAction(handleSave));

    window.setTimeout(() => {
      if (this.item.title === 'New Card' || !this.item.title) {
        titleInput.focus();
        titleInput.select();
      } else {
        textarea.focus();
      }
    }, 50);
  }

  private async openSourceNote(): Promise<void> {
    if (!this.item.sourceFile) return;

    const file = this.app.vault.getAbstractFileByPath(this.item.sourceFile);
    if (file instanceof TFile) {
      if (this.item.blockId) {
        await this.app.workspace.openLinkText(`${file.path}#^${this.item.blockId}`, this.markdownSourcePath, false);
      } else {
        await this.app.workspace.getLeaf(false).openFile(file);
      }
    } else {
      new Notice(`Could not find "${this.item.sourceFile}".`);
    }
  }

  public updateContent(content: string): void {
    this.item.content = content;
    if (!this.isEditing && this.cardEl) {
      this.renderViewMode();
    }
  }
}
