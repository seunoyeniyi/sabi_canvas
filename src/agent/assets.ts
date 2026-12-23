import { getCustomFontDefinitions, getGoogleFontCatalog } from '@sabi-canvas/lib/fontCatalog';
import { ensureFontFamiliesReady } from '@sabi-canvas/lib/fontLoader';
import { loadIcon, searchIcons, type LoadedIcon } from '@sabi-canvas/lib/icons';
import { keepPicture } from '@sabi-canvas/lib/keepPicture';
import { loadPictureSize } from '@sabi-canvas/lib/printOnDemand';
import { cutOut, type CutOut, type RemovalConfig } from '@sabi-canvas/lib/removeBackground';
import { isSvgSrc } from '@sabi-canvas/lib/svgColorUtils';
import type { CanvasObject } from '@sabi-canvas/types/canvas-objects';
import { fontsOn } from './describe';
import { otherAddressesOf } from './pictures';
import type { ChangeDesignInput } from './types';

/** Everything a change needs from the network, loaded before the page is touched, so the change itself is instant. */
export interface DesignAssets {
  /** Each asked-for picture's own size, and the address to keep in the design. Null when it can't be opened. */
  pictures: Map<string, { width: number; height: number; src: string } | null>;
  /** Pictures without their background, by the address kept in the design. Null when it couldn't be taken out. */
  cutouts: Map<string, CutOut | null>;
  icons: Map<string, LoadedIcon | null>;
  /** The font each asked-for name stands for. Null when there's no such font. */
  fonts: Map<string, string | null>;
  /** Names of icons like one that doesn't exist. */
  similarIcons: Map<string, string[]>;
}

const PICTURE_TIMEOUT_MS = 15_000;
const FONT_TIMEOUT_MS = 8_000;
/** The remover's first answer for a picture takes several seconds. What comes later is kept, for when it's asked again. */
const CUT_TIMEOUT_MS = 40_000;

const within = <T>(work: Promise<T>, ms: number, otherwise: T) =>
  Promise.race([work, new Promise<T>((resolve) => { setTimeout(() => resolve(otherwise), ms); })]);

const isPicture = (src: string) => /^(https?:\/\/|data:image\/|blob:|\/)/i.test(src);

export async function loadAssets(
  input: ChangeDesignInput,
  objects: CanvasObject[],
  config: RemovalConfig = {},
): Promise<DesignAssets> {
  const items = input.items ?? [];
  const assets: DesignAssets = { pictures: new Map(), cutouts: new Map(), icons: new Map(), fonts: new Map(), similarIcons: new Map() };

  const { uploadImageFile } = config;
  const sources = new Set<string>();
  if (input.background?.image) sources.add(input.background.image);
  items.forEach((item) => item.src && sources.add(item.src));
  const icons = new Set(items.map((item) => item.icon).filter((icon): icon is string => !!icon));
  const wanted = new Set<string>();
  items.forEach((item) => {
    if (item.font) wanted.add(item.font);
    item.spans?.forEach((span) => span.fontFamily && wanted.add(span.fontFamily));
  });
  input.refont?.forEach(({ to }) => wanted.add(to));

  const catalog = wanted.size ? [...getCustomFontDefinitions(), ...(await getGoogleFontCatalog())] : [];
  const byName = new Map(catalog.map((font) => [font.family.toLowerCase(), font.family]));
  const used = new Map(fontsOn(objects).map((font) => [font.toLowerCase(), font]));
  wanted.forEach((font) => {
    const key = font.replace(/["']/g, '').split(',')[0].trim().toLowerCase();
    assets.fonts.set(font, byName.get(key) ?? used.get(key) ?? null);
  });

  await Promise.all([
    ...[...sources].map(async (src) => {
      const addresses = isPicture(src) ? [src, ...otherAddressesOf(src)] : [];
      let kept: { width: number; height: number; src: string } | null = null;
      for (let index = 0; index < addresses.length && !kept; index += 1) {
        const size = await within(loadPictureSize(addresses[index]), PICTURE_TIMEOUT_MS / Math.min(addresses.length, 2), null);
        if (size) kept = { ...size, src: await within(keepPicture(addresses[index], uploadImageFile, addresses.slice(index + 1)), PICTURE_TIMEOUT_MS * 2, addresses[index]) };
      }
      assets.pictures.set(src, kept);
    }),
    ...[...icons].map(async (name) => {
      const icon = await within(loadIcon(name).catch(() => null), PICTURE_TIMEOUT_MS, null);
      assets.icons.set(name, icon);
      if (!icon) assets.similarIcons.set(name, await within(searchIcons(name.split(':').pop()!.replace(/[-_]/g, ' '), 8).catch(() => []), 5_000, []));
    }),
    // Words are measured with their real fonts, so those must be here first
    ensureFontFamiliesReady(
      [...new Set([...[...assets.fonts.values()].filter((font): font is string => !!font), ...fontsOn(objects), 'Inter'])],
      { timeoutMs: FONT_TIMEOUT_MS, concurrency: 6 },
    ),
  ]);

  const cuts = new Set(items.filter((item) => item.cutout === true).map((item) => {
    const placed = objects.find((object) => object.id === (item.id ?? item.copyOf));
    return item.src ? assets.pictures.get(item.src)?.src : placed?.type === 'image' ? placed.src : undefined;
  }).filter((src): src is string => !!src && !isSvgSrc(src)));
  await Promise.all([...cuts].map(async (src) => {
    assets.cutouts.set(src, await within(cutOut(src, config).catch(() => null), CUT_TIMEOUT_MS, null));
  }));
  return assets;
}
