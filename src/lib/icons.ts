/** Icons from Iconify, as something the canvas can place. */

const ICONIFY_API_URL = 'https://api.iconify.design';

export type LoadedIcon =
  /** One colour: a shape that takes any colour. */
  | { kind: 'path'; data: string; width: number; height: number }
  /** Several colours, or drawn with lines: a picture. `src(color)` gives it in one colour where it has none of its own. */
  | { kind: 'picture'; src: (color?: string) => string; ownColors: boolean; width: number; height: number };

const COMPLEX_ELEMENTS = ['<rect', '<circle', '<ellipse', '<line', '<polyline', '<polygon', '<image', '<linearGradient', '<radialGradient'];

function ownColorsIn(svgBody: string): number {
  const colors = new Set<string>();
  for (const match of svgBody.matchAll(/(?:fill|stroke)="((?!currentColor|none|inherit)[^"]+)"/g)) colors.add(match[1].toLowerCase());
  return colors.size;
}

const pathDataIn = (svgBody: string) => [...svgBody.matchAll(/\sd="([^"]+)"/g)].map((match) => match[1]).join(' ').trim();

/** Loads an icon by its Iconify name (`mdi:phone`). Null when there's no such icon. */
export async function loadIcon(name: string): Promise<LoadedIcon | null> {
  const [prefix, icon] = name.trim().toLowerCase().split(':');
  if (!prefix || !icon) return null;
  const response = await fetch(`${ICONIFY_API_URL}/${encodeURIComponent(prefix)}.json?icons=${encodeURIComponent(icon)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Icons couldn’t be loaded.');
  const collection = await response.json();
  const alias = collection?.aliases?.[icon]?.parent as string | undefined;
  const found = collection?.icons?.[icon] ?? (alias ? collection?.icons?.[alias] : undefined);
  if (!found?.body) return null;

  const width = found.width || collection.width || 24;
  const height = found.height || collection.height || 24;
  const body = found.body as string;
  const data = pathDataIn(body);
  // Only plain filled outlines can become a shape; anything drawn with strokes
  // or other elements would come out as a blob
  const isPlain = data && ownColorsIn(body) === 0 && !body.includes('stroke="currentColor"') && !COMPLEX_ELEMENTS.some((element) => body.includes(element));
  if (isPlain) return { kind: 'path', data, width, height };

  const url = `${ICONIFY_API_URL}/${prefix}/${icon}.svg`;
  return {
    kind: 'picture',
    ownColors: ownColorsIn(body) > 0,
    src: (color) => (color ? `${url}?color=${encodeURIComponent(color)}` : url),
    width,
    height,
  };
}

/** Icon names for some words, best matches first. */
export async function searchIcons(query: string, limit = 24): Promise<string[]> {
  const response = await fetch(`${ICONIFY_API_URL}/search?query=${encodeURIComponent(query.trim())}&limit=${Math.max(32, limit)}`);
  if (!response.ok) throw new Error('Icons couldn’t be loaded.');
  const result = await response.json();
  return Array.isArray(result?.icons) ? result.icons.slice(0, limit) : [];
}
