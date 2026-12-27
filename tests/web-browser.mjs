import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { chromium, webkit } from 'playwright-core';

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
  const front = page.locator('[data-side="front"]');
  const back = page.locator('[data-side="back"]');
  const settingsButton = page.getByRole('button', { name: 'Settings', exact: true });
  const settingsCard = page.locator('#settings-card');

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
  await page.getByLabel('Card title').fill('Set identities');
  await page.getByLabel('Category', { exact: true }).selectOption({ label: 'Proof techniques' });
  await page.getByLabel('Markdown', { exact: true }).fill(
    'A set identity is $A \\cup A = A$.\n\n' +
    '| Operation | Rule |\n| --- | --- |\n| Union | Idempotent |\n\n' +
    '$$\n\\sum_{i=1}^n i=\\frac{n(n+1)}{2}\n$$\n\n' +
    '![Private image](https://images.invalid/lecture.png)\n\n<script>globalThis.bad = true;</script>'
  );
  await page.getByRole('button', { name: 'Save card' }).click();
  await front.getByRole('button', { name: 'Edit Set identities' }).waitFor();
  assert.equal(await front.locator('.katex').count(), 2);
  assert.equal(await front.locator('table').count(), 1);
  assert.equal(await front.locator('img, .paper-card-body script').count(), 0);
  assert.deepEqual(remoteRequests, []);

  await attach('discrete-math.md', '# Pigeonhole principle\r\n\r\nIf $n+1$ objects go in $n$ boxes, one box holds two.\r\n\r\n## Ignore this\r\n\r\nUnselected text.');
  await page.getByRole('dialog', { name: 'Import Markdown' }).waitFor();
  await page.getByLabel('Add to').selectOption('back');
  await page.getByRole('button', { name: 'Add 1 block' }).click();
  await back.getByRole('button', { name: 'Edit Pigeonhole principle' }).waitFor();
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
  await page.getByText('This notesheet file could not be read.').waitFor();
  await back.getByRole('button', { name: 'Edit Pigeonhole principle' }).waitFor();

  await page.reload();
  assert.equal(await title.inputValue(), 'EECS 203 Final Review');
  assert.equal(await front.locator('.paper-category').textContent(), 'Proof strategies');
  await back.getByRole('button', { name: 'Edit Pigeonhole principle' }).waitFor();
  await page.locator('#print-button').evaluate(button => {
    window.print = () => { button.dataset.testPrinted = 'yes'; };
  });
  await page.getByRole('button', { name: 'Print / PDF' }).click();
  await page.locator('#print-button[data-test-printed="yes"]').waitFor();

  await assertPdfSize({}, 612, 792);
  await openSettings();
  await page.getByLabel('Orientation').selectOption('landscape');
  await page.getByLabel('Paper size').selectOption('a4');
  await assertPdfSize({}, 841.89, 595.28);
  await page.getByLabel('Orientation').selectOption('portrait');
  await page.getByLabel('Paper size').selectOption('letter');
  await page.keyboard.press('Escape');
  await title.click();

  const backup = await download();
  assert.equal(backup.filename, 'EECS 203 Final Review.notesheet.md');
  assert.equal(backup.data.pages[1].items[0].title, 'Pigeonhole principle');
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
  await front.getByRole('button', { name: 'Edit Set identities' }).click();
  await page.getByLabel('Card title').fill('Set laws');
  await page.getByLabel('Side', { exact: true }).selectOption('back');
  await page.getByRole('button', { name: 'Save card' }).click();
  await back.getByRole('button', { name: 'Edit Set laws' }).waitFor();
  const edited = await download();
  const cards = edited.data.pages[1].items;
  assert.notEqual(edited.data.id, backup.data.id);
  assert.equal(cards[1].title, 'Set laws');
  assert.equal(cards[1].sourceFile, '');
  assert.equal(cards[1].blockId, '');
  assert.ok(cards.every(card => !card.categoryId));
  assert.ok(edited.data.categories.every(category => category.id !== proofCategory.id));
  assert.equal(edited.data.pages[0].items.length, 0);

  await back.getByRole('button', { name: 'Edit Set laws' }).click();
  await page.getByRole('button', { name: 'Move up' }).click();
  await page.getByRole('button', { name: 'Move down' }).click();
  await page.getByRole('button', { name: 'Move up' }).click();
  await page.getByRole('button', { name: 'Save card' }).click();
  const reordered = await download();
  assert.deepEqual(reordered.data.pages[1].items.map(card => card.title), ['Set laws', 'Pigeonhole principle']);
  if (!useWebKit) {
    const source = await back.locator('.paper-card').first().boundingBox();
    await page.mouse.move(source.x + 15, source.y + 8);
    await page.mouse.down();
    await page.mouse.move(source.x + 21, source.y + 15, { steps: 4 });
    await page.locator('.drag-active').waitFor();
    const destination = await front.locator('.paper-column').nth(1).boundingBox();
    await page.mouse.move(destination.x + 15, destination.y + 24, { steps: 10 });
    await page.mouse.up();
    await front.getByRole('button', { name: 'Edit Set laws' }).waitFor();
    const moved = await download();
    assert.equal(moved.data.pages[0].items[0].column, 1);
  }
  await openSettings();
  await page.getByLabel('On this device').selectOption(backup.data.id);
  await title.click();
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

  await openSettings();
  await page.getByRole('button', { name: 'New sheet' }).click();
  assert.equal(await settingsCard.isVisible(), false);
  await assertPdfSize({}, 612, 792);
  await page.getByRole('button', { name: 'Add card to front', exact: true }).click();
  await page.getByLabel('Markdown', { exact: true }).fill('Many lines\n\n' + Array(150).fill('- Long line of material').join('\n'));
  await page.getByRole('button', { name: 'Save card' }).click();
  await page.getByText('Front overflows.', { exact: false }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Print / PDF' }).isDisabled(), true);

  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  const mobileSettings = await settingsButton.boundingBox();
  const mobileImport = await page.getByRole('button', { name: 'Import', exact: true }).boundingBox();
  assert.ok(Math.abs(mobileSettings.y - mobileImport.y) < 2, 'The toolbar fits on one row at 390px');
  await openSettings();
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

  console.log(useWebKit
    ? 'WebKit checks passed for the Settings card, category editing, Markdown and LaTeX, imports, editable downloads, local autosave, and print controls.'
    : 'Chrome checks passed for the Settings card, category editing, Markdown and LaTeX, imports, editable downloads, local autosave, drag and drop, and two-page Letter and A4 PDFs.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
