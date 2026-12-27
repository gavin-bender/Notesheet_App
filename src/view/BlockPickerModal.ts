import { onUiAction } from '../utils/uiAction';
import { App, Modal, TFile, Setting, Notice } from 'obsidian';
import { BlockManager } from '../sync/BlockManager';
import { NotesheetItem } from '../types';

export class BlockPickerModal extends Modal {
  private blockManager: BlockManager;
  private onSelectBlock: (item: NotesheetItem, targetPageId: string) => Promise<void>;
  private targetPageId: string;
  private files: TFile[] = [];
  private selectionVersion = 0;
  private linking = false;

  constructor(
    app: App,
    blockManager: BlockManager,
    defaultTargetPageId: string,
    onSelectBlock: (item: NotesheetItem, targetPageId: string) => Promise<void>
  ) {
    super(app);
    this.blockManager = blockManager;
    this.targetPageId = defaultTargetPageId;
    this.onSelectBlock = onSelectBlock;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass('notesheet-picker-modal');

    contentEl.createEl('h2', { text: 'Import Block from Vault Note' });

    // Target page selection
    new Setting(contentEl)
      .setName('Target Page')
      .setDesc('Select which page of the notesheet to place this block')
      .addDropdown(dd => {
        dd.addOption('front', 'Page 1 (Front)');
        dd.addOption('back', 'Page 2 (Back)');
        dd.setValue(this.targetPageId);
        dd.onChange(val => {
          this.targetPageId = val;
        });
      });

    // File selection
    this.files = this.app.vault.getMarkdownFiles().filter(f => !f.name.endsWith('.notesheet.md'));

    const fileSetting = new Setting(contentEl)
      .setName('Select Source Note')
      .setDesc('Pick a note to extract formulas, definitions, or blocks from');

    const selectEl = fileSetting.controlEl.createEl('select', { cls: 'dropdown' });
    selectEl.createEl('option', { text: '-- Choose a note --', value: '' });

    for (const file of this.files) {
      selectEl.createEl('option', { text: file.path, value: file.path });
    }

    const blocksContainer = contentEl.createDiv({ cls: 'notesheet-picker-blocks' });

    selectEl.addEventListener('change', onUiAction(async () => {
      const selection = ++this.selectionVersion;
      blocksContainer.empty();
      const file = this.app.vault.getAbstractFileByPath(selectEl.value);
      if (!(file instanceof TFile)) return;

      try {
        const source = await this.app.vault.read(file);
        if (selection === this.selectionVersion) this.renderBlocks(file, source, blocksContainer);
      } catch (error) {
        if (selection === this.selectionVersion) new Notice('Could not read "' + file.basename + '".');
        console.error('Could not read the Notesheet source note:', error);
      }
    }));
  }

  private renderBlocks(file: TFile, source: string, container: HTMLElement): void {
    container.createEl('h3', { text: `Blocks & Sections in "${file.basename}"` });
    const extracted = this.blockManager.readBlocks(source);

    if (extracted.length === 0) {
      container.createEl('p', { text: 'No content blocks found in this note.' });
      return;
    }

    const listEl = container.createDiv({ cls: 'notesheet-picker-list' });

    for (const blk of extracted) {
      const title = this.blockManager.inferTitle(blk.content, file.basename);
      const cardEl = listEl.createDiv({ cls: 'notesheet-picker-card' });
      const topBar = cardEl.createDiv({ cls: 'notesheet-picker-card-top' });
      topBar.createEl('strong', { text: title });

      if (blk.blockId) {
        topBar.createSpan({ text: `^${blk.blockId}`, cls: 'notesheet-badge' });
      }

      const snippetEl = cardEl.createEl('pre', { cls: 'notesheet-picker-snippet' });
      snippetEl.setText(blk.content.length > 200 ? blk.content.substring(0, 197) + '...' : blk.content);

      const addBtn = cardEl.createEl('button', {
        text: 'Add linked block',
        cls: 'mod-cta'
      });

      addBtn.addEventListener('click', onUiAction(async () => {
        if (this.linking) return;
        this.linking = true;
        addBtn.disabled = true;
        const target = this.targetPageId;
        try {
          const blockId = await this.blockManager.linkBlock(file, source, blk);
          const newItem: NotesheetItem = {
            id: 'item-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
            sourceFile: file.path,
            blockId,
            title,
            content: blk.content,
            column: 0,
            order: Date.now(),
            updatedAt: Date.now()
          };

          await this.onSelectBlock(newItem, target);
          new Notice(`Added "${title}" to ${target === 'front' ? 'Page 1 (Front)' : 'Page 2 (Back)'}`);
          this.close();
        } catch (error) {
          new Notice(error instanceof Error ? error.message : 'Could not link the source block.');
        } finally {
          addBtn.disabled = false;
          this.linking = false;
        }
      }));
    }
  }

  onClose() {
    this.selectionVersion++;
    const { contentEl } = this;
    contentEl.empty();
  }
}
