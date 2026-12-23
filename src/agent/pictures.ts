import axios from 'axios';
import type { SabiCanvasConfig } from '@sabi-canvas/contexts/SabiCanvasConfigContext';
import type { PixabayHit } from '@sabi-canvas/hooks/usePixabayGraphics';
import type { UnsplashImage } from '@sabi-canvas/hooks/usePhotosQuery';
import { pixabayAddresses } from '@sabi-canvas/lib/pixabay';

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
  /** More addresses of the small copy, for when the first can't be read. */
  spare?: string[];
}

/** More addresses of pictures found so far: the assistant only repeats the first. */
const others = new Map<string, string[]>();
export const otherAddressesOf = (src: string): string[] => others.get(src) ?? [];

const proxied = (config: SabiCanvasConfig, url: string | undefined, path: string) =>
  url || (config.proxy?.baseUrl ? `${config.proxy.baseUrl.replace(/\/$/, '')}/${path}` : undefined);

/** Fewer pictures than this of the shape asked for is no choice. */
const FEW = 4;

const shapeOf = ({ width, height }: { width: number; height: number }) => {
  const ratio = width / height;
  return ratio > 1.15 ? 'landscape' : ratio < 0.87 ? 'portrait' : 'square';
};

/** What was asked for, then plainer: a library finds nothing for a long description. */
async function plainer<T>(query: string, search: (words: string) => Promise<T[]>): Promise<T[]> {
  const words = query.split(/\s+/);
  const found = await search(query);
  return found.length || words.length < 3 ? found : search(words.slice(0, 2).join(' '));
}

async function fromUnsplash(config: SabiCanvasConfig, query: string, shape?: string): Promise<FoundPicture[]> {
  const proxyUrl = proxied(config, config.proxy?.unsplashUrl, 'unsplash/photos');
  if (!proxyUrl && !config.unsplashAccessKey) return [];
  const orientation = shape === 'square' ? 'squarish' : shape;
  const params = { query, per_page: 20, page: 1, ...(orientation ? { orientation } : {}) };
  const { data } = proxyUrl
    ? await axios.get(proxyUrl, { params })
    : await axios.get('https://api.unsplash.com/search/photos', { params: { ...params, client_id: config.unsplashAccessKey } });
  // `regular` is 1080 px wide, whatever the photo's own size
  return (((Array.isArray(data) ? data : data?.results) ?? []) as UnsplashImage[]).map((photo) => ({
    src: photo.urls.regular,
    width: 1080,
    height: Math.round((1080 * photo.height) / photo.width),
    description: photo.alt_description ?? undefined,
    preview: photo.urls.small,
  }));
}

async function fromPixabay(config: SabiCanvasConfig, query: string, kind: Record<string, string>): Promise<FoundPicture[]> {
  const proxyUrl = proxied(config, config.proxy?.pixabayUrl, 'pixabay');
  if (!proxyUrl && !config.pixabayApiKey) return [];
  const params = { q: query, per_page: 20, page: 1, ...kind };
  const { data } = proxyUrl
    ? await axios.get(proxyUrl, { params })
    : await axios.get('https://pixabay.com/api/', { params: { ...params, key: config.pixabayApiKey } });
  return ((data?.hits ?? []) as PixabayHit[]).map((hit) => {
    const { large: [src, ...more], small: [preview, ...spare] } = pixabayAddresses(hit);
    if (more.length) others.set(src, more);
    return { src, width: hit.imageWidth, height: hit.imageHeight, description: hit.tags, preview, spare };
  });
}

const hasUnsplash = (config: SabiCanvasConfig) => !!(config.proxy?.baseUrl || config.proxy?.unsplashUrl || config.unsplashAccessKey);
const hasPixabay = (config: SabiCanvasConfig) => !!(config.proxy?.baseUrl || config.proxy?.pixabayUrl || config.pixabayApiKey);

/** Photos from Unsplash, or from Pixabay when that isn't set up, fails or has none. Null when the host has neither. */
export async function searchPhotos(config: SabiCanvasConfig, query: string, shape: string | undefined, limit: number): Promise<FoundPicture[] | null> {
  if (!hasUnsplash(config) && !hasPixabay(config)) return null;
  const pixabay = (from: SabiCanvasConfig, words: string, asked?: string) => {
    const orientation = asked === 'portrait' ? 'vertical' : asked === 'landscape' ? 'horizontal' : undefined;
    return fromPixabay(from, words, { image_type: 'photo', ...(orientation ? { orientation } : {}) });
  };
  let photos: FoundPicture[] = [];
  let failure: unknown;
  for (const source of [fromUnsplash, pixabay]) {
    try {
      photos = await plainer(query, (words) => source(config, words, shape));
      // Too few of that shape to choose from: add the other shapes, which are listed after them
      if (shape && photos.length < FEW) photos = [...photos, ...await plainer(query, (words) => source(config, words))];
      if (photos.length) break;
    } catch (error) {
      failure = error;
    }
  }
  if (!photos.length && failure) throw failure;
  const found = [...new Map(photos.map((photo) => [photo.src, photo])).values()];
  const wanted = shape ? found.filter((photo) => shapeOf(photo) === shape) : found;
  // A few of the right shape beat many of the wrong one, but one or two is no choice
  return (wanted.length >= FEW ? wanted : [...wanted, ...found.filter((photo) => !wanted.includes(photo))]).slice(0, limit);
}

/** Null when the host has no illustration source. */
export async function searchIllustrations(config: SabiCanvasConfig, query: string, limit: number): Promise<FoundPicture[] | null> {
  if (!hasPixabay(config)) return null;
  const found = await plainer(query, (words) => fromPixabay(config, words, { image_type: 'illustration', colors: 'transparent' }));
  return found.slice(0, limit);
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
export async function contactSheet(sources: (string | null | undefined | (string | undefined)[])[], columns = 4): Promise<{ mimeType: string; data: string } | null> {
  // Each may come with more addresses to try: photo sites refuse some of a burst of requests
  const images = await Promise.all(sources.map(async (source) => {
    for (const src of [source].flat()) {
      const image = src ? await loadImage(src) : null;
      if (image) return image;
    }
    return null;
  }));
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
