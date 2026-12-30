import type { AtlasMedia } from '../types/models';

/** Where to load a photo or clip from: Storage URL for new media, inline data for old. */
export function mediaSrc(item: Pick<AtlasMedia, 'url' | 'data'>): string {
  return item.url || item.data || '';
}

/** True when a record still carries inline base64 media that should move to Storage. */
export function hasInlineMedia(media: AtlasMedia[] | undefined): boolean {
  return Boolean(media?.some(item => item.data && !item.url));
}
