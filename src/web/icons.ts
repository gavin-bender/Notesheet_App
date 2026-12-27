import { createElement, icons } from 'lucide';
import type { IconNode } from 'lucide';

const normalize = (name: string) => name.toLowerCase().replace(/[-_]/g, '');
const iconMap = new Map<string, IconNode>(Object.entries(icons).map(([name, icon]) => [normalize(name), icon]));
const names = Object.keys(icons).map(name => name
  .replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2').toLowerCase());
const common = ['book-open', 'lightbulb', 'sigma', 'calculator', 'binary', 'code', 'layers', 'check', 'star', 'clock', 'pin', 'triangle-alert'];
const emoji: Record<string, string> = { bulb: '💡', pencil: '✏️', note: '📝', memo: '📝', thumbsup: '👍' };

export function searchIcons(query: string): string[] {
  const needle = normalize(query.trim().replace(/^:?(?:lucide|luc|obs)[_-]/, '').replace(/:/g, ''));
  return needle ? names.filter(name => normalize(name).includes(needle)).slice(0, 24) : common;
}

export function makeIcon(shortcode: string): SVGElement | undefined {
  const name = shortcode.replace(/^(?:lucide|luc|obs)[_-]/i, '');
  const icon = iconMap.get(normalize(name));
  return icon && createElement(icon, { 'aria-hidden': 'true', class: 'paper-icon' });
}

export function inlineIcons(text: string, escape: (value: string) => string): string {
  let result = '';
  let start = 0;
  for (const match of text.matchAll(/:([a-zA-Z0-9_-]+):/g)) {
    result += escape(text.slice(start, match.index));
    const icon = makeIcon(match[1]);
    result += icon?.outerHTML ?? escape(Object.hasOwn(emoji, match[1]) ? emoji[match[1]] : match[0]);
    start = (match.index ?? 0) + match[0].length;
  }
  return result + escape(text.slice(start));
}
