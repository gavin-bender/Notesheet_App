interface IconShortcodesApi {
  hasIcon?: (id: string) => boolean;
  getIcon?: (id: string) => unknown;
  getSVGIcon?: (id: string) => Promise<unknown>;
  getIconFromUser?: () => Promise<unknown>;
}

export function getIconShortcodesApi(window: Window | null): IconShortcodesApi | undefined {
  if (!window || !('IconSCAPIv0' in window)) return undefined;
  const api = window.IconSCAPIv0;
  return api && typeof api === 'object' ? api : undefined;
}

export function getSelectedIconId(result: unknown): string {
  if (typeof result === 'string') return result;
  if (!result || typeof result !== 'object') return '';
  if ('id' in result && typeof result.id === 'string' && result.id) return result.id;
  if ('name' in result && typeof result.name === 'string') return result.name;
  return '';
}
