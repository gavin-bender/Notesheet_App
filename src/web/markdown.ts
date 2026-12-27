import MarkdownIt from 'markdown-it';
import { katex } from '@mdit/plugin-katex';
import { formatStandaloneMath } from '../view/MathFormatting';
import 'katex/dist/katex.min.css';

const markdown = new MarkdownIt({ html: false }).use(katex, { trust: false });

// Imported Markdown never loads image URLs or attempts to read vault attachments.
markdown.renderer.rules.image = (tokens, index) => {
  const alt = markdown.renderer.renderInlineAsText(tokens[index].children ?? [], markdown.options, {});
  return markdown.utils.escapeHtml(alt ? `[Image: ${alt}]` : '[Image]');
};

const linkOpen = markdown.renderer.rules.link_open;
markdown.renderer.rules.link_open = (tokens, index, options, env, self) => {
  tokens[index].attrSet('target', '_blank');
  tokens[index].attrSet('rel', 'noopener noreferrer');
  return linkOpen ? linkOpen(tokens, index, options, env, self) : self.renderToken(tokens, index, options);
};

export function renderMarkdown(markdownSource: string): string {
  return markdown.render(formatStandaloneMath(markdownSource));
}
