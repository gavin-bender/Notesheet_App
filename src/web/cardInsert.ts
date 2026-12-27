import { formatStandaloneMath } from '../view/MathFormatting';
import { insertAtCursor } from '../view/InsertIcon';
import { imageAccept, imageMarkdown } from './cardImages';
import { button, element } from './dom';
import { makeIcon, searchIcons } from './icons';

export function createInsertControls(
  form: HTMLFormElement,
  title: HTMLInputElement,
  body: HTMLTextAreaElement,
  error: HTMLElement
): HTMLElement {
  const details = element('details', 'card-insert');
  const tools = element('div', 'insert-actions');
  const fileInput = element('input');
  fileInput.type = 'file';
  fileInput.hidden = true;
  fileInput.multiple = true;
  fileInput.accept = imageAccept;
  const picker = element('div', 'insert-picker');
  picker.hidden = true;
  const search = element('input');
  search.type = 'search';
  search.placeholder = 'Search icons';
  search.setAttribute('aria-label', 'Search icons');
  const results = element('div', 'icon-results');
  picker.append(search, results);
  let target: HTMLInputElement | HTMLTextAreaElement = body;
  let readingImages = false;

  function renderIcons(): void {
    const matches = searchIcons(search.value);
    const choices = matches.map(name => {
      const choice = button(name, () => {
        insertAtCursor(target, `:luc_${name}: `);
        details.open = false;
        picker.hidden = true;
      });
      const icon = makeIcon(name);
      if (icon) choice.prepend(icon);
      return choice;
    });
    if (!choices.length) results.replaceChildren(element('p', 'field-hint', 'No matching icons.'));
    else results.replaceChildren(...choices);
  }

  function showIcons(field: HTMLInputElement | HTMLTextAreaElement): void {
    target = field;
    details.open = true;
    picker.hidden = false;
    search.value = '';
    renderIcons();
    search.focus();
  }

  const upload = button('Upload images', () => fileInput.click());
  tools.append(button('Icon in title', () => showIcons(title)), button('Icon in content', () => showIcons(body)), upload);
  details.append(element('summary', '', 'Insert'), tools, picker, fileInput);
  search.addEventListener('input', renderIcons);
  search.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      results.querySelector('button')?.click();
    }
  });

  async function insertImages(files: File[]): Promise<void> {
    if (!files.length || readingImages) return;
    readingImages = true;
    body.readOnly = true;
    upload.disabled = true;
    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (submit) submit.disabled = true;
    const { selectionStart, selectionEnd } = body;
    try {
      const imported = await Promise.allSettled(files.map(imageMarkdown));
      if (!form.isConnected || !form.closest('dialog')?.open) return;
      const markdown = imported.filter(result => result.status === 'fulfilled').map(result => result.value);
      if (markdown.length) {
        const current = body.value.slice(0, selectionStart);
        const line = current.split('\n').at(-1) ?? '';
        const needsBreak = /(?:\$\$|^`{3,}|^~{3,})\s*$/.test(line) || formatStandaloneMath(line) !== line;
        body.setRangeText(`${needsBreak ? '\n' : ''}${markdown.join(' ')}`, selectionStart, selectionEnd, 'end');
        details.open = false;
        body.focus();
      }
      const failure = imported.find(result => result.status === 'rejected');
      error.hidden = !failure;
      error.textContent = failure?.reason instanceof Error ? failure.reason.message : failure ? 'Could not insert an image.' : '';
    } finally {
      readingImages = false;
      body.readOnly = false;
      upload.disabled = false;
      if (submit) submit.disabled = false;
    }
  }

  fileInput.addEventListener('change', () => {
    const files = Array.from(fileInput.files ?? []);
    fileInput.value = '';
    void insertImages(files);
  });
  body.addEventListener('paste', event => {
    const files = Array.from(event.clipboardData?.files ?? []).filter(file => file.type.startsWith('image/'));
    if (files.length) {
      event.preventDefault();
      void insertImages(files);
    }
  });

  for (const field of [title, body]) {
    field.addEventListener('keydown', event => {
      if (event instanceof KeyboardEvent && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'i') {
        event.preventDefault();
        if (!readingImages) showIcons(field);
      }
    });
    field.addEventListener('input', event => {
      if (event instanceof InputEvent && event.data === ':' && field.value.slice(0, field.selectionStart ?? 0).endsWith('::')) {
        showIcons(field);
      }
    });
  }
  return details;
}
