import { onUiAction } from '../utils/uiAction';
import { App, Modal, Notice } from 'obsidian';
import { CATEGORY_COLORS, replaceCategories } from '../categories';
import { NotesheetCategory, NotesheetData } from '../types';

export class CategoryManagerModal extends Modal {
  private data: NotesheetData;
  private onSave: () => Promise<void>;

  constructor(app: App, data: NotesheetData, onSave: () => Promise<void>) {
    super(app);
    this.data = data;
    this.onSave = onSave;
  }

  onOpen() {
    this.render();
  }

  private render() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass('notesheet-category-modal');

    contentEl.createEl('h2', { text: 'Manage Categories' });
    contentEl.createEl('p', {
      text: 'Assign categories to color-code cards and organize your exam notesheet.',
      cls: 'setting-item-description'
    });

    const listContainer = contentEl.createDiv({ cls: 'category-manager-list' });

    for (const cat of this.data.categories) {
      const row = listContainer.createDiv({ cls: 'category-manager-row' });

      // Color preview / picker dot
      const colorInput = row.createEl('input', {
        type: 'color',
        cls: 'category-color-picker',
        value: cat.color
      });
      colorInput.title = 'Choose custom color';
      colorInput.addEventListener('change', onUiAction(async () => {
        cat.color = colorInput.value;
        await this.onSave();
      }));

      // Name input
      const nameInput = row.createEl('input', {
        type: 'text',
        cls: 'category-name-input',
        value: cat.name
      });
      nameInput.addEventListener('change', onUiAction(async () => {
        cat.name = nameInput.value.trim() || 'Untitled Category';
        await this.onSave();
      }));

      // Color presets palette
      const palette = row.createDiv({ cls: 'category-color-presets' });
      for (const preset of CATEGORY_COLORS.slice(0, 5)) {
        const swatch = palette.createSpan({ cls: 'color-swatch' });
        swatch.style.backgroundColor = preset.color;
        swatch.title = preset.name;
        swatch.addEventListener('click', onUiAction(async () => {
          cat.color = preset.color;
          colorInput.value = preset.color;
          await this.onSave();
        }));
      }

      // Delete button
      const delBtn = row.createEl('button', {
        text: '✕',
        cls: 'notesheet-btn-icon btn-danger delete-cat-btn'
      });
      delBtn.title = 'Delete category';
      delBtn.addEventListener('click', onUiAction(async () => {
        replaceCategories(this.data, this.data.categories.filter(category => category.id !== cat.id));
        await this.onSave();
        this.render();
      }));
    }

    // Add New Category Section
    const addSection = contentEl.createDiv({ cls: 'category-add-section' });

    const newNameInput = addSection.createEl('input', {
      type: 'text',
      cls: 'category-name-input new-category-input',
      placeholder: 'New category name (e.g. Key Theorems)'
    });

    let selectedColor = CATEGORY_COLORS[this.data.categories.length % CATEGORY_COLORS.length].color;

    const newColorInput = addSection.createEl('input', {
      type: 'color',
      cls: 'category-color-picker',
      value: selectedColor
    });
    newColorInput.addEventListener('change', () => {
      selectedColor = newColorInput.value;
    });

    const addBtn = addSection.createEl('button', {
      text: '+ Add Category',
      cls: 'mod-cta'
    });

    const handleAdd = async () => {
      const name = newNameInput.value.trim();
      if (!name) {
        new Notice('Please enter a category name.');
        return;
      }
      const newCat: NotesheetCategory = {
        id: 'cat-' + Date.now().toString(36),
        name,
        color: newColorInput.value || selectedColor
      };
      this.data.categories.push(newCat);
      await this.onSave();
      this.render();
    };

    const addCategory = onUiAction(handleAdd);
    addBtn.addEventListener('click', addCategory);
    newNameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') addCategory();
    });
  }

  onClose() {
    this.contentEl.empty();
  }
}

