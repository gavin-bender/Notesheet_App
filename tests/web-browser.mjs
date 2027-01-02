import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { chromium, webkit } from 'playwright-core';
import { testTouchDrag } from './web-touch.mjs';

const root = new URL('../dist/web/', import.meta.url);
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf'
};
const server = createServer(async (request, response) => {
  const path = (request.url ?? '').replace(/^\/course\//, '') || 'index.html';
  if (!/^(?:fonts\/)?[a-zA-Z0-9_.-]+$/.test(path)) {
    response.writeHead(404).end();
    return;
  }
  try {
    const bytes = await readFile(new URL(path, root));
    response.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream' }).end(bytes);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));

let browser;
try {
  const executablePath = process.env.NOTESHEET_CHROME_PATH;
  const useWebKit = process.env.NOTESHEET_WEB_ENGINE === 'webkit';
  browser = useWebKit ? await webkit.launch()
    : await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
  const url = `http://127.0.0.1:${server.address().port}/course/`;
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 950 } });
  const page = await context.newPage();
  const pageErrors = [];
  const remoteRequests = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('request', request => {
    if (request.url().startsWith('https://')) remoteRequests.push(request.url());
  });
  await page.goto(url);
  const title = page.getByRole('textbox', { name: 'Sheet title' });
  const fileInput = page.locator('#file-input');
  const front = page.locator('#pages [data-side="front"]');
  const back = page.locator('#pages [data-side="back"]');
  const settingsButton = page.getByRole('button', { name: 'Settings', exact: true });
  const settingsCard = page.locator('#settings-card');
  const pickerButton = page.getByRole('button', { name: 'Switch notesheet', exact: true });
  const picker = page.getByRole('group', { name: 'Saved Notesheet' });
  const pluginLink = page.locator('.sheet-meta').getByRole('link', { name: 'Obsidian plugin', exact: true });
  assert.equal(await pluginLink.getAttribute('href'), 'https://community.obsidian.md/plugins/notesheet');
  assert.equal(await pluginLink.getAttribute('target'), '_blank');
  assert.ok(await pluginLink.isVisible());

  async function openSettings() {
    if (await settingsButton.getAttribute('aria-expanded') === 'false') await settingsButton.click();
    await settingsCard.waitFor({ state: 'visible' });
  }

  assert.equal(await settingsCard.isVisible(), false, 'Settings starts closed');
  const pagePosition = await front.boundingBox();
  await openSettings();
  assert.equal(await settingsButton.getAttribute('aria-expanded'), 'true');
  const triggerBox = await settingsButton.boundingBox();
  const cardBox = await settingsCard.boundingBox();
  assert.ok(Math.abs(cardBox.x + cardBox.width - (triggerBox.x + triggerBox.width)) < 2);
  assert.ok(cardBox.y >= triggerBox.y + triggerBox.height);
  assert.equal((await front.boundingBox()).y, pagePosition.y, 'Opening Settings does not move the paper');
  await page.getByLabel('Paper size').focus();
  await page.keyboard.press('Escape');
  assert.equal(await settingsCard.isVisible(), false);
  assert.equal(await settingsButton.evaluate(button => document.activeElement === button), true);
  await openSettings();
  await title.click();
  assert.equal(await settingsCard.isVisible(), false, 'Clicking outside closes Settings');
  await pickerButton.click();
  await picker.waitFor();
  await picker.getByRole('button', { name: 'Untitled notesheet' }).focus();
  await page.keyboard.press('Escape');
  assert.equal(await picker.isVisible(), false);
  assert.equal(await pickerButton.evaluate(button => document.activeElement === button), true);

  async function attach(name, content) {
    await fileInput.setInputFiles({ name, mimeType: 'text/markdown', buffer: Buffer.from(content) });
  }

  async function download() {
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download editable file' }).click()
    ]);
    const bytes = await readFile(await file.path());
    const source = bytes.toString('utf8');
    const data = JSON.parse(source.match(/```notesheet-data\n([\s\S]*?)\n```/)[1]);
    return { filename: file.suggestedFilename(), source, data };
  }

  async function assertPdfSize(options, width, height) {
    if (useWebKit) return;
    const pdf = await page.pdf({ preferCSSPageSize: true, ...options });
    const structure = pdf.toString('latin1');
    assert.equal((structure.match(/\/Type\s*\/Page\b/g) ?? []).length, 2, 'The PDF has two pages');
    const boxes = [...structure.matchAll(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/g)];
    assert.equal(boxes.length, 2);
    for (const [, actualWidth, actualHeight] of boxes) {
      assert.ok(Math.abs(Number(actualWidth) - width) < 1.5, `PDF width should be ${width}pt, received ${actualWidth}pt`);
      assert.ok(Math.abs(Number(actualHeight) - height) < 1.5, `PDF height should be ${height}pt, received ${actualHeight}pt`);
    }
  }

  async function openCategories() {
    await openSettings();
    await page.getByRole('button', { name: 'Manage categories' }).click();
    const manager = page.getByRole('dialog', { name: 'Manage categories' });
    await manager.waitFor();
    return manager;
  }

  await title.fill('EECS 203 Final Review');
  let manager = await openCategories();
  await manager.getByRole('button', { name: '+ Add category' }).click();
  await manager.getByRole('group', { name: 'New category' }).getByLabel('Category name').fill('Proof techniques');
  await manager.getByRole('group', { name: 'Proof techniques' }).getByLabel('Category color').fill('#0d9488');
  await manager.getByRole('button', { name: 'Save categories' }).click();

  await page.getByRole('button', { name: 'Add card to front', exact: true }).click();
  await page.getByLabel('Card title', { exact: true }).fill('Set identities');
  await page.getByLabel('Category', { exact: true }).selectOption({ label: 'Proof techniques' });
  await page.getByLabel('Markdown', { exact: true }).fill(
    'A set identity is $A \\cup A = A$.\n\n' +
    '| Operation | Rule |\n| --- | --- |\n| Union | Idempotent |\n\n' +
    '$$\n\\sum_{i=1}^n i=\\frac{n(n+1)}{2}\n$$\n\n' +
    '![Private image](https://images.invalid/lecture.png)\n\n<script>globalThis.bad = true;</script>\n\n' +
    '> [!TIP] Exam tip\n> Check the base case.\n\n' +
    '```cpp\nint main() { return 0; }\n```'
  );
  await page.getByText('Insert', { exact: true }).click();
  await page.getByRole('button', { name: 'Icon in title' }).click();
  await page.getByRole('searchbox', { name: 'Search icons' }).fill('sigma');
  await page.getByRole('button', { name: 'sigma', exact: true }).click();
  await page.getByRole('button', { name: 'Save card' }).click();
  await front.getByRole('button', { name: 'Edit Set identities' }).waitFor();
  assert.equal(await front.locator('.katex').count(), 2);
  assert.equal(await front.locator('table').count(), 1);
  assert.equal(await front.locator('img, .paper-card-body script').count(), 0);
  assert.deepEqual(remoteRequests, []);
  assert.equal(await front.locator('.paper-card-title svg').count(), 1);
  assert.equal(await front.locator('.paper-callout-title').textContent(), 'Exam tip');
  assert.ok(await front.locator('pre .hljs-keyword').count(), 'C++ code is syntax highlighted');
  await front.getByRole('button', { name: 'Edit Set identities' }).click();
  const markdown = page.getByLabel('Markdown', { exact: true });
  await markdown.evaluate(field => field.setSelectionRange(field.value.length, field.value.length));
  const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jPioAAAAASUVORK5CYII=';
  await page.locator('.card-insert input[type="file"]').setInputFiles({
    name: 'diagram.png', mimeType: 'image/png', buffer: Buffer.from(pixel, 'base64')
  });
  await page.waitForFunction(() => document.querySelector('dialog textarea')?.value.includes('![diagram](data:image/png'));
  await markdown.evaluate((field, encoded) => {
    const files = new DataTransfer();
    files.items.add(new File([Uint8Array.from(atob(encoded), character => character.charCodeAt(0))],
      'clipboard.png', { type: 'image/png' }));
    field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: files, bubbles: true, cancelable: true }));
  }, pixel);
  await page.waitForFunction(() => document.querySelector('dialog textarea')?.value.includes('![clipboard](data:image/png'));
  await page.getByRole('button', { name: 'Save card' }).click();
  const loadedImage = front.locator('img[alt="diagram"]');
  await loadedImage.waitFor();
  await loadedImage.evaluate(image => image.decode());
  assert.equal(await loadedImage.evaluate(image => image.naturalWidth), 1);

  const beforeImport = await front.boundingBox();
  await attach('discrete-math.md', '# Pigeonhole principle\r\n\r\nIf $n+1$ objects go in $n$ boxes, one box holds two.\r\n\r\n## Ignore this\r\n\r\nUnselected text.');
  await page.getByRole('dialog', { name: 'Import Markdown' }).waitFor();
  await page.getByLabel('Add to').selectOption('back');
  await page.getByRole('button', { name: 'Add 1 block' }).click();
  await back.getByRole('button', { name: 'Edit Pigeonhole principle' }).waitFor();
  const toast = page.locator('#toast');
  await toast.getByRole('status').filter({ hasText: 'Added 1 block to the back.' }).waitFor();
  assert.equal((await front.boundingBox()).y, beforeImport.y, 'Import confirmation does not move the pages');
  assert.equal(await page.getByRole('button', { name: 'Edit Ignore this' }).count(), 0);
  await back.getByRole('button', { name: 'Edit Pigeonhole principle' }).click();
  await page.getByLabel('Category', { exact: true }).selectOption({ label: 'Proof techniques' });
  await page.getByRole('button', { name: 'Save card' }).click();

  manager = await openCategories();
  await manager.getByRole('group', { name: 'Proof techniques' }).getByLabel('Category name').fill('Proof strategies');
  await manager.getByRole('group', { name: 'Proof strategies' }).getByLabel('Category color').fill('#4338ca');
  await manager.getByRole('button', { name: 'Save categories' }).click();
  for (const side of [front, back]) {
    assert.equal(await side.locator('.paper-category').textContent(), 'Proof strategies');
    assert.equal(await side.locator('.paper-card').evaluate(card => card.style.getPropertyValue('--card-accent')), '#4338ca');
  }
  await openSettings();
  await page.getByLabel('Category titles', { exact: true }).uncheck();
  assert.equal(await page.locator('.paper-category').count(), 0);
  assert.equal(await front.locator('.paper-card').evaluate(card => card.style.getPropertyValue('--card-accent')), '#4338ca');
  await page.getByLabel('Category titles', { exact: true }).check();
  await title.click();

  await attach('a.notesheet.md', 'corrupted backup');
  await toast.getByRole('status').filter({ hasText: 'This notesheet file could not be read.' }).waitFor();
  const dismiss = toast.getByRole('button', { name: 'Dismiss notification' });
  await dismiss.click();
  await dismiss.waitFor({ state: 'hidden' });
  await back.getByRole('button', { name: 'Edit Pigeonhole principle' }).waitFor();

  await page.reload();
  assert.equal(await title.inputValue(), 'EECS 203 Final Review');
  assert.equal(await front.locator('.paper-category').textContent(), 'Proof strategies');
  await back.getByRole('button', { name: 'Edit Pigeonhole principle' }).waitFor();
  await openSettings();
  await page.getByLabel('Show pages', { exact: true }).selectOption('front');
  assert.equal(await back.isVisible(), false);
  await title.click();
  await page.locator('#print-button').evaluate(button => {
    window.print = () => {
      const output = document.querySelector('#print-output');
      button.dataset.testPrinted = output.querySelectorAll('.sheet-paper').length;
      button.dataset.traceLines = output.querySelectorAll('.notesheet-trace-line').length;
      button.dataset.traceText = output.textContent;
      window.dispatchEvent(new Event('afterprint'));
    };
  });
  await page.getByRole('button', { name: 'Print / PDF', exact: true }).click();
  const preview = page.getByRole('dialog', { name: 'Print preview' });
  await preview.waitFor();
  assert.equal(await preview.locator('.sheet-paper').count(), 2);
  assert.equal(await preview.locator('.card-drag-handle, .paper-drop-indicator').count(), 0);
  assert.equal(await preview.locator('.paper-card-body img').count(), 2);
  await preview.getByRole('button', { name: 'Zoom in' }).click();
  await preview.getByRole('button', { name: 'Fit width' }).click();
  const cardHeights = () => preview.locator('.paper-card').evaluateAll(cards =>
    cards.map(card => card.getBoundingClientRect().height));
  const standardHeights = await cardHeights();
  await preview.getByLabel('Trace Print').check();
  const traceHeights = await cardHeights();
  assert.equal(traceHeights.length, standardHeights.length);
  assert.ok(traceHeights.every((height, index) => Math.abs(height - standardHeights[index]) <= 1), 'Trace preserves card heights');
  assert.ok(await preview.locator('.notesheet-trace-line').count() > 2);
  assert.equal(await preview.locator('.notesheet-trace-card').first()
    .evaluate(card => getComputedStyle(card).borderLeftColor), 'rgb(67, 56, 202)');
  assert.equal(await preview.locator('.paper-card-body, .paper-card img, .paper-card svg').count(), 0);
  await preview.getByRole('button', { name: 'Print / Save PDF', exact: true }).click();
  const printed = page.locator('#print-button[data-test-printed="2"]');
  await printed.waitFor();
  assert.ok(Number(await printed.getAttribute('data-trace-lines')) > 2);
  assert.doesNotMatch(await printed.getAttribute('data-trace-text'), /Set identities|Exam tip|Pigeonhole principle/);
  await assertPdfSize({}, 612, 792);
  await preview.getByRole('button', { name: 'Close', exact: true }).click();

  await openSettings();
  await page.getByLabel('Show pages', { exact: true }).selectOption('both');
  await page.getByLabel('Orientation').selectOption('landscape');
  await page.getByLabel('Paper size').selectOption('a4');
  await assertPdfSize({}, 841.89, 595.28);
  await title.click();
  await page.getByRole('button', { name: 'Print / PDF', exact: true }).click();
  await preview.getByLabel('Trace Print').check();
  await assertPdfSize({}, 841.89, 595.28);
  await preview.getByRole('button', { name: 'Close', exact: true }).click();
  await openSettings();
  await page.getByLabel('Orientation').selectOption('portrait');
  await page.getByLabel('Paper size').selectOption('letter');
  await page.getByText('Appearance', { exact: true }).click();
  await page.getByLabel('Density').selectOption('normal');
  await page.getByLabel('Card backgrounds').check();
  await page.getByLabel('Card titles', { exact: true }).uncheck();
  assert.equal(await front.locator('.paper-card-title').count(), 0);
  await page.getByLabel('Card titles', { exact: true }).check();
  await page.getByLabel('Page numbers', { exact: true }).uncheck();
  assert.equal(await front.locator('.paper-side').count(), 0);
  await page.getByLabel('Page numbers', { exact: true }).check();
  await page.getByRole('button', { name: 'Use as new sheet defaults' }).click();

  const backup = await download();
  assert.equal(backup.filename, 'EECS 203 Final Review.notesheet.md');
  assert.equal(backup.data.pages[1].items[0].title, 'Pigeonhole principle');
  assert.equal(backup.data.settings.density, 'normal');
  assert.equal(backup.data.settings.showCardBackground, true);
  assert.match(backup.data.pages[0].items[0].content, /!\[diagram\]\(data:image\/png/);
  const proofCategory = backup.data.categories.find(category => category.name === 'Proof strategies');
  assert.equal(proofCategory.color, '#4338ca');
  assert.equal(backup.data.pages[0].items[0].categoryId, proofCategory.id);
  assert.equal(backup.data.pages[1].items[0].categoryId, proofCategory.id);
  const linked = backup.source.replace('"sourceFile": ""', '"sourceFile": "Lectures/Sets.md"')
    .replace('"blockId": ""', '"blockId": "ns-sets"').replace(/\n/g, '\r\n');
  await attach('from-obsidian.notesheet.md', linked);
  await page.getByText('Imported as a new editable sheet.').waitFor();
  assert.equal(await front.locator('.paper-category').textContent(), 'Proof strategies');
  manager = await openCategories();
  await manager.getByRole('button', { name: 'Remove Proof strategies' }).click();
  await manager.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await front.locator('.paper-category').textContent(), 'Proof strategies');
  manager = await openCategories();
  await manager.getByRole('button', { name: 'Remove Proof strategies' }).click();
  await manager.getByRole('button', { name: 'Save categories' }).click();
  assert.equal(await page.locator('.paper-category').count(), 0);
  await back.getByRole('button', { name: 'Edit Pigeonhole principle' }).waitFor();
  await openSettings();
  await page.getByLabel('Show pages', { exact: true }).selectOption('front');
  await title.click();
  await front.getByRole('button', { name: 'Edit Set identities' }).click();
  await page.getByLabel('Card title', { exact: true }).fill('Set laws');
  await page.getByRole('button', { name: 'Move to back', exact: true }).click();
  await back.getByRole('button', { name: 'Edit Set laws' }).waitFor();
  assert.equal(await front.isVisible(), false);
  await openSettings();
  await page.getByLabel('Show pages', { exact: true }).selectOption('both');
  await title.click();
  const edited = await download();
  const cards = edited.data.pages[1].items;
  assert.notEqual(edited.data.id, backup.data.id);
  assert.equal(cards[1].title, 'Set laws');
  assert.equal(cards[1].sourceFile, '');
  assert.equal(cards[1].blockId, '');
  assert.ok(cards.every(card => !card.categoryId));
  assert.ok(edited.data.categories.every(category => category.id !== proofCategory.id));
  assert.equal(edited.data.pages[0].items.length, 0);

  const editSetLaws = page.getByRole('button', { name: 'Edit Set laws', exact: true });
  await back.locator(editSetLaws).click();
  const cardEditor = page.getByRole('dialog', { name: 'Edit card', exact: true });
  assert.equal(await cardEditor.getByRole('button', { name: /^Move (up|down|left|right)$/i }).count(), 0);
  await cardEditor.getByRole('button', { name: 'Cancel', exact: true }).click();
  const grip = back.locator('.paper-card').filter({ has: editSetLaws }).locator('.card-drag-handle');
  assert.equal(await grip.isVisible(), true);
  assert.equal(await grip.locator('svg').count(), 1);
  await grip.click();
  assert.equal(await page.getByRole('dialog', { name: 'Edit card' }).isVisible(), false);

  const marker = page.locator('#pages .paper-drop-indicator');
  async function beginDrag(handle) {
    const box = await handle.boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 10, y + 10, { steps: 5 });
    await page.locator('.drag-active').waitFor();
  }

  async function expectMarker(side, column, x, y, expectedY) {
    await page.mouse.move(x, y, { steps: 10 });
    await page.waitForFunction(({ side, column, expectedY }) => {
      const line = document.querySelector(`#pages [data-side="${side}"] .paper-drop-indicator`);
      if (!line) return false;
      const bounds = line.getBoundingClientRect();
      return Math.abs(bounds.left - column.left) < 2
        && Math.abs(bounds.width - column.width) < 2
        && Math.abs(bounds.top + bounds.height / 2 - expectedY) < 2;
    }, { side, column, expectedY });
  }

  await beginDrag(grip);
  const empty = await front.locator('.paper-column').nth(1).evaluate(column => column.getBoundingClientRect().toJSON());
  await expectMarker('front', empty, empty.left + empty.width / 2, empty.top + 50, empty.top);
  await page.mouse.up();
  await front.getByRole('button', { name: 'Edit Set laws' }).waitFor();
  assert.equal(await marker.count(), 0);
  const moved = await download();
  assert.equal(moved.data.pages[0].items[0].column, 1);

  await page.getByRole('button', { name: 'Add card to back', exact: true }).click();
  await page.getByLabel('Card title', { exact: true }).fill('Third card');
  await page.getByRole('button', { name: 'Save card' }).click();
  await beginDrag(front.locator('.card-drag-handle').first());

  const target = back.locator('.paper-column').first();
  const destination = await target.evaluate(column => column.getBoundingClientRect().toJSON());
  const [first, last] = await target.locator('.paper-card').evaluateAll(cards =>
    cards.map(card => card.getBoundingClientRect().toJSON()));
  const centerX = destination.left + destination.width / 2;
  const gapY = (first.bottom + last.top) / 2;
  await expectMarker('back', destination, centerX, first.top + 1, first.top);
  await expectMarker('back', destination, centerX, last.bottom + 45, last.bottom);
  await expectMarker('back', destination, destination.right + 1, gapY, gapY);
  await page.mouse.up();
  await back.getByRole('button', { name: 'Edit Set laws' }).waitFor();
  assert.equal(await marker.count(), 0);
  const dropped = await download();
  assert.deepEqual(dropped.data.pages[1].items.map(card => card.title), ['Pigeonhole principle', 'Set laws', 'Third card']);

  await beginDrag(target.locator('.card-drag-handle').nth(1));
  const topCard = await target.locator('.paper-card').first().boundingBox();
  await expectMarker('back', destination, centerX, topCard.y + 1, topCard.y);
  await page.mouse.up();
  await target.locator('.paper-card').first().getByRole('button', { name: 'Edit Set laws' }).waitFor();
  assert.equal(await marker.count(), 0);
  const reorderedByDrag = await download();
  assert.deepEqual(reorderedByDrag.data.pages[1].items.map(card => card.title), ['Set laws', 'Pigeonhole principle', 'Third card']);
  await back.locator(editSetLaws).click();
  await page.getByRole('button', { name: 'Move to front', exact: true }).click();
  await front.locator(editSetLaws).waitFor();
  const movedToFront = await download();
  assert.equal(movedToFront.data.pages[0].items[0].id, cards[1].id);
  assert.equal(movedToFront.data.pages[0].items[0].column, cards[1].column);
  assert.ok(movedToFront.data.pages[1].items.every(card => card.id !== cards[1].id));
  await pickerButton.click();
  const originalChoice = page.getByRole('button', { name: 'EECS 203 Final Review (1)', exact: true });
  const importedChoice = picker.getByRole('button', { name: 'EECS 203 Final Review (2)', exact: true });
  assert.equal(await importedChoice.getAttribute('aria-current'), 'true');
  const originalPreview = picker.locator('.sheet-choice').filter({ has: originalChoice }).locator('.sheet-thumbnail');
  await originalPreview.getByText('Set identities', { exact: true }).waitFor();
  await originalPreview.getByText('Pigeonhole principle', { exact: true }).waitFor();
  assert.equal(await originalPreview.locator('.sheet-paper').count(), 2);
  const thumbnailBounds = await originalPreview.boundingBox();
  await page.mouse.click(thumbnailBounds.x + thumbnailBounds.width / 2, thumbnailBounds.y + thumbnailBounds.height / 2);
  assert.equal(await picker.isVisible(), false);
  await front.getByRole('button', { name: 'Edit Set identities' }).waitFor();
  assert.equal(await front.locator('.paper-category').textContent(), 'Proof strategies');

  const secondTab = await context.newPage();
  await secondTab.goto(url);
  await secondTab.getByRole('textbox', { name: 'Sheet title' }).fill('Edited in the other tab');
  await title.fill('My local copy');
  await page.getByText('Saved as a copy because this sheet changed in another tab.').waitFor();
  const conflict = await download();
  assert.notEqual(conflict.data.id, backup.data.id);
  assert.equal(conflict.data.title, 'My local copy');
  await secondTab.close();

  await pickerButton.click();
  await picker.getByRole('button', { name: 'New Notesheet', exact: true }).click();
  assert.equal(await picker.isVisible(), false);
  assert.equal(await title.evaluate(input => document.activeElement === input), true);
  assert.equal(await front.locator('.normal-density.card-backgrounds').count(), 1);
  await assertPdfSize({}, 612, 792);
  await page.getByRole('button', { name: 'Add card to front', exact: true }).click();
  await page.getByLabel('Markdown', { exact: true }).fill('Many lines\n\n' + Array(150).fill('- Long line of material').join('\n'));
  await page.getByRole('button', { name: 'Save card' }).click();
  await page.getByText('Front overflows.', { exact: false }).waitFor();
  await page.getByRole('button', { name: 'Print / PDF', exact: true }).click();
  assert.equal(await preview.getByRole('button', { name: 'Print / Save PDF', exact: true }).isDisabled(), true);
  await preview.getByRole('button', { name: 'Close', exact: true }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  const mobileSettings = await settingsButton.boundingBox();
  const mobileImport = await page.getByRole('button', { name: 'Import', exact: true }).boundingBox();
  assert.ok(Math.abs(mobileSettings.y - mobileImport.y) < 2, 'The sheet actions fit on one row at 390px');
  const mobilePlugin = await pluginLink.boundingBox();
  assert.ok(mobilePlugin.x >= 0 && mobilePlugin.x + mobilePlugin.width <= 390);
  await pickerButton.click();
  const mobilePicker = await picker.boundingBox();
  assert.ok(mobilePicker.x >= 0 && mobilePicker.x + mobilePicker.width <= 390);
  await openSettings();
  assert.equal(await picker.isVisible(), false);
  const mobileCard = await settingsCard.boundingBox();
  assert.ok(mobileCard.x >= 0 && mobileCard.x + mobileCard.width <= 390);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  assert.deepEqual(pageErrors, []);

  const storageOff = await browser.newContext({ acceptDownloads: true });
  await storageOff.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('notesheet:web:sheet:')) throw new DOMException('Storage is full', 'QuotaExceededError');
      return set.call(this, key, value);
    };
  });
  const unsavedPage = await storageOff.newPage();
  await unsavedPage.goto(url);
  await unsavedPage.getByRole('textbox', { name: 'Sheet title' }).fill('Still downloadable');
  await unsavedPage.getByText('Autosave unavailable. Download to keep your edits.').waitFor();
  const [fallback] = await Promise.all([
    unsavedPage.waitForEvent('download'),
    unsavedPage.getByRole('button', { name: 'Download editable file' }).click()
  ]);
  assert.equal(fallback.suggestedFilename(), 'Still downloadable.notesheet.md');
  await storageOff.close();
  await testTouchDrag(browser, url, useWebKit);

  console.log(useWebKit
    ? 'WebKit checks passed for touch pointer handling, drag handles and precise card placement, Trace Print preview, portable card inserts, layout controls, the Settings card, category editing, Markdown and LaTeX, imports, editable downloads, local autosave, and print controls.'
    : 'Chrome checks passed for phone and tablet touch dragging, drag handles and precise card placement, Trace Print, portable card inserts, layout controls, the Settings card, category editing, Markdown and LaTeX, imports, editable downloads, local autosave, and two-page Letter and A4 PDFs.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
