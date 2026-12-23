import type { SabiCanvasConfig } from '@sabi-canvas/contexts/SabiCanvasConfigContext';

/*
 * Taking the background out of a picture. Two ways: here in the browser, free
 * and at once, when the background is one plain colour (a logo or a product
 * shot on white); and the host's background remover (its proxy, or Cloudinary)
 * for everything else.
 */

export type RemovalConfig = Pick<SabiCanvasConfig, 'proxy' | 'cloudinaryCloudName' | 'cloudinaryUploadPreset' | 'uploadImageFile'>;

/** A picture without its background. The picture keeps its own size, so crops still fit it. */
export interface CutOut {
  src: string;
  /** What is left, in the picture's own pixels. */
  subject: { x: number; y: number; width: number; height: number };
  /** The sides where the subject runs into the picture's edge, e.g. a person cut off at the waist. */
  cutAt: ('top' | 'right' | 'bottom' | 'left')[];
  /** `kept`: it had no background to begin with. */
  by: 'browser' | 'service' | 'kept';
}

const MAX_POLL_ATTEMPTS = 30;
const POLL_INTERVAL_MS = 2000;

const delay = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });

const loadPicture = (src: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image.naturalWidth ? image : null);
    image.onerror = () => resolve(null);
    image.src = src;
  });

// ── The host's remover ──────────────────────────────────────────────────────

const proxyUrlOf = ({ proxy }: RemovalConfig) =>
  proxy?.removeBackgroundUrl || (proxy?.baseUrl ? `${proxy.baseUrl.replace(/\/$/, '')}/remove-background` : undefined);

export const hasBackgroundRemover = (config: RemovalConfig) =>
  !!proxyUrlOf(config) || !!(config.cloudinaryCloudName && config.cloudinaryUploadPreset);

/** The result's address works a few seconds after it is given, once the picture has been made. */
const waitForDerivedImage = async (src: string) => {
  for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt += 1) {
    if (await loadPicture(`${src}${src.includes('?') ? '&' : '?'}_=${Date.now()}_${attempt}`)) return;
    if (attempt < MAX_POLL_ATTEMPTS - 1) await delay(POLL_INTERVAL_MS);
  }
  throw new Error('Background removal timed out. Try again in a moment.');
};

/** Sends a picture to the host's remover and waits for the result's address. Throws with a reason people can read. */
export async function removeBackgroundWithService(src: string, config: RemovalConfig, onProcessing?: () => void): Promise<string> {
  const proxyUrl = proxyUrlOf(config);
  if (proxyUrl) {
    const response = await fetch(proxyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: src }),
    });
    const payload = (await response.json()) as { resultUrl?: string; message?: string; error?: string };
    if (!response.ok) throw new Error(payload?.message || payload?.error || `Background removal request failed (${response.status})`);
    if (!payload.resultUrl) throw new Error('Server did not return a valid result URL for the processed image.');
    onProcessing?.();
    await waitForDerivedImage(payload.resultUrl);
    return payload.resultUrl;
  }

  const { cloudinaryCloudName: cloudName, cloudinaryUploadPreset: uploadPreset } = config;
  if (!cloudName || !uploadPreset) throw new Error('Background removal is not configured. Configure backend proxy or pass Cloudinary credentials.');
  const formData = new FormData();
  formData.append('file', src);
  formData.append('upload_preset', uploadPreset);
  const uploadResponse = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, { method: 'POST', body: formData });
  if (!uploadResponse.ok) throw new Error('Upload failed. Confirm your unsigned Cloudinary upload preset is enabled.');
  const { public_id: publicId } = (await uploadResponse.json()) as { public_id?: string };
  if (!publicId) throw new Error('Cloudinary did not return a public ID for the uploaded image.');
  onProcessing?.();
  const resultUrl = `https://res.cloudinary.com/${cloudName}/image/upload/e_background_removal/${publicId.split('/').map(encodeURIComponent).join('/')}.png`;
  await waitForDerivedImage(resultUrl);
  return resultUrl;
}

// ── In the browser ──────────────────────────────────────────────────────────

/** Larger pictures are left to the service: reading every pixel would freeze a phone. */
const MAX_PIXELS = 12_000_000;
/** How far from the background's colour (0 to 255, the channel that differs most) still counts as background. */
const SAME = 14;
/** From here on it's the subject. Between the two is its soft edge. */
const APART = 72;
/** Nearly the background's very colour. */
const SHUT_IN = 6;

type Pixels = { data: Uint8ClampedArray; width: number; height: number };

const farFrom = ({ data }: Pixels, index: number, [r, g, b]: number[]) =>
  Math.max(Math.abs(data[index * 4] - r), Math.abs(data[index * 4 + 1] - g), Math.abs(data[index * 4 + 2] - b));

const edgePixels = (width: number, height: number) => {
  const found: number[] = [];
  for (let x = 0; x < width; x += 1) found.push(x, (height - 1) * width + x);
  for (let y = 1; y < height - 1; y += 1) found.push(y * width, y * width + width - 1);
  return found;
};

/**
 * Clears a plain background in place, working in from the picture's edges, so
 * the same colour inside the subject stays. False, with nothing changed, when
 * the background isn't plain enough for a clean result: a photo's real
 * background, a shadow under a product. `rough` accepts such a shadow and
 * leaves it in, for when there is no other way. It never accepts a real
 * background: guessing there eats into faces and clothes.
 */
export function clearPlainBackground(pixels: Pixels, rough = false): boolean {
  const { data, width, height } = pixels;
  const total = width * height;
  if (width < 8 || height < 8) return false;
  const edge = edgePixels(width, height);

  const middle = (channel: number) => {
    const values = edge.map((index) => data[index * 4 + channel]).sort((a, b) => a - b);
    return values[values.length >> 1];
  };
  const back = [middle(0), middle(1), middle(2)];
  // A subject may run off one side; the rest of the edge must be the plain colour
  let line = edge.filter((index) => farFrom(pixels, index, back) <= SAME);
  if (line.length / edge.length < 0.8) return false;
  // On a dark ground, shadowed hair, skin and clothes are the background's colour
  if (rough && Math.max(...back) < 150) return false;

  // 1 cleared, 2 soft edge
  const mark = new Uint8Array(total);
  line.forEach((index) => { mark[index] = 1; });
  let cleared = line.length;
  let rim: number[] = [];
  const around = (index: number, visit: (near: number) => void) => {
    const x = index % width;
    if (x > 0) visit(index - 1);
    if (x < width - 1) visit(index + 1);
    if (index >= width) visit(index - width);
    if (index < total - width) visit(index + width);
  };
  while (line.length) {
    const next: number[] = [];
    for (const index of line) around(index, (near) => {
      if (mark[near]) return;
      if (farFrom(pixels, near, back) <= SAME) { mark[near] = 1; cleared += 1; next.push(near); } else { mark[near] = 2; rim.push(near); }
    });
    line = next;
  }
  const share = cleared / total;
  if (share < 0.04 || share > 0.985) return false;

  // The same colour shut in by the subject: a hole (a bag's handle) or a part of it (a white label)? Only the service can tell
  if (!rough) {
    let shutIn = 0;
    for (let index = 0; index < total; index += 1) if (!mark[index] && farFrom(pixels, index, back) <= SHUT_IN) shutIn += 1;
    if (shutIn / total > 0.003) return false;
  }

  // The soft edge is a pixel or two wide. Wider means a shadow, a glow or a fade: that would stay as a dirty halo
  const outline = rim.length;
  let soft = rim.filter((index) => farFrom(pixels, index, back) < APART);
  const edges = [...soft];
  for (let step = 0; step < 6 && soft.length; step += 1) {
    const next: number[] = [];
    for (const index of soft) around(index, (near) => {
      if (mark[near] || farFrom(pixels, near, back) >= APART) return;
      mark[near] = 2;
      next.push(near);
    });
    if (step < 2) edges.push(...next);
    else if (!rough && next.length > outline * 0.12) return false;
    soft = next;
  }
  rim = edges;

  for (let index = 0; index < total; index += 1) if (mark[index] === 1) data[index * 4 + 3] = 0;
  // What shows through a soft edge is the old background's colour: take it out
  for (const index of rim) {
    const share = Math.min(1, Math.max(0, (farFrom(pixels, index, back) - SAME) / (APART - SAME)));
    const at = index * 4;
    if (share <= 0.02) { data[at + 3] = 0; continue; }
    for (let channel = 0; channel < 3; channel += 1) data[at + channel] = (data[at + channel] - (1 - share) * back[channel]) / share;
    data[at + 3] = Math.round(data[at + 3] * share);
  }
  return true;
}

/** Where the visible part is, and which of the picture's edges it runs into. Null when nothing is left, or nothing was taken out. */
export function subjectOf({ data, width, height }: Pixels): Pick<CutOut, 'subject' | 'cutAt'> | null {
  const rows = new Uint32Array(height);
  const columns = new Uint32Array(width);
  let seen = 0;
  for (let y = 0, index = 3; y < height; y += 1) for (let x = 0; x < width; x += 1, index += 4) if (data[index] > 40) { rows[y] += 1; columns[x] += 1; seen += 1; }
  const share = seen / (width * height);
  if (share < 0.005 || share > 0.99) return null;
  // A few stray dots are not the subject
  const first = (line: Uint32Array, least: number) => line.findIndex((count) => count > least);
  const last = (line: Uint32Array, least: number) => { let index = line.length - 1; while (index > 0 && line[index] <= least) index -= 1; return index; };
  const [top, bottom, left, right] = [first(rows, width * 0.003), last(rows, width * 0.003), first(columns, height * 0.003), last(columns, height * 0.003)];
  if (top < 0 || left < 0) return null;
  const cutAt: CutOut['cutAt'] = [];
  const across = right - left + 1;
  const down = bottom - top + 1;
  if (top <= 1 && rows[top] > across * 0.12) cutAt.push('top');
  if (right >= width - 2 && columns[right] > down * 0.12) cutAt.push('right');
  if (bottom >= height - 2 && rows[bottom] > across * 0.12) cutAt.push('bottom');
  if (left <= 1 && columns[left] > down * 0.12) cutAt.push('left');
  return { subject: { x: left, y: top, width: across, height: down }, cutAt };
}

/** Draws a picture and reads it back. Null when its site doesn't allow that. */
function read(image: HTMLImageElement, maxSide = Infinity) {
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  try {
    return { canvas, context, pixels: context.getImageData(0, 0, canvas.width, canvas.height), scale };
  } catch {
    return null;
  }
}

/** The subject of a finished picture, measured on a small copy. */
async function measured(src: string): Promise<Pick<CutOut, 'subject' | 'cutAt'> | null> {
  const image = await loadPicture(src);
  const small = image && read(image, 600);
  const found = small && subjectOf(small.pixels);
  if (!found) return null;
  const { scale } = small;
  const { x, y, width, height } = found.subject;
  return {
    subject: {
      x: x / scale, y: y / scale,
      width: Math.min(image.naturalWidth - x / scale, width / scale), height: Math.min(image.naturalHeight - y / scale, height / scale),
    },
    cutAt: found.cutAt,
  };
}

async function inBrowser(image: HTMLImageElement, config: RemovalConfig, rough: boolean): Promise<string | null> {
  if (image.naturalWidth * image.naturalHeight > MAX_PIXELS) return null;
  const drawn = read(image);
  if (!drawn || !clearPlainBackground(drawn.pixels, rough)) return null;
  drawn.context.putImageData(drawn.pixels, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => { drawn.canvas.toBlob(resolve, 'image/png'); });
  if (!blob) return null;
  if (!config.uploadImageFile) return drawn.canvas.toDataURL('image/png');
  const uploaded = await config.uploadImageFile(new File([blob], 'cut-out.png', { type: 'image/png' }));
  return uploaded.src || null;
}

/** Pictures cut out while this page is open: asking again costs nothing. */
const done = new Map<string, Promise<CutOut | null>>();

async function cut(src: string, config: RemovalConfig): Promise<CutOut | null> {
  const image = await loadPicture(src);
  if (!image) return null;
  const result = async (made: string | null, by: CutOut['by']): Promise<CutOut | null> => {
    const found = made && await measured(made);
    return found ? { src: made, by, ...found } : null;
  };
  const small = read(image, 300);
  if (small) {
    const edge = edgePixels(small.pixels.width, small.pixels.height);
    if (edge.filter((index) => small.pixels.data[index * 4 + 3] < 20).length > edge.length * 0.5) return result(src, 'kept');
  }
  const plain = await inBrowser(image, config, false).catch(() => null);
  if (plain) return result(plain, 'browser');
  if (hasBackgroundRemover(config)) {
    const made = await removeBackgroundWithService(src, config).catch((error: unknown) => {
      console.warn('Sabi Canvas: the background remover failed', error);
      return null;
    });
    const served = await result(made, 'service');
    if (served) return served;
  }
  // No remover, or it failed: a rough result on a nearly plain background still beats none
  return result(await inBrowser(image, config, true).catch(() => null), 'browser');
}

/**
 * A picture without its background, the cheapest way that gives a clean
 * result: as it is when it has none, in the browser when the background is
 * plain, else with the host's remover. Null when it can't be done.
 */
export function cutOut(src: string, config: RemovalConfig): Promise<CutOut | null> {
  const before = done.get(src);
  if (before) return before;
  const work = cut(src, config).then((found) => {
    if (!found) done.delete(src);
    return found;
  });
  done.set(src, work);
  return work;
}
