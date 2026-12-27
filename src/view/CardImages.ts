import { App, FuzzySuggestModal, TFile } from 'obsidian';

const imageExtensions = ['avif', 'bmp', 'gif', 'jpeg', 'jpg', 'png', 'svg', 'webp'];
export const imageFileAccept = imageExtensions.map(extension => `.${extension}`).join(',');

export function isImageFile(filename: string): boolean {
  const dot = filename.lastIndexOf('.');
  return dot > 0 && imageExtensions.includes(filename.slice(dot + 1).toLowerCase());
}

export async function importCardImage(app: App, image: File, sourcePath: string): Promise<TFile> {
  const filename = image.name.replace(/[\\/:*?"<>|#^\[\]]/g, '-');
  const data = await image.arrayBuffer();
  if (app.fileManager.getAvailablePathForAttachment) {
    const path = await app.fileManager.getAvailablePathForAttachment(filename, sourcePath);
    return app.vault.createBinary(path, data);
  }

  // Older Obsidian versions do not expose the configured attachment location.
  const folder = sourcePath.slice(0, sourcePath.lastIndexOf('/') + 1);
  const extension = filename.lastIndexOf('.');
  let path = folder + filename;
  for (let suffix = 1; app.vault.getAbstractFileByPath(path); suffix++) {
    path = `${folder}${filename.slice(0, extension)} ${suffix}${filename.slice(extension)}`;
  }
  return app.vault.createBinary(path, data);
}

export class CardImagePicker extends FuzzySuggestModal<TFile> {
  constructor(app: App, private readonly onSelect: (image: TFile) => void) {
    super(app);
    this.setPlaceholder('Search vault images…');
    this.emptyStateText = 'No matching images in the vault';
  }

  getItems(): TFile[] {
    return this.app.vault.getFiles().filter(file => isImageFile(file.name));
  }

  getItemText(file: TFile): string {
    return file.path;
  }

  onChooseItem(file: TFile): void {
    this.onSelect(file);
  }
}
