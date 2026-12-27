import type { NotesheetData } from '../types';

export function getNotesheetPayload(content: string): string | undefined {
  return content.match(/```notesheet(?:-data)?\s*\n([\s\S]*?)\r?\n```/)?.[1];
}

export function serializeNotesheet(data: NotesheetData): string {
  const jsonStr = JSON.stringify(data, null, 2);
  return `---
notesheet: true
title: ${JSON.stringify(data.title)}
pageSize: ${data.settings.pageSize}
columns: ${data.settings.columns}
fontSize: ${data.settings.fontSize}
updatedAt: ${new Date().toISOString()}
---

\`\`\`notesheet-data
${jsonStr}
\`\`\`
`;
}
