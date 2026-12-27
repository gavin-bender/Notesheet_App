import { App, Editor, MarkdownView, TFile } from 'obsidian';
import { insertBlockAnchor, lineBreak, NoteBlock, readNoteBlocks, uniqueNoteBlock } from './NoteBlocks';

export interface BlockExtraction {
  blockId: string;
  content: string;
  inferredTitle: string;
}

export class BlockManager {
  private app: App;

  constructor(app: App) {
    this.app = app;
  }

  /**
   * Generates a concise, unique block id.
   */
  public generateBlockId(): string {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let id = 'ns-';
    for (let i = 0; i < 6; i++) {
      id += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return id;
  }

  /**
   * Cleans markdown formatting and trailing symbols from text, optionally preserving icon shortcodes.
   */
  public cleanFormatting(text: string, preserveShortcodes = true): string {
    let res = text
      .replace(/^#{1,6}\s+/, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/_([^_]+)_/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/[:\s-]+$/, '')
      .trim();

    if (!preserveShortcodes) {
      res = res.replace(/:[a-zA-Z0-9_-]+:\s*/g, '').trim();
    }

    return res;
  }

  /**
   * Infers a good title from markdown content (first heading, bold prefix, or first line),
   * preserving icon shortcodes (e.g. ":luc_layers:") so they can render.
   */
  public inferTitle(markdown: string, fallback = 'Note Block'): string {
    const trimmed = markdown.trim();
    if (!trimmed) return fallback;

    const iconMatch = trimmed.match(/^(:[a-zA-Z0-9_-]+:)\s*/);
    const leadingIcon = iconMatch ? iconMatch[1] + ' ' : '';
    const withoutIcon = iconMatch ? trimmed.substring(iconMatch[0].length) : trimmed;

    // Check for markdown heading: # Heading or ## Heading
    const headingMatch = withoutIcon.match(/^#{1,6}\s+([^\n]+)/m);
    if (headingMatch) {
      const title = this.cleanFormatting(headingMatch[1]);
      if (title) return `${leadingIcon}${title}`.trim();
    }

    // Check for bold lead-in: **Title:** or **Title**:
    const boldMatch = withoutIcon.match(/^\*\*([^*]+)\*\*/);
    if (boldMatch) {
      const title = this.cleanFormatting(boldMatch[1]);
      if (title) return `${leadingIcon}${title}`.trim();
    }

    // Check for callout: > [!info] Title
    const calloutMatch = withoutIcon.match(/^>\s*\[![^\]]+\]\s*([^\n]*)/m);
    if (calloutMatch && calloutMatch[1].trim()) {
      const title = this.cleanFormatting(calloutMatch[1]);
      if (title) return `${leadingIcon}${title}`.trim();
    }

    // First non-empty line
    const lines = withoutIcon.split('\n');
    for (const line of lines) {
      const clean = this.cleanFormatting(line.replace(/^[#\-*>\s0-9.]+\s*/, ''));
      if (clean) {
        const full = `${leadingIcon}${clean}`.trim();
        return full.length > 50 ? full.substring(0, 47) + '...' : full;
      }
    }

    return fallback;
  }

  public readBlocks(source: string): NoteBlock[] {
    return readNoteBlocks(source);
  }

  public extractOrAttachBlockId(editor: Editor, file: TFile): BlockExtraction | null {
    const source = editor.getValue();
    const from = editor.posToOffset(editor.getCursor('from'));
    const to = editor.posToOffset(editor.getCursor('to'));
    const firstContent = from + (source.slice(from, to).match(/^\s*/)?.[0].length ?? 0);
    const lastContent = from + source.slice(from, to).trimEnd().length;
    const blocks = readNoteBlocks(source);
    const block = blocks.find(candidate =>
      candidate.start <= firstContent && candidate.anchorEnd >= Math.max(firstContent, lastContent)
    );
    if (!block) return null;

    const blockId = this.getBlockId(blocks, block, source);
    if (blockId !== block.blockId) {
      this.replaceEditorText(editor, source, insertBlockAnchor(source, block, blockId));
    }
    return { blockId, content: block.content, inferredTitle: this.inferTitle(block.content, file.basename) };
  }

  public async linkBlock(file: TFile, snapshot: string, block: NoteBlock): Promise<string> {
    const blockId = this.getBlockId(readNoteBlocks(snapshot), block, snapshot);
    await this.modifySource(file, source => {
      if (source !== snapshot) throw new Error('The source note changed. Select the block again.');
      return block.blockId ? source : insertBlockAnchor(source, block, blockId);
    });
    return blockId;
  }

  private getBlockId(blocks: NoteBlock[], block: NoteBlock, source: string): string {
    if (block.blockId) {
      if (!uniqueNoteBlock(blocks, block.blockId)) {
        throw new Error('This block ID is used more than once in the source note.');
      }
      return block.blockId;
    }

    let blockId = this.generateBlockId();
    while (source.includes('^' + blockId)) blockId = this.generateBlockId();
    return blockId;
  }

  public findBlockContent(fileContent: string, blockId: string): string | null {
    return uniqueNoteBlock(readNoteBlocks(fileContent), blockId)?.content ?? null;
  }

  public updateBlockInContent(
    fileContent: string,
    blockId: string,
    newContent: string,
    expectedContent?: string
  ): string {
    const block = uniqueNoteBlock(readNoteBlocks(fileContent), blockId);
    if (!block) throw new Error('The source block is missing or its ID is ambiguous.');
    if (expectedContent !== undefined && block.content !== expectedContent.replace(/\r\n/g, '\n').trim()) {
      throw new Error('The source block changed while this card was open. Copy your edits before reopening the card.');
    }

    const content = newContent.trim().replace(/\r?\n/g, '\n');
    if (block.content === content) return fileContent;
    if (!content) throw new Error('A linked block needs content to keep its anchor.');

    const replacement = content.replace(/\n/g, lineBreak(fileContent));
    const contentEnd = block.start + replacement.length;
    const before = fileContent.slice(0, block.start);
    let updated: string;
    if (block.standaloneAnchor) {
      updated = before + replacement + fileContent.slice(block.end);
    } else {
      const withoutAnchor = before + replacement + fileContent.slice(block.anchorEnd);
      updated = insertBlockAnchor(withoutAnchor, { ...block, content, end: contentEnd }, blockId);
    }

    const saved = uniqueNoteBlock(readNoteBlocks(updated), blockId);
    if (saved?.start !== block.start || saved.content !== content) {
      throw new Error('Save linked edits within a single Markdown block.');
    }
    return updated;
  }

  public async modifySource(file: TFile, transform: (source: string) => string): Promise<void> {
    const openView = this.app.workspace.getLeavesOfType('markdown').map(leaf => leaf.view)
      .find((view): view is MarkdownView =>
        view instanceof MarkdownView && view.file === file && view.getMode() === 'source'
      );

    if (openView) {
      const source = openView.editor.getValue();
      this.replaceEditorText(openView.editor, source, transform(source));
    } else {
      await this.app.vault.process(file, transform);
    }
  }

  private replaceEditorText(editor: Editor, source: string, updated: string): void {
    if (source === updated) return;
    let start = 0;
    while (start < source.length && source[start] === updated[start]) start++;

    let oldEnd = source.length;
    let newEnd = updated.length;
    while (oldEnd > start && newEnd > start && source[oldEnd - 1] === updated[newEnd - 1]) {
      oldEnd--;
      newEnd--;
    }
    editor.replaceRange(updated.slice(start, newEnd), editor.offsetToPos(start), editor.offsetToPos(oldEnd));
  }
}
