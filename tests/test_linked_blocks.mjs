import assert from 'node:assert/strict';
import { MarkdownView, TFile } from 'obsidian';
import { BlockManager } from '../src/sync/BlockManager';
import { SyncManager } from '../src/sync/SyncManager';

const file = Object.assign(new TFile(), { path: 'Lesson.md', basename: 'Lesson', extension: 'md' });
let source = '---\r\ntags: [class]\r\n---\r\n\r\nSame paragraph.\r\n\r\nSame paragraph.\r\n\r\nKeep this.\r\n';
let writes = 0;
let openLeaves = [];
const app = {
  workspace: { getLeavesOfType: () => openLeaves },
  vault: {
    getAbstractFileByPath: path => path === file.path ? file : null,
    async process(target, transform) {
      assert.equal(target, file);
      const updated = transform(source);
      if (updated !== source) writes++;
      source = updated;
      return updated;
    },
    read: async () => source
  }
};
const blocks = new BlockManager(app);
const sync = new SyncManager(app, blocks, { isNotesheetFile: () => false });
const original = source;
const [, selected] = blocks.readBlocks(source);
assert.equal(selected.content, 'Same paragraph.');
const id = await blocks.linkBlock(file, source, selected);
assert.equal(source, original.replace('Same paragraph.\r\n\r\nKeep', `Same paragraph. ^${id}\r\n\r\nKeep`));
assert.equal(writes, 1);
assert.equal(blocks.findBlockContent(source, id), selected.content);

await assert.rejects(blocks.linkBlock(file, original, selected), /source note changed/);
assert.equal(writes, 1);

const item = { sourceFile: file.path, blockId: id, content: selected.content };
assert.equal(await sync.syncCardToSourceNote(item, 'Edited from the sheet.'), true);
assert.equal(source, original.replace('Same paragraph.\r\n\r\nKeep', `Edited from the sheet. ^${id}\r\n\r\nKeep`));
assert.equal(await sync.syncCardToSourceNote(item, 'Would clobber a newer edit.'), false);
assert.equal(await sync.syncCardToSourceNote({ ...item, blockId: id.slice(0, -1) }, 'Wrong ID.'), false);
assert.equal(writes, 2);
assert.throws(() => blocks.updateBlockInContent('One ^twice\n\nTwo ^twice', 'twice', 'Unsafe'), /ambiguous/);
assert.throws(() => blocks.updateBlockInContent(source, id, 'One paragraph.\n\nSecond paragraph.'), /single Markdown block/);

source = 'Intro.\n\n~~~js\nconst k = 2; // ^literal\n\nprint(k);\n~~~\nAfter.\n';
const code = blocks.readBlocks(source)[1];
assert.equal(code.content, '~~~js\nconst k = 2; // ^literal\n\nprint(k);\n~~~');
const codeId = await blocks.linkBlock(file, source, code);
assert.equal(source, `Intro.\n\n${code.content}\n\n^${codeId}\n\nAfter.\n`);
assert.equal(blocks.findBlockContent(source, 'literal'), null);
const updatedCode = code.content.replace('k = 2', 'k = 4');
assert.equal(blocks.updateBlockInContent(source, codeId, updatedCode), source.replace('k = 2', 'k = 4'));

let editorSource = 'Keep this.\n\nOpen editor block.\n';
const editor = {
  getValue: () => editorSource,
  getCursor: () => ({ line: 2, ch: 6 }),
  posToOffset: pos => editorSource.split('\n').slice(0, pos.line).reduce((offset, line) => offset + line.length + 1, pos.ch),
  offsetToPos(offset) {
    const lines = editorSource.slice(0, offset).split('\n');
    return { line: lines.length - 1, ch: lines.at(-1).length };
  },
  replaceRange(text, from, to) {
    editorSource = editorSource.slice(0, this.posToOffset(from)) + text + editorSource.slice(this.posToOffset(to));
  }
};
const view = Object.assign(new MarkdownView(), { file, editor, getMode: () => 'source' });
openLeaves = [{ view }];
const extraction = blocks.extractOrAttachBlockId(editor, file);
assert.equal(extraction.content, 'Open editor block.');
assert.equal(editorSource, `Keep this.\n\nOpen editor block. ^${extraction.blockId}\n`);
const writesBefore = writes;
assert.equal(await sync.syncCardToSourceNote({ ...item, ...extraction }, 'Open block edited.'), true);
assert.equal(writes, writesBefore);
assert.equal(editorSource, `Keep this.\n\nOpen block edited. ^${extraction.blockId}\n`);

console.log('Precise import, CRLF, fences, strict anchors, edit conflicts, and live editor sync passed.');
