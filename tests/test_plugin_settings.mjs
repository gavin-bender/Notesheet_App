import assert from 'node:assert/strict';
import { loadNotesheetSettings } from '../src/storage/PluginSettings';
import { DEFAULT_PLUGIN_SETTINGS } from '../src/types';

const legacyPath = '.vault-config/plugins/obsidian-notesheet/data.json';
const legacy = {
  defaultColumns: 4,
  defaultAutoFitPage: false,
  defaultFontSize: 7.5,
  defaultPageSize: 'a4',
  defaultFolder: 'Exam review',
  activeNotesheetPath: 'Exam review/Physics.notesheet.md',
  futureSetting: 'preserve me'
};
const legacyJson = JSON.stringify(legacy);
const saved = [];
const adapter = {
  async exists(path) {
    assert.equal(path, legacyPath);
    return true;
  },
  async read(path) {
    assert.equal(path, legacyPath);
    return legacyJson;
  }
};
const save = async settings => { saved.push(settings); };

const migrated = await loadNotesheetSettings(null, adapter, '.vault-config', save);
assert.deepEqual(migrated, { ...DEFAULT_PLUGIN_SETTINGS, ...legacy });
assert.deepEqual(saved, [migrated]);
assert.equal(await adapter.read(legacyPath), legacyJson);

const forbiddenAdapter = {
  exists: () => assert.fail('A configured new installation should not revisit legacy data'),
  read: () => assert.fail('Legacy settings should not be read')
};
const current = await loadNotesheetSettings({ defaultColumns: 2 }, forbiddenAdapter, '.vault-config', save);
assert.deepEqual(current, { ...DEFAULT_PLUGIN_SETTINGS, defaultColumns: 2 });
assert.equal(saved.length, 1);

const fresh = await loadNotesheetSettings(null, { ...adapter, exists: async () => false }, '.vault-config', save);
assert.deepEqual(fresh, DEFAULT_PLUGIN_SETTINGS);
assert.equal(saved.length, 1);

await assert.rejects(loadNotesheetSettings(null, { ...adapter, read: async () => '[]' }, '.vault-config', save), /legacy Notesheet settings/);
await assert.rejects(loadNotesheetSettings([], forbiddenAdapter, '.vault-config', save), /Invalid Notesheet settings/);
assert.equal(saved.length, 1);

console.log('Settings migration, new-install precedence, and invalid data passed.');
