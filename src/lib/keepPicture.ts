import type { SabiCanvasConfig } from '@sabi-canvas/contexts/SabiCanvasConfigContext';

/** Pixabay's picture links stop working after a day, and its terms ask for a copy of your own. */
const EXPIRES = /^https:\/\/pixabay\.com\/get\//i;

/**
 * An address that keeps working for a picture going into a design: the host's
 * own copy (`config.uploadImageFile`) when the link would expire, or the same
 * address when it lasts, the host stores no files, or the copy fails.
 */
export async function keepPicture(src: string, uploadImageFile: SabiCanvasConfig['uploadImageFile']): Promise<string> {
  if (!uploadImageFile || !EXPIRES.test(src)) return src;
  try {
    const response = await fetch(src);
    if (!response.ok) return src;
    const blob = await response.blob();
    const extension = blob.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
    const uploaded = await uploadImageFile(new File([blob], `illustration.${extension}`, { type: blob.type || 'image/png' }));
    return uploaded.src || src;
  } catch {
    return src;
  }
}
