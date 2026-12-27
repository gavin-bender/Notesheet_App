/**
 * Inserts text into an input or textarea at the current cursor position,
 * cleanly replacing any preceding partial shortcode or colons (e.g. ":luc" or "::").
 */
export function insertAtCursor(target: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  const start = target.selectionStart ?? target.value.length;
  const end = target.selectionEnd ?? target.value.length;
  const val = target.value;

  // Check if there is an unclosed ':' or '::' immediately preceding cursor (e.g. ":luc" or "::" or ":")
  const textBefore = val.substring(0, start);
  const colonMatch = textBefore.match(/(:{1,2}[a-zA-Z0-9_-]*)$/);

  let replaceStart = start;
  if (colonMatch && colonMatch.index !== undefined) {
    replaceStart = colonMatch.index;
  }

  target.value = val.substring(0, replaceStart) + text + val.substring(end);
  const newPos = replaceStart + text.length;
  target.setSelectionRange(newPos, newPos);
  target.dispatchEvent(new Event('input', { bubbles: true }));
  target.focus();
}
