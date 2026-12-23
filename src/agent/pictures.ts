import axios from 'axios';
import type { SabiCanvasConfig } from '@sabi-canvas/contexts/SabiCanvasConfigContext';
import type { PixabayHit } from '@sabi-canvas/hooks/usePixabayGraphics';
import type { UnsplashImage } from '@sabi-canvas/hooks/usePhotosQuery';

/*
 * The same photo and illustration sources as the editor's own panels, through
 * the host's proxy or keys.
 */

export interface FoundPicture {
  src: string;
  width: number;
  height: number;
  description?: string;
  /** A small copy, for looking through many. */
  preview?: string;
}

const proxied = (config: SabiCanvasConfig, url: string | undefined, path: string) =>
  url || (config.proxy?.baseUrl ? `${config.proxy.baseUrl.replace(/\/$/, '')}/${path}` : undefined);

const shapeOf = ({ width, height }: { width: number; height: number }) => {
  const ratio = width / height;
  return ratio > 1.15 ? 'landscape' : ratio < 0.87 ? 'portrait' : 'square';
};

/** Null when the host has no photo source. */
export async function searchPhotos(config: SabiCanvasConfig, query: string, shape: string | undefined, limit: number): Promise<FoundPicture[] | null> {
  const proxyUrl = proxied(config, config.proxy?.unsplashUrl, 'unsplash/photos');
  if (!proxyUrl && !config.unsplashAccessKey) return null;
  const params = { query, per_page: 20, page: 1 };
  const { data } = proxyUrl
    ? await axios.get(proxyUrl, { params })
    : await axios.get('https://api.unsplash.com/search/photos', { params: { ...params, client_id: config.unsplashAccessKey } });
  const photos = ((Array.isArray(data) ? data : data?.results) ?? []) as UnsplashImage[];
  const wanted = shape ? photos.filter((photo) => shapeOf(photo) === shape) : photos;
  // `regular` is 1080 px wide, whatever the photo's own size
  return (wanted.length ? wanted : photos).slice(0, limit).map((photo) => ({
    src: photo.urls.regular,
    width: 1080,
    height: Math.round((1080 * photo.height) / photo.width),
    description: photo.alt_description ?? undefined,
    preview: photo.urls.small,
  }));
}

/** Null when the host has no illustration source. */
export async function searchIllustrations(config: SabiCanvasConfig, query: string, limit: number): Promise<FoundPicture[] | null> {
  const proxyUrl = proxied(config, config.proxy?.pixabayUrl, 'pixabay');
  if (!proxyUrl && !config.pixabayApiKey) return null;
  const params = { q: query, per_page: 20, page: 1, image_type: 'illustration', colors: 'transparent' };
  const { data } = proxyUrl
    ? await axios.get(proxyUrl, { params })
    : await axios.get('https://pixabay.com/api/', { params: { ...params, key: config.pixabayApiKey } });
  return ((data?.hits ?? []) as PixabayHit[]).slice(0, limit).map((hit) => ({
    src: hit.largeImageURL || hit.webformatURL,
    width: hit.imageWidth,
    height: hit.imageHeight,
    description: hit.tags,
    preview: hit.webformatURL,
  }));
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    const timer = setTimeout(() => resolve(null), 8_000);
    image.crossOrigin = 'anonymous';
    image.onload = () => { clearTimeout(timer); resolve(image); };
    image.onerror = () => { clearTimeout(timer); resolve(null); };
    image.src = src;
  });

/**
 * Several pictures as one, numbered from 1, so a model can choose by eye for
 * the price of a single picture. Null when none could be drawn.
 */
export async function contactSheet(sources: (string | null | undefined)[], columns = 4): Promise<{ mimeType: string; data: string } | null> {
  const images = await Promise.all(sources.map((src) => (src ? loadImage(src) : null)));
  if (!images.some(Boolean)) return null;
  const cell = 240;
  const gap = 12;
  const label = 26;
  const across = Math.min(columns, sources.length);
  const canvas = document.createElement('canvas');
  canvas.width = across * (cell + gap) + gap;
  canvas.height = Math.ceil(sources.length / across) * (cell + label + gap) + gap;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.font = 'bold 20px sans-serif';
  context.textBaseline = 'top';
  images.forEach((image, index) => {
    const x = gap + (index % across) * (cell + gap);
    const y = gap + Math.floor(index / across) * (cell + label + gap);
    context.fillStyle = '#111827';
    context.fillText(String(index + 1), x, y);
    context.fillStyle = '#e5e7eb';
    context.fillRect(x, y + label, cell, cell);
    if (!image) return;
    const scale = Math.min(cell / image.naturalWidth, cell / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    context.drawImage(image, x + (cell - width) / 2, y + label + (cell - height) / 2, width, height);
  });
  try {
    return { mimeType: 'image/jpeg', data: canvas.toDataURL('image/jpeg', 0.72).split(',')[1] };
  } catch {
    // A picture from a site that doesn't allow it to be read back
    return null;
  }
}
