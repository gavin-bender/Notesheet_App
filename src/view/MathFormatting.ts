const standaloneMath = /^(\$+)[ \t]*((?:\\.|[^$\\])+?)[ \t]*\1$/;
const codeFence = /^ {0,3}(?:`{3,}(?!`)[^`]*|~{3,}.*)$/;

function isBareBoxedMath(line: string): boolean {
  if (!/^\\boxed[ \t]*\{/.test(line)) return false;

  let depth = 0;
  for (const token of line.matchAll(/\\.|[{}]/g)) {
    if (token[0] === '{') {
      depth++;
    } else if (token[0] === '}') {
      depth--;
      if (depth === 0) return token.index === line.length - 1;
    }
  }
  return false;
}

/** Use display math for standalone equations in the rendered card. */
export function formatStandaloneMath(markdown: string): string {
  let fence = '';
  let mathFenceLength = 0;

  return markdown.split('\n').map(line => {
    const text = line.trim();
    if (mathFenceLength) {
      const closing = text.match(/^[^$]*(\${2,})$/)?.[1];
      if (closing && closing.length >= mathFenceLength) mathFenceLength = 0;
      return line;
    }

    if (fence) {
      if (line.match(/^ {0,3}(`{3,}|~{3,})[ \t\r]*$/)?.[1].startsWith(fence)) fence = '';
      return line;
    }

    if (codeFence.test(line.trimEnd())) {
      fence = text.match(/^(`+|~+)/)![0];
      return line;
    }
    if (/^(?: {4}| {0,3}\t)/.test(line)) return line;

    const math = text.match(standaloneMath)?.[2].trim();
    if (math) return `\n$$\n${math}\n$$\n`;
    if (isBareBoxedMath(text)) return `\n$$\n${text}\n$$\n`;

    mathFenceLength = text.match(/^(\${2,})[^$]*$/)?.[1].length ?? 0;
    return line;
  }).join('\n');
}
