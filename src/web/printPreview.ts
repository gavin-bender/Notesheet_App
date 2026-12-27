import type { NotesheetSettings } from '../types';
import { makeTracePrintPage } from '../view/TracePrint';
import { button, element } from './dom';
import { fitPages } from './pages';
import { sideNames } from './sheets';

export function openPrintPreview(
  dialog: HTMLDialogElement,
  editorPages: HTMLElement,
  output: HTMLElement,
  settings: NotesheetSettings
): void {
  const events = new AbortController();
  const heading = element('h2', '', 'Print preview');
  heading.id = 'dialog-heading';
  const controls = element('div', 'print-controls');
  const warning = element('p', 'message warning');
  warning.setAttribute('role', 'status');
  const area = element('div', 'print-preview-area');
  const trace = element('input');
  trace.type = 'checkbox';
  const traceLabel = element('label', 'print-trace-option');
  traceLabel.append(trace, 'Trace Print');
  let zoom: number | undefined;
  let preview: HTMLElement;
  let fits = false;
  let printing = false;

  const scale = element('span', 'print-zoom');
  const zoomOut = button('−', () => changeZoom(-0.1));
  zoomOut.setAttribute('aria-label', 'Zoom out');
  const zoomIn = button('+', () => changeZoom(0.1));
  zoomIn.setAttribute('aria-label', 'Zoom in');
  const fitWidth = button('Fit width', () => {
    zoom = undefined;
    render();
  });
  const print = button('Print / Save PDF', () => { void submitPrint(); }, 'primary');
  controls.append(traceLabel, zoomOut, scale, zoomIn, fitWidth, print, button('Close', () => dialog.close()));

  function changeZoom(delta: number): void {
    const current = zoom ?? Number(preview.querySelector<HTMLElement>('.sheet-paper')?.style.zoom ?? '1');
    zoom = Math.min(1.5, Math.max(0.36, Math.round((current + delta) * 100) / 100));
    render();
  }

  function render(): void {
    preview = editorPages.cloneNode(true) as HTMLElement;
    preview.removeAttribute('id');
    delete preview.dataset.view;
    preview.classList.remove('drag-active');
    preview.querySelectorAll('button, .paper-empty, .card-count, .card-drag-handle, .paper-drop-indicator, .touch-card-preview').forEach(node => node.remove());
    preview.querySelectorAll('[draggable]').forEach(node => node.removeAttribute('draggable'));
    area.replaceChildren(preview);
    const overflow = fitPages(preview, settings, zoom);
    fits = !overflow.length;
    print.disabled = !fits || printing;
    warning.hidden = fits;
    warning.textContent = fits ? '' : `${overflow.map(side => sideNames[side]).join(' and ')} ${overflow.length === 1 ? 'exceeds' : 'exceed'} the page limit. Adjust the layout before printing.`;
    const current = Number(preview.querySelector<HTMLElement>('.sheet-paper')?.style.zoom || '1');
    scale.textContent = `${Math.round(current * 100)}%`;
    zoomOut.disabled = current <= 0.36;
    zoomIn.disabled = current >= 1.5;
    if (trace.checked) {
      for (const page of Array.from(preview.querySelectorAll<HTMLElement>('.sheet-paper'))) {
        makeTracePrintPage(page, {
          cards: '.paper-column > .paper-card',
          body: ':scope > .paper-card-body',
          headings: ':scope > .paper-category, :scope > .paper-card-title',
          spacers: '.paper-heading',
          empty: '.paper-empty',
          createGuides(card) {
            const fragment = card.ownerDocument.createDocumentFragment();
            return {
              fragment,
              add: () => fragment.appendChild(element('span', 'notesheet-trace-line'))
            };
          }
        });
      }
    }
  }

  function prepareOutput(): void {
    if (!fits || output.childElementCount) return;
    output.replaceChildren(...Array.from(preview.children, panel => panel.cloneNode(true)));
    document.body.classList.add('has-print-output');
  }

  function clearOutput(): void {
    output.replaceChildren();
    document.body.classList.remove('has-print-output');
  }

  async function submitPrint(): Promise<void> {
    printing = true;
    print.disabled = true;
    try {
      await document.fonts.ready;
      await Promise.allSettled(Array.from(editorPages.querySelectorAll('img'), image => image.decode()));
      if (!dialog.open) return;
      render();
      if (!fits) return;
      prepareOutput();
      window.print();
    } finally {
      printing = false;
      print.disabled = !fits;
    }
  }

  dialog.classList.add('print-preview');
  dialog.replaceChildren(heading, controls, warning, area);
  dialog.showModal();
  render();
  trace.addEventListener('change', render);
  window.addEventListener('resize', render, { signal: events.signal });
  window.addEventListener('beforeprint', prepareOutput, { signal: events.signal });
  window.addEventListener('afterprint', clearOutput, { signal: events.signal });
  dialog.addEventListener('close', () => {
    events.abort();
    clearOutput();
    dialog.classList.remove('print-preview');
    dialog.replaceChildren();
  }, { once: true });
  void document.fonts.ready.then(() => {
    if (!events.signal.aborted) render();
  });
}
