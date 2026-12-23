import { collectDesignColors, formatColor, parseCssColor } from '@sabi-canvas/lib/color';
import type { CanvasObject, ImageObject, PathObject, RectangleObject, TableObject, TextObject } from '@sabi-canvas/types/canvas-objects';
import type { CanvasBackground, CanvasPage } from '@sabi-canvas/types/pages';
import { objectMapOf, pageBoxOf, pageScaleOf, round } from './geometry';
import type { DesignItem, DesignPageSummary } from './types';

const MAX_TEXT = 600;
const MAX_SRC = 260;

const short = (text: string, limit = MAX_TEXT) => (text.length > limit ? `${text.slice(0, limit)}…` : text);

const colorOf = (value: string | undefined) => {
  if (!value) return undefined;
  const parsed = parseCssColor(value);
  if (!parsed) return value;
  return parsed.a === 0 ? undefined : formatColor(parsed);
};

const pictureOf = (src: string) => (src.startsWith('data:') ? 'a picture kept inside the design' : src.length > MAX_SRC ? `${src.slice(0, MAX_SRC)}…` : src);

/** Drops what's unset, so the model reads less. */
const compact = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined && entry !== null && entry !== '')) as T;

const gradientOf = (object: CanvasObject) => {
  const shape = object as RectangleObject;
  if (!shape.fillType || shape.fillType === 'solid' || !shape.gradientColors?.length) return undefined;
  return {
    type: shape.fillType === 'radial-gradient' ? 'radial' : 'linear',
    colors: shape.gradientColors.map((color) => colorOf(color) ?? 'transparent'),
    ...(shape.fillType === 'linear-gradient' ? { angle: shape.gradientAngle ?? 180 } : {}),
  };
};

const shadowOf = (object: CanvasObject) =>
  object.shadowBlur
    ? compact({ color: colorOf(object.shadowColor), blur: round(object.shadowBlur), x: object.shadowOffsetX || undefined, y: object.shadowOffsetY || undefined, opacity: object.shadowOpacity })
    : undefined;

/** One item, in page pixels, with only what's worth knowing about it. */
export function describeItem(object: CanvasObject, map: Map<string, CanvasObject>): DesignItem {
  const box = pageBoxOf(object, map);
  const scale = pageScaleOf(object, map);
  const base = {
    id: object.id,
    type: object.type === 'path' ? 'icon' : object.type,
    name: object.name,
    x: round(box.x),
    y: round(box.y),
    width: round(box.width),
    height: round(box.height),
    rotation: round(box.rotation) || undefined,
    opacity: object.opacity < 1 ? round(object.opacity, 2) : undefined,
    locked: object.locked || undefined,
    hidden: object.visible === false || undefined,
    group: object.parentId && map.has(object.parentId) ? object.parentId : undefined,
    shadow: shadowOf(object),
  };

  if (object.type === 'text') {
    const text = object as TextObject;
    const styled = text.richText && new Set(text.richText.map((span) => JSON.stringify({ ...span, text: '' }))).size > 1;
    return compact({
      ...base,
      text: short(text.text),
      spans: styled ? text.richText!.slice(0, 12).map((span) => compact({ ...span, text: short(span.text, 120), color: colorOf(span.color) })) : undefined,
      font: text.fontFamily,
      fontSize: round(text.fontSize * scale, 1),
      bold: text.fontStyle.includes('bold') || undefined,
      italic: text.fontStyle.includes('italic') || undefined,
      underline: text.textDecoration?.includes('underline') || undefined,
      align: text.align,
      color: colorOf(text.fill),
      lineHeight: text.lineHeight && text.lineHeight !== 1.2 ? round(text.lineHeight, 2) : undefined,
      letterSpacing: text.letterSpacing ? round(text.letterSpacing * scale, 1) : undefined,
      curve: text.textCurve || undefined,
      borderColor: text.textStrokeWidth ? colorOf(text.textStrokeColor) : undefined,
      borderWidth: text.textStrokeColor ? text.textStrokeWidth || undefined : undefined,
      highlight: colorOf(text.textBgColor),
    }) as DesignItem;
  }

  if (object.type === 'image') {
    const image = object as ImageObject;
    return compact({
      ...base,
      src: pictureOf(image.src),
      cutout: image.removedBgSrc ? true : undefined,
      mask: image.maskShape && image.maskShape !== 'none' ? image.maskShape : undefined,
      cornerRadius: image.cornerRadius ? round(image.cornerRadius) : undefined,
      borderColor: image.strokeWidth ? colorOf(image.stroke) : undefined,
      borderWidth: image.strokeWidth || undefined,
      colors: image.svgPalette?.length ? image.svgPalette.map((color) => image.svgColors?.[color] ?? color).slice(0, 8) : undefined,
    }) as DesignItem;
  }

  if (object.type === 'table') {
    const table = object as TableObject;
    return compact({
      ...base,
      rows: table.cells.map((row) => row.map((cell) => short(cell.text, 120))),
      font: table.defaultFontFamily,
      fontSize: round(table.defaultFontSize * scale, 1),
      color: colorOf(table.defaultCellFill),
      textColor: colorOf(table.defaultTextColor),
      headerColor: table.headerRow ? colorOf(table.headerFill) : undefined,
    }) as DesignItem;
  }

  if (object.type === 'group') return compact({ ...base, items: (object.childrenIds ?? []).length }) as DesignItem;

  const shape = object as RectangleObject | PathObject;
  const stroked = object.type === 'line' || object.type === 'arrow' || object.type === 'draw';
  const gradient = gradientOf(object);
  return compact({
    ...base,
    color: gradient ? undefined : colorOf(stroked ? shape.stroke : shape.fill),
    gradient,
    borderColor: !stroked && shape.strokeWidth ? colorOf(shape.stroke) : undefined,
    borderWidth: shape.strokeWidth || undefined,
    cornerRadius: object.type === 'rectangle' && (shape as RectangleObject).cornerRadius ? round((shape as RectangleObject).cornerRadius) : undefined,
    text: object.innerText ? short(object.innerText) : undefined,
    textColor: object.innerText ? colorOf(object.innerTextFill ?? '#000000') : undefined,
    font: object.innerText ? object.innerTextFontFamily : undefined,
    fontSize: object.innerText ? round((object.innerTextFontSize ?? 24), 1) : undefined,
    bold: object.innerText && object.innerTextFontStyle?.includes('bold') ? true : undefined,
  }) as DesignItem;
}

export function describeBackground(background: CanvasBackground | undefined) {
  if (!background) return { color: '#ffffff' };
  if (background.type === 'solid') return { color: colorOf(background.color) ?? 'transparent' };
  if (background.type === 'transparent') return { color: 'transparent' };
  if (background.type === 'image') return { image: pictureOf(background.src) };
  return {
    gradient: {
      type: background.type === 'radial-gradient' ? 'radial' : 'linear',
      colors: background.colors,
      ...(background.type === 'linear-gradient' ? { angle: background.angle } : {}),
    },
  };
}

export const pageSizeOf = (page: CanvasPage, fallback: { width: number; height: number }) => page.size ?? fallback;

export const summarisePage = (page: CanvasPage, index: number, openId: string, fallback: { width: number; height: number }): DesignPageSummary => ({
  id: page.id,
  number: index + 1,
  name: page.name,
  ...pageSizeOf(page, fallback),
  ...(page.id === openId ? { open: true } : {}),
  items: page.objects.length,
});

/** The fonts used on a page, most used first. */
export function fontsOn(objects: CanvasObject[]): string[] {
  const counts = new Map<string, number>();
  const add = (font: string | undefined) => font && counts.set(font, (counts.get(font) ?? 0) + 1);
  objects.forEach((object) => {
    if (object.type === 'text') {
      add(object.fontFamily);
      object.richText?.forEach((span) => add(span.fontFamily));
    } else if (object.type === 'table') add(object.defaultFontFamily);
    else if (object.innerText) add(object.innerTextFontFamily);
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([font]) => font);
}

/** A page for a model to read: its items from the back to the front. */
export function describePage(page: CanvasPage, index: number, openId: string, fallback: { width: number; height: number }, visible: (object: CanvasObject) => boolean) {
  const map = objectMapOf(page.objects);
  const objects = page.objects.filter(visible);
  return compact({
    ...summarisePage(page, index, openId, fallback),
    background: describeBackground(page.background),
    fonts: fontsOn(objects),
    colors: collectDesignColors([{ ...page, objects }], 12),
    selected: page.id === openId && page.selectedIds.length ? page.selectedIds : undefined,
    items: objects.map((object) => describeItem(object, map)),
  });
}
