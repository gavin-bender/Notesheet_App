/**
 * Cleans icon shortcodes, markdown markers, and trailing punctuation from titles.
 */
export function cleanCardTitle(text: string, preserveShortcodes = false): string {
  if (!text) return '';
  const shortcodes: string[] = [];
  const body = text.replace(/:[a-zA-Z0-9_-]+:/g, match => {
    if (!preserveShortcodes) return '';
    return `\u0001${shortcodes.push(match) - 1}\u0002`;
  });
  return body
    .replace(/^#{1,6}\s+/, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[:\s-]+$/, '')
    .trim()
    .replace(/\u0001(\d+)\u0002/g, (match, index: string) => shortcodes[Number(index)] ?? match);
}

/**
 * Strips duplicate leading title lines from the card body when the header displays it.
 */
export function cardDisplayContent(content: string, title?: string, showTitleHeader = true): string {
  if (!content) return '';
  if (!showTitleHeader || !title) return content;

  const lines = content.trimStart().split('\n');
  if (lines.length <= 1) {
    return content;
  }
  if (/^(?:\$|\\boxed[ \t]*\{)/.test(lines[0]) || lines[0].includes('![')) return content;

  const cleanFirstLine = cleanCardTitle(lines[0], false).toLowerCase();
  const cleanTitle = cleanCardTitle(title, false).toLowerCase();

  if (cleanFirstLine && cleanTitle) {
    if (
      cleanFirstLine === cleanTitle ||
      cleanFirstLine.startsWith(cleanTitle) ||
      cleanTitle.startsWith(cleanFirstLine)
    ) {
      const rest = lines.slice(1).join('\n').trim();
      if (rest.length > 0) {
        return rest;
      }
    }
  }

  return content;
}
