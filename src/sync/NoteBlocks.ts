export interface NoteBlock {
  start: number;
  end: number;
  anchorEnd: number;
  blockId?: string;
  content: string;
  standaloneAnchor: boolean;
}

const inlineAnchor = /[ \t]+\^([a-zA-Z0-9_-]+)[ \t]*$/;
const standaloneAnchor = /^[ \t]*\^([a-zA-Z0-9_-]+)[ \t]*$/;
const heading = /^ {0,3}#{1,6}(?:\s|$)/;
const quote = /^ {0,3}>/;
const structuredBlock = /^(?:#{1,6}\s|>|\||[-+*]\s|\d+[.)]\s|`{3,}|~{3,}|\$\$)/;
const fenceStart = /^ {0,3}(`{3,}|~{3,}|\$\$)/;

export function lineBreak(source: string): string {
  return source.includes('\r\n') ? '\r\n' : '\n';
}

export function readNoteBlocks(source: string): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  let offset = 0;
  let frontmatter = /^(?:\uFEFF)?---[ \t]*\r?\n/.test(source);
  let start: number | undefined;
  let end = 0;
  let fence: string | undefined;
  let previousQuote = false;

  const finish = (blockId?: string, anchorEnd = end) => {
    if (start === undefined) return;
    const content = source.slice(start, end).trim().replace(/\r\n/g, '\n');
    if (content) {
      blocks.push({ start, end, anchorEnd, content, blockId, standaloneAnchor: false });
    }
    start = undefined;
    previousQuote = false;
  };

  for (const rawLine of source.split('\n')) {
    const lineStart = offset;
    offset += rawLine.length + 1;
    const line = rawLine.replace(/\r$/, '');
    const lineEnd = lineStart + line.length;

    if (frontmatter) {
      if (lineStart > 0 && /^(?:---|\.\.\.)[ \t]*$/.test(line)) frontmatter = false;
      continue;
    }

    if (fence) {
      const marker = inlineAnchor.exec(line);
      const withoutAnchor = marker ? line.slice(0, marker.index) : line;
      const closing = fence === '$$'
        ? /^ {0,3}\$\$[ \t]*$/.test(withoutAnchor)
        : new RegExp('^ {0,3}' + fence[0] + '{' + fence.length + ',}[ \t]*$').test(withoutAnchor);
      end = closing && marker ? lineStart + marker.index : lineEnd;

      if (closing) {
        finish(marker?.[1], lineEnd);
        fence = undefined;
      }
      continue;
    }

    const detached = standaloneAnchor.exec(line);
    if (detached) {
      finish();
      const previous = blocks.at(-1);
      if (previous && !previous.blockId) {
        previous.blockId = detached[1];
        previous.anchorEnd = lineEnd;
        previous.standaloneAnchor = true;
      }
      continue;
    }

    if (!line.trim()) {
      finish();
      continue;
    }

    const opening = fenceStart.exec(line)?.[1];
    const isHeading = heading.test(line);
    const isQuote = quote.test(line);
    if (opening || isHeading || (start !== undefined && isQuote !== previousQuote)) finish();

    start ??= lineStart;
    end = lineEnd;
    previousQuote = isQuote;

    const marker = inlineAnchor.exec(line);
    if (opening && !(opening === '$$' && line.slice(line.indexOf('$$') + 2).includes('$$'))) {
      fence = opening;
      continue;
    }

    if (marker) {
      end = lineStart + marker.index;
      finish(marker[1], lineEnd);
    } else if (opening || isHeading) {
      finish();
    }
  }
  if (!fence) finish();
  return blocks;
}

export function uniqueNoteBlock(blocks: NoteBlock[], blockId: string): NoteBlock | undefined {
  if (!blockId) return undefined;
  const matches = blocks.filter(block => block.blockId === blockId);
  return matches.length === 1 ? matches[0] : undefined;
}

export function insertBlockAnchor(source: string, block: NoteBlock, blockId: string): string {
  const newline = lineBreak(source);
  const structured = block.content.includes('\n') || structuredBlock.test(block.content);
  const after = source.slice(block.end);
  const blankAfter = /^(?:\r?\n)[ \t]*(?:\r?\n|$)/.test(after);
  const separator = structured ? newline + newline : ' ';
  const suffix = structured && after && !blankAfter ? newline : '';
  return source.slice(0, block.end) + separator + '^' + blockId + suffix + after;
}
