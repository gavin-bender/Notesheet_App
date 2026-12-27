import { App, Plugin, MarkdownView, Editor, TFile, Notice, WorkspaceLeaf, Modal, Setting } from 'obsidian';
import {
  PluginSettings,
  DEFAULT_PLUGIN_SETTINGS,
  NotesheetItem
} from './types';
import { NotesheetStore } from './storage/NotesheetStore';
import { loadNotesheetSettings } from './storage/PluginSettings';
import { BlockManager } from './sync/BlockManager';
import { SyncManager } from './sync/SyncManager';
import { NotesheetView, NOTESHEET_VIEW_TYPE } from './view/NotesheetView';
import { NotesheetSettingTab } from './settings/SettingsTab';
import { patchWorkspaceLeafOpenFile } from './utils/monkeyPatch';
import { FileExplorerDecorator } from './view/FileExplorerDecorator';
import { markdownNotesheetLeaves } from './utils/workspaceLeaf';
import { onUiAction } from './utils/uiAction';

export default class NotesheetPlugin extends Plugin {
  public settings: PluginSettings;
  public store: NotesheetStore;
  public blockManager: BlockManager;
  public syncManager: SyncManager;
  private settingsLoaded = false;
  public fileExplorerDecorator: FileExplorerDecorator;

  async onload() {
    await this.loadSettings();

    this.store = new NotesheetStore(this.app);
    this.blockManager = new BlockManager(this.app);
    this.syncManager = new SyncManager(this.app, this.blockManager, this.store);

    // Register Notesheet View
    this.registerView(
      NOTESHEET_VIEW_TYPE,
      (leaf: WorkspaceLeaf) => new NotesheetView(leaf, this.store, this.syncManager, this.blockManager)
    );

    // Register .notesheet file extension
    try {
      this.registerExtensions(['notesheet'], NOTESHEET_VIEW_TYPE);
    } catch {
      // Ignore if already registered
    }

    // Intercept opening files so clicking a notesheet in File Explorer loads NotesheetView
    this.register(patchWorkspaceLeafOpenFile(this));

    // Register Vault Modification listener for Two-Way Sync
    this.registerEvent(
      this.app.vault.on('modify', (file) => {
        if (file instanceof TFile) {
          this.syncManager.onFileModified(file);
        }
      })
    );

    // Decorate File Explorer and Quick Switcher with NOTESHEET filetype tags
    this.fileExplorerDecorator = new FileExplorerDecorator(this.app, this.store);
    this.fileExplorerDecorator.init();

    this.registerEvent(
      this.app.workspace.on('layout-change', () => this.fileExplorerDecorator.onLayoutChange())
    );

    // Watch for file rename and delete to update active paths, views, and file explorer tags
    this.registerEvent(
      this.app.vault.on('rename', async (file, oldPath) => {
        if (file instanceof TFile) {
          if (this.settings.activeNotesheetPath === oldPath) {
            this.settings.activeNotesheetPath = file.path;
            await this.saveSettings();
          }

          const leaves = this.app.workspace.getLeavesOfType(NOTESHEET_VIEW_TYPE);
          for (const leaf of leaves) {
            const v = leaf.view as NotesheetView;
            if (v.getNotesheetFile()?.path === oldPath) {
              v.onFileRenamed(file);
            }
          }

          this.fileExplorerDecorator.update();
        }
      })
    );

    this.registerEvent(
      this.app.vault.on('delete', async (file) => {
        if (file instanceof TFile) {
          if (this.settings.activeNotesheetPath === file.path) {
            this.settings.activeNotesheetPath = '';
            await this.saveSettings();
          }
          this.fileExplorerDecorator.update();
        }
      })
    );

    this.registerEvent(
      this.app.vault.on('create', () => {
        this.fileExplorerDecorator.update();
      })
    );

    // Safety net: when a notesheet file is opened in active leaf, ensure it renders in Notesheet view
    this.registerEvent(
      this.app.workspace.on('file-open', async (file) => {
        if (!file || !(file instanceof TFile)) return;
        if (this.store.isNotesheetFile(file)) {
          this.settings.activeNotesheetPath = file.path;
          await this.saveSettings();

          const activeLeaf = this.app.workspace.getActiveViewOfType(MarkdownView)?.leaf;
          if (activeLeaf && !markdownNotesheetLeaves.has(activeLeaf)) {
            await activeLeaf.setViewState({
              type: NOTESHEET_VIEW_TYPE,
              state: { file: file.path },
              active: true
            });
          }
        }
      })
    );

    // When Obsidian finishes loading layout, convert any already-open markdown tabs with notesheets
    this.app.workspace.onLayoutReady(() => {
      this.app.workspace.iterateAllLeaves((leaf) => {
        if (
          leaf.view instanceof MarkdownView &&
          leaf.view.file &&
          this.store.isNotesheetFile(leaf.view.file) &&
          !markdownNotesheetLeaves.has(leaf)
        ) {
          const file = leaf.view.file;
          onUiAction(() => leaf.setViewState({
            type: NOTESHEET_VIEW_TYPE,
            state: { file: file.path },
            active: leaf === this.app.workspace.getActiveViewOfType(MarkdownView)?.leaf
          }))();
        }
      });
    });

    // Ribbon icon: Open or create Notesheet
    this.addRibbonIcon('file-spreadsheet', 'Open Exam Notesheet', async () => {
      await this.openOrCreateNotesheet();
    });

    // Editor context menu items
    this.registerEvent(
      this.app.workspace.on('editor-menu', (menu, editor, view) => {
        const file = view.file;
        if (!file) return;

        if (this.store.isNotesheetFile(file)) {
          if (!(view instanceof MarkdownView)) return;
          menu.addItem((item) => {
            item
              .setTitle('Open in Notesheet View')
              .setIcon('file-spreadsheet')
              .onClick(async () => {
                markdownNotesheetLeaves.delete(view.leaf);
                await view.leaf.setViewState({
                  type: NOTESHEET_VIEW_TYPE,
                  state: { file: file.path },
                  active: true
                });
              });
          });
          return;
        }

        menu.addItem((item) => {
          item
            .setTitle('Notesheet: Add to Front (Page 1)')
            .setIcon('file-text')
            .onClick(async () => {
              await this.handleAddToNotesheet(editor, file, 'front');
            });
        });

        menu.addItem((item) => {
          item
            .setTitle('Notesheet: Add to Back (Page 2)')
            .setIcon('file-text')
            .onClick(async () => {
              await this.handleAddToNotesheet(editor, file, 'back');
            });
        });
      })
    );

    // File context menu (File Explorer right-click)
    this.registerEvent(
      this.app.workspace.on('file-menu', (menu, file, source, leaf) => {
        if (file instanceof TFile && this.store.isNotesheetFile(file)) {
          menu.addItem((item) => {
            item
              .setTitle('Open in Notesheet View')
              .setIcon('file-spreadsheet')
              .onClick(async () => {
                await this.openNotesheetFile(file);
              });
          });

          menu.addItem((item) => {
            item
              .setTitle('Open as Markdown')
              .setIcon('file-code')
              .onClick(async () => {
                const targetLeaf = leaf || this.app.workspace.getLeaf(false);
                markdownNotesheetLeaves.add(targetLeaf);
                await targetLeaf.setViewState({
                  type: 'markdown',
                  state: { file: file.path },
                  active: true
                });
              });
          });
        }
      })
    );

    // Register Commands
    this.addCommand({
      id: 'open-sheet',
      name: 'Open sheet',
      callback: async () => {
        await this.openOrCreateNotesheet();
      }
    });

    this.addCommand({
      id: 'create-sheet',
      name: 'Create exam sheet',
      callback: async () => {
        await this.promptCreateNewNotesheet();
      }
    });

    this.addCommand({
      id: 'toggle-sheet-view',
      name: 'Toggle between sheet and Markdown view',
      checkCallback: (checking: boolean) => {
        const activeLeaf =
          this.app.workspace.getActiveViewOfType(NotesheetView)?.leaf ||
          this.app.workspace.getActiveViewOfType(MarkdownView)?.leaf;
        if (!activeLeaf) return false;

        const currentFile = activeLeaf.view instanceof NotesheetView || activeLeaf.view instanceof MarkdownView
          ? activeLeaf.view.file
          : null;
        if (!currentFile || !this.store.isNotesheetFile(currentFile)) return false;

        if (!checking) {
          const openMarkdown = activeLeaf.view instanceof NotesheetView;
          if (openMarkdown) markdownNotesheetLeaves.add(activeLeaf);
          else markdownNotesheetLeaves.delete(activeLeaf);

          onUiAction(() => activeLeaf.setViewState({
            type: openMarkdown ? 'markdown' : NOTESHEET_VIEW_TYPE,
            state: { file: currentFile.path },
            active: true
          }))();
        }
        return true;
      }
    });

    this.addCommand({
      id: 'add-selection-to-front',
      name: 'Add selected block to front (page 1)',
      editorCallback: async (editor: Editor, view: MarkdownView) => {
        if (view.file) await this.handleAddToNotesheet(editor, view.file, 'front');
      }
    });

    this.addCommand({
      id: 'add-selection-to-back',
      name: 'Add selected block to back (page 2)',
      editorCallback: async (editor: Editor, view: MarkdownView) => {
        if (view.file) await this.handleAddToNotesheet(editor, view.file, 'back');
      }
    });

    this.addCommand({
      id: 'print-sheet',
      name: 'Print or export both pages to PDF',
      checkCallback: (checking: boolean) => {
        const leaf = this.app.workspace.getActiveViewOfType(NotesheetView);
        if (leaf) {
          if (!checking) {
            leaf.printNotesheet();
          }
          return true;
        }
        return false;
      }
    });

    // Settings tab
    this.addSettingTab(new NotesheetSettingTab(this.app, this));
  }

  onunload() {
    this.fileExplorerDecorator?.unload();
    this.syncManager?.unload();
  }

  async loadSettings() {
    try {
      this.settings = await loadNotesheetSettings(
        await this.loadData(), this.app.vault.adapter, this.app.vault.configDir,
        settings => this.saveData(settings)
      );
      this.settingsLoaded = true;
    } catch (error) {
      console.error('Could not load Notesheet settings:', error);
      new Notice('Notesheet could not load settings. Check the previous plugin data before changing settings.');
      this.settings = { ...DEFAULT_PLUGIN_SETTINGS };
    }
  }

  async saveSettings() {
    if (this.settingsLoaded) await this.saveData(this.settings);
  }

  /**
   * Adds the user's selected block in the editor to the target page of a notesheet.
   */
  public async handleAddToNotesheet(
    editor: Editor,
    file: TFile,
    targetPageId: 'front' | 'back'
  ): Promise<void> {
    const source = editor.getValue();
    const from = editor.getCursor('from');
    const to = editor.getCursor('to');
    const sheetFile = await this.resolveTargetNotesheetFile();
    if (!sheetFile) return;

    if (editor.getValue() !== source) {
      new Notice('The source note changed. Select the block again.');
      return;
    }
    editor.setSelection(from, to);
    let extraction;
    try {
      extraction = this.blockManager.extractOrAttachBlockId(editor, file);
    } catch (error) {
      new Notice(error instanceof Error ? error.message : 'Could not link the source block.');
      return;
    }
    if (!extraction) {
      new Notice('Select a single Markdown block to add it to a notesheet.');
      return;
    }

    // Load data
    const data = await this.store.loadNotesheet(sheetFile);

    // Create item
    const newItem: NotesheetItem = {
      id: 'item-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      sourceFile: file.path,
      blockId: extraction.blockId,
      title: extraction.inferredTitle,
      content: extraction.content,
      column: 0,
      order: Date.now(),
      updatedAt: Date.now()
    };

    let page = data.pages.find(p => p.id === targetPageId);
    if (!page) {
      page = {
        id: targetPageId,
        name: targetPageId === 'front' ? 'Front (Page 1)' : 'Back (Page 2)',
        items: []
      };
      data.pages.push(page);
    }
    page.items.push(newItem);

    // Save
    await this.store.saveNotesheet(sheetFile, data);

    // If a NotesheetView is currently showing this file, refresh it
    const leaves = this.app.workspace.getLeavesOfType(NOTESHEET_VIEW_TYPE);
    for (const leaf of leaves) {
      const v = leaf.view as NotesheetView;
      if (v.getNotesheetFile()?.path === sheetFile.path) {
        await v.setFile(sheetFile);
      }
    }

    new Notice(
      `Notesheet: Added "${newItem.title}" to ${targetPageId === 'front' ? 'Page 1 (Front)' : 'Page 2 (Back)'} of "${sheetFile.basename}".`
    );
  }

  /**
   * Opens an existing notesheet or prompts to create a new one.
   */
  public async openOrCreateNotesheet(): Promise<void> {
    const sheetFile = await this.resolveTargetNotesheetFile();
    if (sheetFile) {
      await this.openNotesheetFile(sheetFile);
    }
  }

  public async openNotesheetFile(file: TFile): Promise<void> {
    let leaf = this.app.workspace.getLeavesOfType(NOTESHEET_VIEW_TYPE)[0];
    if (!leaf) {
      // Open in a split leaf to the right so user can view notes and notesheet simultaneously!
      leaf = this.app.workspace.getLeaf('split', 'vertical');
      await leaf.setViewState({ type: NOTESHEET_VIEW_TYPE, active: true, state: { file: file.path } });
    } else {
      await this.app.workspace.revealLeaf(leaf);
      const view = leaf.view as NotesheetView;
      await view.setFile(file);
    }

    this.settings.activeNotesheetPath = file.path;
    await this.saveSettings();
  }

  /**
   * Resolves which notesheet to use:
   * 1. If activeNotesheetPath exists and is valid, use it.
   * 2. If exactly one notesheet exists in vault, use it and set as active.
   * 3. If multiple notesheets exist, prompt user with modal.
   * 4. If none exist, prompt to create one.
   */
  private async resolveTargetNotesheetFile(): Promise<TFile | null> {
    if (this.settings.activeNotesheetPath) {
      const activeFile = this.app.vault.getAbstractFileByPath(this.settings.activeNotesheetPath);
      if (activeFile instanceof TFile) {
        return activeFile;
      }
    }

    const allSheets = this.store.getAllNotesheets();
    if (allSheets.length === 1) {
      this.settings.activeNotesheetPath = allSheets[0].path;
      await this.saveSettings();
      return allSheets[0];
    } else if (allSheets.length > 1) {
      const selectedFile = await new Promise<TFile | null>((resolve) => {
        new SelectNotesheetModal(this.app, allSheets, resolve).open();
      });
      if (selectedFile) {
        this.settings.activeNotesheetPath = selectedFile.path;
        await this.saveSettings();
      }
      return selectedFile;
    }

    // None exist yet: create default
    return await this.promptCreateNewNotesheet();
  }

  public async promptCreateNewNotesheet(): Promise<TFile | null> {
    const input = await new Promise<{ title: string; folder: string } | null>((resolve) => {
      new CreateNotesheetModal(this.app, this.settings.defaultFolder, resolve).open();
    });
    if (!input) return null;

    const file = await this.store.createNotesheet(input.folder, input.title);
    this.settings.activeNotesheetPath = file.path;
    await this.saveSettings();
    await this.openNotesheetFile(file);
    new Notice(`Created exam notesheet: "${file.basename}"`);
    return file;
  }
}

class SelectNotesheetModal extends Modal {
  private files: TFile[];
  private onSelect: (file: TFile | null) => void;
  private selected = false;

  constructor(app: App, files: TFile[], onSelect: (file: TFile | null) => void) {
    super(app);
    this.files = files;
    this.onSelect = onSelect;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl('h3', { text: 'Select Target Exam Notesheet' });

    for (const f of this.files) {
      const itemEl = contentEl.createDiv({ cls: 'notesheet-picker-card' });
      itemEl.addClass('notesheet-picker-target');
      itemEl.createEl('strong', { text: f.basename.replace('.notesheet', '') });
      itemEl.createDiv({ text: f.path, cls: 'notesheet-badge' });

      itemEl.addEventListener('click', () => {
        this.selected = true;
        this.onSelect(f);
        this.close();
      });
    }
  }

  onClose() {
    if (!this.selected) {
      this.onSelect(null);
    }
  }
}

class CreateNotesheetModal extends Modal {
  private folder: string;
  private onSubmit: (input: { title: string; folder: string } | null) => void;
  private submitted = false;

  constructor(app: App, defaultFolder: string, onSubmit: (input: { title: string; folder: string } | null) => void) {
    super(app);
    this.folder = defaultFolder;
    this.onSubmit = onSubmit;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl('h3', { text: 'Create Exam Notesheet' });

    let title = 'Final Exam Cheat Sheet';

    new Setting(contentEl)
      .setName('Notesheet Title')
      .setDesc('e.g. Physics 240 Midterm, Calculus II Exam')
      .addText(text => {
        text.setValue(title);
        text.onChange(val => {
          title = val.trim();
        });
      });

    new Setting(contentEl)
      .setName('Save Folder')
      .setDesc('Folder in vault to store this notesheet')
      .addText(text => {
        text.setValue(this.folder);
        text.onChange(val => {
          this.folder = val.trim();
        });
      });

    new Setting(contentEl)
      .addButton(btn => {
        btn
          .setButtonText('Create Notesheet')
          .setCta()
          .onClick(() => {
            if (!title) title = 'Exam Notesheet';
            this.submitted = true;
            this.onSubmit({ title, folder: this.folder });
            this.close();
          });
      });
  }

  onClose() {
    if (!this.submitted) this.onSubmit(null);
    this.contentEl.empty();
  }
}
