import type { SabiCanvasConfig } from '@sabi-canvas/contexts/SabiCanvasConfigContext';

/** Pixabay's search links stop working after a day, and its terms ask for a copy of your own. */
const NEEDS_A_COPY = /^https:\/\/(cdn\.)?pixabay\.com\//i;

/**
 * An address that keeps working for a picture going into a design: the host's
 * own copy (`config.uploadImageFile`) when the picture needs one, or the same
 * address when it lasts, the host stores no files, or the copy fails.
 * `others` are more addresses of the same picture, tried in turn.
 */
export async function keepPicture(src: string, uploadImageFile: SabiCanvasConfig['uploadImageFile'], others: string[] = []): Promise<string> {
  if (!uploadImageFile || !NEEDS_A_COPY.test(src)) return src;
  for (const address of [src, ...others]) {
    try {
      const response = await fetch(address);
      if (!response.ok) continue;
      const blob = await response.blob();
      const extension = blob.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
      const uploaded = await uploadImageFile(new File([blob], `illustration.${extension}`, { type: blob.type || 'image/png' }));
      return uploaded.src || address;
    } catch {
      // Try the next address
    }
  }
  return src;
}
