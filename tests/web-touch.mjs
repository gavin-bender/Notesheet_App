import assert from 'node:assert/strict';

const fixture = {
  title: 'Touch drag test',
  pages: [
    { id: 'front', items: [{ id: 'move-me', title: 'Move me', content: 'A movable card.', column: 0 }] },
    {
      id: 'back', items: [
        { id: 'first', title: 'First card', content: 'First', column: 0 },
        { id: 'last', title: 'Last card', content: 'Last', column: 0 }
      ]
    }
  ]
};

export async function testTouchDrag(browser, url, useWebKit) {
  for (const viewport of [{ width: 390, height: 460 }, { width: 1024, height: 760 }]) {
    const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(url);
      await page.locator('#file-input').setInputFiles({
        name: 'touch-test.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture))
      });
      await page.getByText('Imported as a new editable sheet.').waitFor();
      const front = page.locator('#pages [data-side="front"]');
      const back = page.locator('#pages [data-side="back"]');
      const grip = front.locator('.card-drag-handle');
      const ghost = page.locator('.touch-card-preview');
      const marker = page.locator('.paper-drop-indicator');
      const cdp = useWebKit ? undefined : await context.newCDPSession(page);
      let point;

      async function send(type) {
        if (cdp) {
          const touchPoints = type === 'touchStart' || type === 'touchMove' ? [{ ...point, id: 1 }] : [];
          await cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
        } else {
          // Playwright exposes only taps for WebKit. Drive the captured pointer stream directly.
          await page.locator('[data-test-pointer-source]').dispatchEvent({
            touchStart: 'pointerdown', touchMove: 'pointermove', touchEnd: 'pointerup', touchCancel: 'pointercancel'
          }[type], {
            pointerId: 101, pointerType: 'touch', isPrimary: true, button: 0,
            clientX: point.x, clientY: point.y, bubbles: true, cancelable: true
          });
        }
      }

      async function begin(handle) {
        const bounds = await handle.boundingBox();
        point = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
        if (useWebKit) {
          await handle.evaluate(node => {
            let captured = false;
            node.setAttribute('data-test-pointer-source', '');
            node.setPointerCapture = () => { captured = true; };
            node.releasePointerCapture = () => { captured = false; };
            node.hasPointerCapture = () => captured;
          });
        }
        await send('touchStart');
      }

      async function moveTo(x, y) {
        point = { x, y };
        await send('touchMove');
      }

      async function leaveScrollZone() {
        await moveTo(viewport.width / 2, viewport.height / 2);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
      }

      async function expectMarker(side, column, y) {
        await page.waitForFunction(({ side, column, y }) => {
          const marker = document.querySelector(`#pages [data-side="${side}"] .paper-drop-indicator`);
          if (!marker) return false;
          const bounds = marker.getBoundingClientRect();
          return Math.abs(bounds.left - column.left) < 2
            && Math.abs(bounds.width - column.width) < 2
            && Math.abs(bounds.top + bounds.height / 2 - y) < 2;
        }, { side, column, y });
      }

      assert.equal(await grip.evaluate(node => getComputedStyle(node).touchAction), 'none');
      assert.ok((await grip.boundingBox()).width >= 20, 'The touch grip stays usable at phone zoom');
      await grip.tap();
      assert.equal(await page.getByRole('dialog', { name: 'Edit card' }).isVisible(), false);

      if (cdp && viewport.width < 500) {
        const sheet = await front.locator('.sheet-paper').boundingBox();
        point = { x: sheet.x + sheet.width / 2, y: 365 };
        await send('touchStart');
        await moveTo(point.x, 305);
        await moveTo(point.x, 235);
        await send('touchEnd');
        await page.waitForFunction(() => scrollY > 15);
        assert.equal(await ghost.count(), 0, 'Swiping the paper outside the grip scrolls normally');
        await page.locator('#sheet-title').scrollIntoViewIfNeeded();
      }

      await begin(grip);
      const empty = await front.locator('.paper-column').nth(1).evaluate(column => column.getBoundingClientRect().toJSON());
      await moveTo(empty.left + empty.width / 2, empty.top + 62);
      await ghost.waitFor();
      await expectMarker('front', empty, empty.top);
      await send('touchCancel');
      await ghost.waitFor({ state: 'detached' });
      assert.equal(await marker.count(), 0);
      assert.equal(await front.locator('.paper-column').first().locator('.paper-card').count(), 1);

      await begin(grip);
      await moveTo(empty.left + empty.width / 2, empty.top + 62);
      await expectMarker('front', empty, empty.top);
      await send('touchEnd');
      await front.locator('.paper-column').nth(1).locator('[data-card-id="move-me"]').waitFor();
      assert.equal(await ghost.count(), 0);

      await begin(grip);
      if (viewport.width < 500) {
        await moveTo(viewport.width / 2, viewport.height - 16);
        await page.waitForFunction(() => {
          const back = document.querySelector('#pages [data-side="back"] .paper-card');
          return scrollY > 100 && back.getBoundingClientRect().top < innerHeight - 130;
        });
        await leaveScrollZone();
      }

      const backColumn = back.locator('.paper-column').first();
      const destination = await backColumn.evaluate(column => column.getBoundingClientRect().toJSON());
      const [first, last] = await backColumn.locator('.paper-card').evaluateAll(cards =>
        cards.map(card => card.getBoundingClientRect().toJSON()));
      const gapY = (first.bottom + last.top) / 2;
      await moveTo(destination.left + destination.width / 2, gapY);
      await expectMarker('back', destination, gapY);
      await send('touchEnd');
      await backColumn.locator('[data-card-id="move-me"]').waitFor();
      assert.equal(await ghost.count(), 0);
      assert.equal(await marker.count(), 0);
      const order = () => backColumn.locator('.paper-card-title').allTextContents();
      assert.deepEqual(await order(), ['First card', 'Move me', 'Last card']);
      await page.reload();
      await backColumn.locator('[data-card-id="move-me"]').waitFor();
      assert.deepEqual(await order(), ['First card', 'Move me', 'Last card']);

      if (viewport.width < 500) {
        const backGrip = backColumn.locator('[data-card-id="move-me"] .card-drag-handle');
        await backGrip.scrollIntoViewIfNeeded();
        await begin(backGrip);
        await moveTo(viewport.width / 2, 14);
        await page.waitForFunction(() => scrollY < 35);
        await leaveScrollZone();
        const firstColumn = await front.locator('.paper-column').first().evaluate(column => column.getBoundingClientRect().toJSON());
        await moveTo(firstColumn.left + firstColumn.width / 2, firstColumn.top + 62);
        await expectMarker('front', firstColumn, firstColumn.top);
        await send('touchEnd');
        await front.locator('.paper-column').first().locator('[data-card-id="move-me"]').waitFor();
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
}
