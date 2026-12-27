import { App, PluginSettingTab, SettingDefinitionItem } from 'obsidian';
import type NotesheetPlugin from '../main';
import type { PluginSettings } from '../types';

export class NotesheetSettingTab extends PluginSettingTab {
  constructor(app: App, private notesheet: NotesheetPlugin) {
    super(app, notesheet);
  }

  getSettingDefinitions(): SettingDefinitionItem<keyof PluginSettings>[] {
    return [
      {
        name: 'Active notesheet',
        desc: 'Receive blocks sent from the editor or command palette.',
        control: {
          type: 'dropdown',
          key: 'activeNotesheetPath',
          options: {
            '': 'Choose a notesheet',
            ...Object.fromEntries(this.notesheet.store.getAllNotesheets().map(sheet =>
              [sheet.path, sheet.basename.replace(/\.notesheet$/, '')]
            ))
          }
        }
      },
      {
        name: 'Default columns',
        desc: 'Number of columns on new notesheets.',
        control: {
          type: 'dropdown',
          key: 'defaultColumns',
          options: { '1': '1 column', '2': '2 columns', '3': '3 columns', '4': '4 columns' }
        }
      },
      {
        name: 'Default font size',
        desc: 'Base font size for cards on new notesheets.',
        control: {
          type: 'slider', key: 'defaultFontSize', min: 6, max: 12, step: 0.5,
          displayFormat: value => `${value} pt`
        }
      },
      {
        name: 'Default paper size',
        control: {
          type: 'dropdown', key: 'defaultPageSize',
          options: { letter: 'US Letter (8.5 × 11 in)', a4: 'A4 (210 × 297 mm)' }
        }
      },
      {
        name: 'Default margins',
        control: {
          type: 'dropdown', key: 'defaultMargins',
          options: { tight: 'Tight', compact: 'Compact', normal: 'Normal' }
        }
      },
      {
        name: 'Default density',
        desc: 'Compact spacing fits more cards and code on a page.',
        control: {
          type: 'dropdown', key: 'defaultDensity',
          options: { compact: 'Compact', normal: 'Normal' }
        }
      },
      {
        name: 'Fit page by default',
        desc: 'Scale the cards on each side to fit one printed page.',
        control: { type: 'toggle', key: 'defaultAutoFitPage' }
      },
      {
        name: 'Default card background',
        desc: 'Give cards on new notesheets a subtle gray background.',
        control: { type: 'toggle', key: 'defaultCardBackground' }
      },
      {
        name: 'Notesheet folder',
        desc: 'Folder for new notesheets. Leave blank to use the vault root.',
        control: { type: 'text', key: 'defaultFolder', placeholder: 'Exams or Notesheets' }
      }
    ];
  }

  getControlValue(key: string): unknown {
    const value = super.getControlValue(key);
    return key === 'defaultColumns' ? String(value) : value;
  }

  setControlValue(key: string, value: unknown): void | Promise<void> {
    if (key === 'defaultColumns' && typeof value === 'string') value = Number(value);
    if (key === 'defaultFolder' && typeof value === 'string') value = value.trim();
    return super.setControlValue(key, value);
  }
}
