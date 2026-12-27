import MarkdownIt from 'markdown-it';
import { katex } from '@mdit/plugin-katex';
import highlight from 'highlight.js/lib/common';
import { formatStandaloneMath } from '../view/MathFormatting';
import { embeddedImage } from './cardImages';
import { inlineIcons } from './icons';
import 'katex/dist/katex.min.css';
import 'highlight.js/styles/github.css';

const markdown = new MarkdownIt({
  html: false,
  highlight: (code, language) => highlight.getLanguage(language)
    ? highlight.highlight(code, { language, ignoreIllegals: true }).value
    : ''
}).use(katex, { trust: false });

const validateLink = markdown.validateLink.bind(markdown);
markdown.validateLink = url => embeddedImage.test(url) || validateLink(url);
const renderImage = markdown.renderer.rules.image!;
markdown.renderer.rules.image = (tokens, index, options, env, self) => {
  // Local raster data travels with the editable sheet. Vault and remote image references stay as text.
  if (embeddedImage.test(String(tokens[index].attrGet('src') ?? ''))) return renderImage(tokens, index, options, env, self);
  const alt = self.renderInlineAsText(tokens[index].children ?? [], options, env);
  return markdown.utils.escapeHtml(alt ? `[Image: ${alt}]` : '[Image]');
};

const linkOpen = markdown.renderer.rules.link_open;
markdown.renderer.rules.link_open = (tokens, index, options, env, self) => {
  tokens[index].attrSet('target', '_blank');
  tokens[index].attrSet('rel', 'noopener noreferrer');
  return linkOpen ? linkOpen(tokens, index, options, env, self) : self.renderToken(tokens, index, options);
};

markdown.renderer.rules.text = (tokens, index) => renderIconText(tokens[index].content);
markdown.core.ruler.after('inline', 'notesheet-callout', state => {
  for (const [index, token] of state.tokens.entries()) {
    if (token.type !== 'blockquote_open') continue;
    const first = state.tokens[index + 2];
    if (state.tokens[index + 1]?.type !== 'paragraph_open' || first?.type !== 'inline') continue;
    const callout = /^\[!([a-z][a-z0-9-]*)\][+-]?[ \t]*([^\n]*)(?:\n|$)/i.exec(first.content);
    if (!callout) continue;
    const kind = callout[1].toLowerCase();
    token.attrJoin('class', 'paper-callout');
    token.attrSet('data-callout', kind);
    token.meta = { title: callout[2].trim() || kind[0].toUpperCase() + kind.slice(1).replace(/-/g, ' ') };
    first.content = first.content.slice(callout[0].length);
    first.children = [];
    state.md.inline.parse(first.content, state.md, state.env, first.children);
  }
});

markdown.renderer.rules.blockquote_open = (tokens, index, options, _env, self) => {
  const open = self.renderToken(tokens, index, options);
  const title = tokens[index].meta?.title;
  return typeof title === 'string' ? `${open}<div class="paper-callout-title">${renderIconText(title)}</div>` : open;
};

export function renderIconText(text: string): string {
  return inlineIcons(text, markdown.utils.escapeHtml);
}

export function renderMarkdown(markdownSource: string): string {
  return markdown.render(formatStandaloneMath(markdownSource));
}
