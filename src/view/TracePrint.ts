const MATH = '.math-block, .math-inline, mjx-container, math, .MathJax, .katex';
const NON_TEXT = `svg, [aria-hidden="true"], ${MATH}`;

interface WritingLine {
  left: number;
  center: number;
  height: number;
  math: boolean;
}

function measureLines(body: HTMLElement): WritingLine[] {
  const doc = body.ownerDocument;
  const walker = doc.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  const range = doc.createRange();
  const fragments: WritingLine[] = [];

  const addFragment = (rect: DOMRect, math: boolean) => {
    if (rect.width < 1 || rect.height < 1) return;
    fragments.push({ left: rect.left, center: rect.top + rect.height / 2, height: rect.height, math });
  };

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim() || node.parentElement?.closest(NON_TEXT)) continue;
    range.selectNodeContents(node);
    for (const rect of Array.from(range.getClientRects())) addFragment(rect, false);
  }
  for (const formula of Array.from(body.querySelectorAll(MATH))) {
    if (!formula.parentElement?.closest(NON_TEXT)) addFragment(formula.getBoundingClientRect(), true);
  }

  // A wrapped logical line gets one guide, even when formatting splits it into several DOM fragments.
  const lines: WritingLine[] = [];
  fragments.sort((a, b) => a.center - b.center);
  for (const fragment of fragments) {
    const line = lines[lines.length - 1];
    if (!line || Math.abs(line.center - fragment.center) > Math.min(line.height, fragment.height) * 0.5) {
      lines.push(fragment);
      continue;
    }

    line.left = Math.min(line.left, fragment.left);
    if (line.math && !fragment.math) {
      line.center = fragment.center;
      line.height = fragment.height;
      line.math = false;
    }
  }
  return lines;
}

interface TraceLayout {
  cards: string;
  body: string;
  headings: string;
  spacers: string;
  empty: string;
  createGuides(card: HTMLElement): { fragment: DocumentFragment; add: () => HTMLElement };
}

const obsidianLayout: TraceLayout = {
  cards: '.notesheet-column > .notesheet-card',
  body: ':scope > .notesheet-card-body',
  headings: ':scope > .notesheet-category-banner, :scope > .notesheet-card-header',
  spacers: '.notesheet-page-header, .notesheet-page-footer',
  empty: '.notesheet-empty-state',
  createGuides() {
    const fragment = createFragment();
    return { fragment, add: () => fragment.createSpan({ cls: 'notesheet-trace-line' }) };
  }
};

/** Replace a fitted print page's content with geometry so exported PDFs contain no source text. */
export function makeTracePrintPage(page: HTMLElement, layout: TraceLayout = obsidianLayout): void {
  for (const card of Array.from(page.querySelectorAll<HTMLElement>(layout.cards))) {
    const bounds = card.getBoundingClientRect();
    const style = getComputedStyle(card);
    const width = parseFloat(style.width);
    const height = style.height;
    const body = card.querySelector<HTMLElement>(layout.body);
    const lines = body ? measureLines(body) : [];
    const guides = layout.createGuides(card);

    if (width > 0 && bounds.width > 0) {
      // DOM rectangles include both the print fit's CSS zoom and the preview's transform.
      const scale = bounds.width / width;
      const borderLeft = parseFloat(style.borderLeftWidth);
      const borderTop = parseFloat(style.borderTopWidth);
      const right = width - borderLeft - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);

      for (const line of lines) {
        const left = Math.max(0, (line.left - bounds.left) / scale - borderLeft);
        const top = (line.center + line.height * 0.28 - bounds.top) / scale - borderTop;
        if (left >= right || top < 0 || top >= bounds.height / scale) continue;

        const guide = guides.add();
        guide.style.left = `${left}px`;
        guide.style.top = `${top}px`;
        guide.style.width = `${right - left}px`;
      }
    }

    const headings = Array.from(card.querySelectorAll<HTMLElement>(layout.headings)).map(el => ({ el, height: getComputedStyle(el).height }));
    for (const heading of headings) {
      heading.el.style.height = heading.height;
      heading.el.classList.add('notesheet-trace-heading');
      heading.el.replaceChildren();
    }

    card.style.height = height;
    card.classList.add('notesheet-trace-card');
    card.replaceChildren(...headings.map(heading => heading.el), guides.fragment);
  }

  // Reserve the header and footer space from the fitted layout while omitting labels and rules.
  for (const el of Array.from(page.querySelectorAll<HTMLElement>(layout.spacers))) {
    el.style.height = getComputedStyle(el).height;
    el.classList.add('notesheet-trace-spacer');
    el.replaceChildren();
  }
  page.querySelectorAll(layout.empty).forEach(el => el.remove());
}
