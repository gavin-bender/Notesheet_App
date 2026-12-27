import { Notice } from 'obsidian';

export function onUiAction(action: () => void | Promise<void>): () => void {
  return () => {
    const result = action();
    if (result) {
      void result.catch((error: unknown) => {
        console.error('Notesheet action failed:', error);
        new Notice('Notesheet could not complete the action.');
      });
    }
  };
}
