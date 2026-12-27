import { DataAdapter, normalizePath } from 'obsidian';
import { DEFAULT_PLUGIN_SETTINGS, PluginSettings } from '../types';

function isSettingsObject(value: unknown): value is Partial<PluginSettings> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function loadNotesheetSettings(
  current: unknown,
  adapter: Pick<DataAdapter, 'exists' | 'read'>,
  configDir: string,
  save: (settings: PluginSettings) => Promise<void>
): Promise<PluginSettings> {
  if (isSettingsObject(current)) return { ...DEFAULT_PLUGIN_SETTINGS, ...current };
  if (current != null) throw new Error('Invalid Notesheet settings');

  const legacyPath = normalizePath(`${configDir}/plugins/obsidian-notesheet/data.json`);
  if (!await adapter.exists(legacyPath)) return { ...DEFAULT_PLUGIN_SETTINGS };

  const legacy: unknown = JSON.parse(await adapter.read(legacyPath));
  if (!isSettingsObject(legacy)) throw new Error('Invalid legacy Notesheet settings');

  const settings = { ...DEFAULT_PLUGIN_SETTINGS, ...legacy };
  await save(settings);
  return settings;
}
