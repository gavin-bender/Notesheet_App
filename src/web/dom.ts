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
