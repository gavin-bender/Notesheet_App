export function element<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag, classname = '', text = ''
): HTMLElementTagNameMap[Tag] {
  const node = document.createElement(tag);
  if (classname) node.className = classname;
  if (text) node.textContent = text;
  return node;
}

export function button(text: string, action: () => void, className = ''): HTMLButtonElement {
  const node = element('button', className, text);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

export function bindPopover(
  trigger: HTMLButtonElement, panel: HTMLElement, control: HTMLElement, onToggle?: (open: boolean) => void
): (open: boolean) => void {
  function setOpen(open: boolean): void {
    if (open === !panel.hidden) return;
    panel.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
    onToggle?.(open);
  }

  trigger.addEventListener('click', () => {
    trigger.focus();
    setOpen(panel.hidden);
  });
  control.addEventListener('focusout', event => {
    if (event.relatedTarget instanceof Node && !control.contains(event.relatedTarget)) setOpen(false);
  });
  control.addEventListener('keydown', event => {
    if (panel.hidden || event.key !== 'Escape') return;
    event.preventDefault();
    setOpen(false);
    trigger.focus();
  });
  document.addEventListener('pointerdown', event => {
    if (event.target instanceof Node && !control.contains(event.target)) setOpen(false);
  });
  return setOpen;
}

let nextFieldId = 0;

export function label(text: string, control: HTMLElement): HTMLDivElement {
  const node = element('div', 'field');
  const caption = element('label', '', text);
  control.id = control.id || `notesheet-field-${++nextFieldId}`;
  caption.htmlFor = control.id;
  node.append(caption, control);
  return node;
}

export function select(options: [string, string][], chosen: string): HTMLSelectElement {
  const control = element('select');
  for (const [value, text] of options) control.add(new Option(text, value));
  control.value = chosen;
  return control;
}
