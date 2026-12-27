const types: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', svg: 'image/svg+xml'
};

export const imageAccept = Object.keys(types).map(extension => '.' + extension).join(',');
export const embeddedImage = /^data:image\/(?:png|jpeg|gif|webp|avif|bmp);base64,[a-z0-9+/]+=*$/i;

async function rasterizeSvg(blob: Blob): Promise<string> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    // Rasterize at a useful print resolution while respecting the canvas size limit.
    const scale = Math.min(3, 4096 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not convert the SVG image.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function imageMarkdown(file: File): Promise<string> {
  const extension = file.name.split('.').at(-1)?.toLowerCase() ?? '';
  const type = Object.values(types).includes(file.type) ? file.type
    : Object.hasOwn(types, extension) ? types[extension] : undefined;
  if (!type) throw new Error(`Unsupported image format for “${file.name}”.`);
  const blob = file.slice(0, file.size, type);
  const image = type === 'image/svg+xml' ? await rasterizeSvg(blob)
    : await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error(`Could not read “${file.name}”.`));
      reader.readAsDataURL(blob);
    });
  if (!embeddedImage.test(image)) throw new Error(`Could not embed “${file.name}”.`);
  const alt = file.name.replace(/\.[^.]+$/, '').replace(/[\[\]\\\r\n]/g, ' ').trim() || 'Image';
  return `![${alt}](${image})`;
}
