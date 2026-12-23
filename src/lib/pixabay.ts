import type { PixabayHit } from '@sabi-canvas/hooks/usePixabayGraphics';

/**
 * Where a Pixabay picture can be loaded from, best first. The links its search
 * gives (pixabay.com/get/…) refuse several requests in a row for seconds at a
 * time and stop working after a day. The same picture on its file server
 * doesn't do either, so that comes first and the given links are for when a
 * size is missing there.
 */
export function pixabayAddresses(hit: Pick<PixabayHit, 'previewURL' | 'webformatURL' | 'largeImageURL'>): { large: string[]; small: string[] } {
  const onFileServer = (size: number) => {
    const address = hit.previewURL?.replace(/_150(\.\w+)$/, `_${size}$1`);
    return address && address !== hit.previewURL ? address : '';
  };
  return {
    large: [onFileServer(1280), hit.largeImageURL, hit.webformatURL].filter(Boolean),
    small: [onFileServer(640), hit.previewURL, hit.webformatURL].filter(Boolean),
  };
}
