import { formatColor, isSameColor, parseCssColor } from '@sabi-canvas/lib/color';
import { DEFAULT_FONT_FAMILY } from '@sabi-canvas/lib/fontCatalog';
import { coverCrop } from '@sabi-canvas/lib/printOnDemand';
import type { CutOut } from '@sabi-canvas/lib/removeBackground';
import { isSvgSrc } from '@sabi-canvas/lib/svgColorUtils';
import { withFreshIds } from '@sabi-canvas/lib/templates/placeTemplate';
import {
  createDefaultObject,
  createDefaultTableObject,
  createImageObject,
  createPathObject,
  type CanvasObject,
  type CanvasObjectType,
  type ImageObject,
  type LineObject,
  type RectangleObject,
  type TableObject,
  type TextObject,
  type TextSpan,
} from '@sabi-canvas/types/canvas-objects';
import type { CanvasBackground, CanvasPage } from '@sabi-canvas/types/pages';
import type { DesignAssets } from './assets';
import { contrastOf } from './check';
import { fontsOn } from './describe';
import { boundsOf, covers, objectMapOf, pageBoxOf, pageScaleOf, placedAt, round, sizeScaleOf, withSize, type Box } from './geometry';
import { measureInnerText, measureText, shrinkToFit } from './measure';
import type { ChangeDesignInput, DesignGradient, DesignItemChange, DesignItemInput } from './types';

/** Why one part of a change can't be done. The rest still is. */
class Refusal extends Error {}

export interface ApplyContext {
  size: { width: number; height: number };
  assets: DesignAssets;
  /** False for items the assistant must leave alone, e.g. the product a customer designs on. */
  canEdit: (object: CanvasObject) => boolean;
  /** Where new items go, and what they're marked as, while a customer designs on a product. */
  customerArea?: Box;
}

export interface ApplyResult {
  page: Pick<CanvasPage, 'objects' | 'background'> & { size: { width: number; height: number } };
  added: string[];
  changed: string[];
  removed: number;
  /** What was adjusted along the way, e.g. a font made smaller so the words fit. */
  notes: string[];
  /** What couldn't be done, and why. */
  refused: string[];
}

const SHAPES = new Set(['rectangle', 'circle', 'ellipse', 'triangle', 'polygon', 'star', 'path']);
const MASKS = new Set(['none', 'circle', 'ellipse', 'triangle', 'star', 'hexagon', 'rounded-rect']);

const given = <T>(value: T | null | undefined): value is T => value !== null && value !== undefined;
const finite = (value: number | null | undefined, name: string): number | undefined => {
  if (!given(value)) return undefined;
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Refusal(`${name} must be a number.`);
  return number;
};
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function color(value: string): string {
  if (/^(transparent|none)$/i.test(value.trim())) return 'transparent';
  const parsed = parseCssColor(value);
  if (!parsed) throw new Refusal(`"${value}" isn't a colour. Use a hex code such as #1D4ED8.`);
  return formatColor(parsed);
}

function gradientFields(gradient: DesignGradient): Partial<RectangleObject> {
  const colors = (gradient.colors ?? []).map(color);
  if (colors.length < 2) throw new Refusal('A gradient needs two or more colours.');
  return { fill: colors[0], fillType: gradient.type === 'radial' ? 'radial-gradient' : 'linear-gradient', gradientColors: colors, gradientAngle: gradient.angle ?? 180 };
}

const fontStyleOf = (current: string, bold: boolean | null | undefined, italic: boolean | null | undefined) => {
  const isBold = bold ?? current.includes('bold');
  const isItalic = italic ?? current.includes('italic');
  return (isBold && isItalic ? 'bold italic' : isBold ? 'bold' : isItalic ? 'italic' : 'normal') as TextObject['fontStyle'];
};

/** The style most of the words have, for when styled words are replaced by plain ones. */
function mainStyle(text: TextObject): Partial<TextObject> {
  const main = text.richText?.filter((span) => span.text.trim()).sort((a, b) => b.text.length - a.text.length)[0];
  if (!main) return {};
  return {
    richText: undefined,
    fill: main.color ?? text.fill,
    fontFamily: main.fontFamily ?? text.fontFamily,
    fontStyle: fontStyleOf(text.fontStyle, main.bold ?? null, main.italic ?? null),
  };
}

/** A tall photo is usually of a person: near its top is where the head is, so a wide box keeps that. */
const TALL_PHOTO_FOCUS = 0.12;

/**
 * The visible part of the picture narrowed to a box's shape, so a picture is
 * never stretched. `focus` (0 to 100) starts again from the whole picture and
 * keeps that part of it.
 */
function cropFor(image: ImageObject, box: { width: number; height: number }, focus?: number | null): Partial<ImageObject> {
  if (!image.naturalWidth || !image.naturalHeight || isSvgSrc(image.src)) return {};
  if (given(focus) || !image.cropWidth || !image.cropHeight) {
    const natural = { width: image.naturalWidth, height: image.naturalHeight };
    const losesHeight = natural.width / natural.height < box.width / box.height;
    const usual = losesHeight && natural.height > natural.width ? TALL_PHOTO_FOCUS : 0.5;
    return coverCrop(natural, box, given(focus) ? clamp(focus / 100, 0, 1) : usual);
  }
  const region = {
    x: image.cropX ?? 0,
    y: image.cropY ?? 0,
    width: image.cropWidth || image.naturalWidth,
    height: image.cropHeight || image.naturalHeight,
  };
  const crop = coverCrop({ width: region.width, height: region.height }, box);
  return {
    cropX: region.x + crop.cropX,
    cropY: region.y + crop.cropY,
    cropWidth: crop.cropWidth,
    cropHeight: crop.cropHeight,
  };
}

/**
 * The largest box of the picture's own shape inside the asked-for one: in its
 * middle, or against the side where the subject is cut off (`cutAt`), so a
 * person cut at the waist still stands on the bottom of the box.
 */
function containedIn(box: Box, natural: { width: number; height: number }, cutAt: CutOut['cutAt'] = []): Box {
  const scale = Math.min(box.width / natural.width, box.height / natural.height);
  const width = natural.width * scale;
  const height = natural.height * scale;
  const along = (start: 'left' | 'top', end: 'right' | 'bottom') => (cutAt.includes(end) ? 1 : cutAt.includes(start) ? 0 : 0.5);
  return { x: box.x + (box.width - width) * along('left', 'right'), y: box.y + (box.height - height) * along('top', 'bottom'), width, height };
}

/** How far down a text item can grow before it meets something, on the page. */
function roomBelow(text: CanvasObject, objects: CanvasObject[], size: { width: number; height: number }): number {
  const map = objectMapOf(objects);
  const box = boundsOf(pageBoxOf(text, map));
  const bottom = box.y + box.height;
  const index = objects.indexOf(text);
  let limit = size.height * 0.96;
  objects.forEach((other, otherIndex) => {
    if (other === text || other.type === 'group' || other.type === 'print-area' || other.visible === false || other.opacity < 0.2) return;
    const area = boundsOf(pageBoxOf(other, map));
    if (otherIndex < index && covers(area, box, 4)) {
      // The box or picture the words sit on: stay inside it
      if (area.height < size.height * 0.98) limit = Math.min(limit, area.y + area.height - Math.min(16, box.height * 0.2));
      return;
    }
    const sideBySide = area.x + area.width <= box.x + 2 || area.x >= box.x + box.width - 2;
    if (!sideBySide && area.y >= bottom - 4) limit = Math.min(limit, area.y - size.height * 0.008);
  });
  return Math.max(0, limit - bottom);
}

export function applyChange(page: CanvasPage, input: ChangeDesignInput, context: ApplyContext): ApplyResult {
  const { assets, canEdit, customerArea } = context;
  let size = context.size;
  let objects = page.objects;
  let background = page.background;
  const added: string[] = [];
  const changed = new Set<string>();
  const notes: string[] = [];
  const refused: string[] = [];
  let removed = 0;

  /** Does one part of the change; a refusal is noted and the rest carries on. */
  const attempt = (what: string, work: () => void) => {
    try {
      work();
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      refused.push(`${what}: ${error.message}`);
    }
  };

  const find = (id: string) => {
    const object = objects.find((item) => item.id === id);
    if (!object) throw new Refusal(`there's no item ${id} on this page.`);
    if (!canEdit(object)) throw new Refusal('this item can’t be changed.');
    return object;
  };

  const put = (object: CanvasObject) => {
    objects = objects.map((item) => (item.id === object.id ? object : item));
  };

  const font = (name: string): string => {
    const found = assets.fonts.get(name);
    if (!found) {
      notes.push(`There's no font called "${name}", so it wasn't used.`);
      return '';
    }
    return found;
  };

  const spansOf = (spans: (TextSpan & { font?: string })[]): TextSpan[] =>
    spans.filter((span) => span?.text).map((span) => {
      const family = span.fontFamily ?? span.font;
      const name = family ? font(family) : '';
      return {
        text: String(span.text),
        ...(given(span.bold) ? { bold: span.bold } : {}),
        ...(given(span.italic) ? { italic: span.italic } : {}),
        ...(given(span.underline) ? { underline: span.underline } : {}),
        ...(given(span.strikethrough) ? { strikethrough: span.strikethrough } : {}),
        ...(span.color ? { color: color(span.color) } : {}),
        ...(name ? { fontFamily: name } : {}),
      };
    });

  const picture = (src: string) => {
    const natural = assets.pictures.get(src);
    if (!natural) throw new Refusal('that picture can’t be opened. Use an address from find_pictures, from the design, or one the person gave.');
    return natural;
  };

  /** Everything about an item but where it sits. */
  /**
   * A picture with its background taken out or put back, as asked. What's left keeps its shape, so the box it needs
   * is `shape` inside the one that was asked for.
   */
  const cutAway = (image: ImageObject, props: DesignItemInput): { image: ImageObject; cut?: CutOut } => {
    if (props.cutout === false && image.removedBgSrc) {
      const whole = { ...image, removedBgSrc: undefined, cropX: undefined, cropY: undefined, cropWidth: undefined, cropHeight: undefined };
      return { image: { ...whole, ...cropFor(whole, { width: image.width, height: image.height }, props.focus) } };
    }
    if (props.cutout !== true) return { image };
    const called = image.name || props.name ? `"${image.name || props.name}"` : 'the picture';
    const cut = assets.cutouts.get(image.src);
    if (!cut) {
      if (!isSvgSrc(image.src)) notes.push(`The background of ${called} couldn't be taken out, so the whole picture shows. Let it fill an area, give it a mask, or use another picture.`);
      return { image };
    }
    if (cut.cutAt.length) notes.push(`${called[0].toUpperCase()}${called.slice(1)} is cut off by its photo at the ${cut.cutAt.join(' and ')}: keep that side on the page's edge or tucked behind a panel, or it looks like it floats.`);
    const { x, y, width, height } = cut.subject;
    return { cut, image: { ...image, removedBgSrc: cut.src === image.src ? undefined : cut.src, cropX: x, cropY: y, cropWidth: width, cropHeight: height } };
  };

  const styled = (object: CanvasObject, props: DesignItemInput): CanvasObject => {
    const map = objectMapOf(objects);
    const scale = pageScaleOf(object, map);
    let next = { ...object } as CanvasObject;
    if (given(props.name)) next.name = props.name.slice(0, 80);
    if (given(props.opacity)) next.opacity = clamp(props.opacity > 1 ? props.opacity / 100 : props.opacity, 0, 1);
    if (given(props.locked)) next.locked = props.locked;
    if (given(props.hidden)) next.visible = !props.hidden;
    if (given(props.shadow)) {
      const blur = props.shadow.blur ?? next.shadowBlur ?? 12;
      Object.assign(next, {
        shadowBlur: Math.max(0, blur),
        shadowColor: props.shadow.color ? color(props.shadow.color) : next.shadowColor ?? '#000000',
        shadowOffsetX: props.shadow.x ?? next.shadowOffsetX ?? 0,
        shadowOffsetY: props.shadow.y ?? next.shadowOffsetY ?? 0,
        shadowOpacity: clamp(props.shadow.opacity ?? next.shadowOpacity ?? 0.3, 0, 1),
      });
    }

    if (next.type === 'text') {
      let text = next as TextObject;
      if (given(props.spans) && props.spans.length) {
        const spans = spansOf(props.spans);
        text = { ...text, richText: spans, text: spans.map((span) => span.text).join('') };
      } else if (given(props.text) && props.text !== text.text) {
        text = { ...text, ...mainStyle(text), text: String(props.text) };
      }
      const family = props.font ? font(props.font) : '';
      if (family) text = { ...text, fontFamily: family, richText: text.richText?.map(({ fontFamily: _family, ...span }) => span) };
      if (given(props.fontSize)) text.fontSize = Math.max(1, finite(props.fontSize, 'fontSize')! / scale);
      text.fontStyle = fontStyleOf(text.fontStyle, props.bold, props.italic);
      if (given(props.bold) || given(props.italic)) {
        text.richText = text.richText?.map((span) => ({ ...span, ...(given(props.bold) ? { bold: props.bold } : {}), ...(given(props.italic) ? { italic: props.italic } : {}) }));
      }
      if (given(props.underline)) text.textDecoration = props.underline ? 'underline' : 'none';
      if (given(props.align)) text.align = props.align;
      if (given(props.lineHeight)) text.lineHeight = clamp(props.lineHeight, 0.6, 4);
      if (given(props.letterSpacing)) text.letterSpacing = props.letterSpacing / scale;
      if (given(props.curve)) text.textCurve = clamp(props.curve, -100, 100);
      if (given(props.color)) {
        text.fill = color(props.color);
        if (!given(props.spans)) text.richText = text.richText?.map(({ color: _color, ...span }) => span);
      }
      if (given(props.borderColor)) text.textStrokeColor = color(props.borderColor);
      if (given(props.borderWidth)) text.textStrokeWidth = Math.max(0, props.borderWidth / scale);
      if (given(props.highlight)) text.textBgColor = color(props.highlight) === 'transparent' ? undefined : color(props.highlight);
      if (given(props.highlightPadding)) text.textBgPadding = Math.max(0, props.highlightPadding / scale);
      if (given(props.cornerRadius)) text.textBgCornerRadius = Math.max(0, props.cornerRadius / scale);
      if (!text.text.trim()) throw new Refusal('a text item needs words. Remove the item instead.');
      return text;
    }

    if (next.type === 'image') {
      const image = next as ImageObject;
      if (props.src && props.src !== image.src) {
        const natural = picture(props.src);
        Object.assign(image, {
          src: natural.src, removedBgSrc: undefined, svgPalette: undefined, svgColors: undefined,
          naturalWidth: natural.width, naturalHeight: natural.height,
          cropX: undefined, cropY: undefined, cropWidth: undefined, cropHeight: undefined,
        });
        Object.assign(image, cropFor(image, { width: image.width, height: image.height }, props.focus));
      } else if (given(props.focus) && props.fit !== 'contain' && !given(props.cutout) && !image.removedBgSrc) {
        Object.assign(image, cropFor(image, { width: image.width, height: image.height }, props.focus));
      }
      if (props.fit === 'contain' && !props.cutout && !image.removedBgSrc) Object.assign(image, { cropX: undefined, cropY: undefined, cropWidth: undefined, cropHeight: undefined });
      if (given(props.mask) && MASKS.has(props.mask)) image.maskShape = props.mask;
      if (given(props.cornerRadius)) image.cornerRadius = Math.max(0, props.cornerRadius / scale);
      if (given(props.flip)) image.flipX = props.flip;
      if (given(props.borderColor)) image.stroke = color(props.borderColor);
      if (given(props.borderWidth)) image.strokeWidth = Math.max(0, props.borderWidth / scale);
      return image;
    }

    if (next.type === 'table') {
      const table = next as TableObject;
      const family = props.font ? font(props.font) : '';
      if (family) table.defaultFontFamily = family;
      if (given(props.fontSize)) table.defaultFontSize = Math.max(1, props.fontSize / scale);
      if (given(props.color)) table.defaultCellFill = color(props.color);
      if (given(props.textColor)) table.defaultTextColor = color(props.textColor);
      if (given(props.align)) table.defaultTextAlign = props.align;
      if (given(props.headerColor)) {
        const fill = color(props.headerColor);
        Object.assign(table, { headerRow: fill !== 'transparent', headerFill: fill, headerTextColor: readableOn(fill) });
      }
      if (given(props.borderColor)) table.border = { ...table.border, color: color(props.borderColor), style: 'solid' };
      if (given(props.borderWidth)) table.border = { ...table.border, width: Math.max(0, props.borderWidth), style: props.borderWidth > 0 ? 'solid' : 'none' };
      if (props.rows?.length) {
        const cols = Math.max(...props.rows.map((row) => row.length), 1);
        const cells = props.rows.map((row, rowIndex) => Array.from({ length: cols }, (_, colIndex) => ({ ...table.cells[rowIndex]?.[colIndex], text: String(row[colIndex] ?? '') })));
        next = {
          ...table,
          cells,
          rows: cells.length,
          cols,
          colWidths: cols === table.cols ? table.colWidths : Array.from({ length: cols }, () => table.width / cols),
          rowHeights: cells.length === table.rows ? table.rowHeights : Array.from({ length: cells.length }, () => table.height / cells.length),
        };
      }
      return next;
    }

    if (next.type === 'line' || next.type === 'arrow' || next.type === 'draw') {
      const line = next as LineObject;
      if (given(props.color)) line.stroke = color(props.color);
      if (next.type === 'arrow' && given(props.color)) next.fill = color(props.color);
      if (given(props.borderWidth)) line.strokeWidth = Math.max(0.5, props.borderWidth / scale);
      return line as CanvasObject;
    }

    if (SHAPES.has(next.type)) {
      const shape = next as RectangleObject;
      if (props.gradient?.colors?.length) Object.assign(shape, gradientFields(props.gradient));
      else if (given(props.color)) Object.assign(shape, { fill: color(props.color), fillType: 'solid', gradientColors: undefined });
      if (given(props.borderColor)) shape.stroke = color(props.borderColor);
      if (given(props.borderWidth)) shape.strokeWidth = Math.max(0, props.borderWidth / scale);
      if (given(props.cornerRadius) && next.type === 'rectangle') shape.cornerRadius = Math.max(0, props.cornerRadius / scale);
      if (given(props.sides)) {
        const sides = Math.round(clamp(props.sides, 3, 60));
        if (next.type === 'polygon') next.sides = sides;
        if (next.type === 'star') next.numPoints = sides;
      }
      if (given(props.text)) Object.assign(next, { innerText: props.text, innerRichText: undefined });
      if (next.innerText) {
        const family = props.font ? font(props.font) : '';
        if (family) next.innerTextFontFamily = family;
        if (given(props.fontSize)) next.innerTextFontSize = Math.max(1, props.fontSize);
        if (given(props.bold) || given(props.italic)) next.innerTextFontStyle = fontStyleOf(next.innerTextFontStyle ?? 'normal', props.bold, props.italic);
        if (given(props.align)) next.innerTextAlign = props.align;
        if (given(props.lineHeight)) next.innerTextLineHeight = clamp(props.lineHeight, 0.6, 4);
        if (given(props.letterSpacing)) next.innerTextLetterSpacing = props.letterSpacing;
        if (given(props.textColor)) next.innerTextFill = color(props.textColor);
        else if (!next.innerTextFill) next.innerTextFill = readableOn(shape.fill);
      }
      return next;
    }
    return next;
  };

  /** The item at the asked-for size (its own shape kept when only one side is given), its words fitted. */
  const sized = (object: CanvasObject, props: DesignItemInput, before?: CanvasObject): CanvasObject => {
    const map = objectMapOf(objects);
    const scale = sizeScaleOf(object, map);
    const width = finite(props.width, 'width');
    const height = finite(props.height, 'height');
    if ((given(width) && width <= 0) || (given(height) && height < 0)) throw new Refusal('width and height must be more than 0.');

    if (object.type === 'text') {
      let text = { ...object, ...(given(width) ? { width: width / scale.x } : {}) } as TextObject;
      const wordsChanged = !before || before.type !== 'text' || before.text !== text.text || before.fontFamily !== text.fontFamily || before.fontStyle !== text.fontStyle;
      // The height it may take: what was asked for, or what it had plus the room under it
      let allowed: number | undefined;
      if (given(height)) allowed = (height * 1.08) / scale.y;
      else if (before && wordsChanged && !given(props.fontSize)) allowed = before.height * 1.02 + 1 + roomBelow(before, objects, size) / scale.y;
      if (props.fillBox && Math.abs(text.textCurve ?? 0) < 1) {
        // The most the words can take: the box, or the page when only a width was given
        const most = allowed ?? (size.height * 0.96) / scale.y;
        const written = text.text.split('\n').length;
        // Lines are kept as written. One line may wrap, but only into a height that was asked for
        const mayWrap = written === 1 && given(height);
        const fontSize = shrinkToFit(most / (text.lineHeight ?? 1.2), 8, (candidate) => {
          const layout = measureText({ ...text, fontSize: candidate });
          return layout.widestWord <= text.width + 0.5 && layout.height <= most && (mayWrap || layout.lines <= written);
        });
        text = { ...text, fontSize };
        notes.push(`Font size of "${text.text.replace(/\s+/g, ' ').slice(0, 30)}" is ${round(fontSize * scale.y, 1)}, filling its box.`);
        text.height = measureText(text).height;
      } else if (Math.abs(text.textCurve ?? 0) < 1) {
        const asked = text.fontSize;
        const smallest = Math.max(asked * 0.5, (Math.min(size.width, size.height) * 0.02) / scale.y);
        let fontSize = shrinkToFit(asked, smallest, (candidate) => {
          const layout = measureText({ ...text, fontSize: candidate });
          return layout.widestWord <= text.width + 0.5 && (allowed === undefined || layout.height <= Math.max(allowed, candidate * (text.lineHeight ?? 1.2) + 1));
        });
        // Lines broken on purpose stay whole when a slightly smaller size is all it takes
        const written = text.text.split('\n').length;
        const keepsLines = (candidate: number) => measureText({ ...text, fontSize: candidate }).lines <= written;
        if (written > 1) {
          const kept = shrinkToFit(fontSize, fontSize * 0.75, keepsLines);
          if (keepsLines(kept)) fontSize = kept;
        }
        if (fontSize < asked && (wordsChanged || given(width) || given(height) || given(props.fontSize))) {
          text = { ...text, fontSize };
          notes.push(`Font size of "${text.text.replace(/\s+/g, ' ').slice(0, 30)}" is ${round(fontSize * scale.y, 1)}, so it fits.`);
        }
        text.height = measureText(text).height;
      }
      return text;
    }

    let next = object;
    if (given(width) || given(height)) {
      const isFlat = (object.type === 'line' || object.type === 'arrow') && object.points.every((value, index) => index % 2 === 0 || value === 0);
      if (isFlat && given(height) && !given(props.borderWidth) && !(given(width) && height > width)) {
        // A line's height is its thickness
        next = withSize({ ...object, strokeWidth: Math.max(0.5, height / scale.y) } as CanvasObject, (width ?? object.width * scale.x) / scale.x, object.height) as typeof next;
      } else {
        const ratio = object.width && object.height ? object.width / object.height : 1;
        const keepsShape = !given(width) || !given(height);
        const nextWidth = given(width) ? width / scale.x : keepsShape ? (height! / scale.y) * ratio : object.width;
        const nextHeight = given(height) ? height / scale.y : nextWidth / ratio;
        next = withSize(object, nextWidth, nextHeight) as typeof next;
        if (next.type === 'image') next = { ...next, ...cropFor(next, { width: nextWidth, height: nextHeight }, props.focus) };
      }
    }
    if (next.innerText && (given(props.text) || given(props.fontSize) || given(props.font) || given(width) || given(height))) {
      const asked = next.innerTextFontSize ?? 24;
      const fontSize = shrinkToFit(asked, asked * 0.4, (candidate) => measureInnerText({ ...next, innerTextFontSize: candidate } as CanvasObject)?.fits ?? true);
      if (fontSize < asked) {
        next = { ...next, innerTextFontSize: fontSize };
        notes.push(`Font size inside "${next.innerText!.slice(0, 30)}" is ${round(fontSize, 1)}, so it fits.`);
      }
    }
    return next;
  };

  const placed = (object: CanvasObject, props: DesignItemInput, from: { x: number; y: number; rotation: number }) =>
    placedAt(object, {
      x: finite(props.x, 'x') ?? from.x,
      y: finite(props.y, 'y') ?? from.y,
      rotation: finite(props.rotation, 'rotation') ?? from.rotation,
    }, objectMapOf(objects));

  const layered = (id: string, props: DesignItemInput) => {
    const target = props.behind ?? props.inFrontOf;
    if (!target || target === id) return;
    const object = objects.find((item) => item.id === id)!;
    const rest = objects.filter((item) => item.id !== id);
    if (/^all$/i.test(target)) {
      objects = props.behind ? [object, ...rest] : [...rest, object];
      return;
    }
    let anchor = rest.find((item) => item.id === target);
    if (!anchor) throw new Refusal(`there's no item ${target} to put it ${props.behind ? 'behind' : 'in front of'}.`);
    // Layers count among items of the same group: go by the group the anchor is in
    while (anchor.parentId && anchor.parentId !== object.parentId) {
      const parent = rest.find((item) => item.id === anchor!.parentId);
      if (!parent) break;
      anchor = parent;
    }
    const index = rest.indexOf(anchor) + (props.behind ? 0 : 1);
    objects = [...rest.slice(0, index), object, ...rest.slice(index)];
  };

  /** Says so when a picture's box hides much of it (right for a photo, wrong for a logo), or stretches it until it blurs. */
  function notePicture(id: string, props: DesignItemInput) {
    if (props.cutout || !(props.src || props.fit || given(props.width) || given(props.height))) return;
    const image = objects.find((item) => item.id === id);
    if (image?.type !== 'image' || !image.naturalWidth || !image.naturalHeight || isSvgSrc(image.src)) return;
    const called = image.name ? `"${image.name}"` : id;
    const enlarged = pageBoxOf(image, objectMapOf(objects)).width / (image.cropWidth || image.naturalWidth);
    if (enlarged > 2) notes.push(`The picture ${called} is only ${image.naturalWidth}x${image.naturalHeight}, shown ${round(enlarged, 1)} times larger, so it looks blurry. Use a larger picture, or show it smaller. If it's a logo, it belongs small in a corner, never as a photo.`);
    if (props.fit || image.removedBgSrc || !image.cropWidth || !image.cropHeight) return;
    const shown = (image.cropWidth * image.cropHeight) / (image.naturalWidth * image.naturalHeight);
    if (shown < 0.75) notes.push(`Only ${Math.round(shown * 100)}% of the picture ${called} shows in its box (its own size is ${image.naturalWidth}x${image.naturalHeight}). If it's a logo or a cut-out, use fit: "contain".`);
  }

  // ── Remove ────────────────────────────────────────────────────────────────
  for (const id of input.remove ?? []) {
    attempt(`Removing ${id}`, () => {
      find(id);
      const gone = new Set([id]);
      let grew = true;
      while (grew) {
        grew = false;
        objects.forEach((item) => {
          if (item.parentId && gone.has(item.parentId) && !gone.has(item.id)) {
            gone.add(item.id);
            grew = true;
          }
        });
      }
      objects = objects.filter((item) => !gone.has(item.id));
      // A group with nothing left in it goes too
      objects = objects.filter((item) => item.type !== 'group' || objects.some((child) => child.parentId === item.id));
      removed += 1;
    });
  }

  // ── Page size ─────────────────────────────────────────────────────────────
  if (input.size) {
    attempt('Changing the size', () => {
      if (customerArea) throw new Refusal('the size can’t change while designing on a product.');
      const width = Math.round(finite(input.size!.width, 'width') ?? 0);
      const height = Math.round(finite(input.size!.height, 'height') ?? 0);
      if (width < 50 || height < 50 || width > 8000 || height > 8000) throw new Refusal('a page is between 50 and 8000 px on each side.');
      const from = size;
      size = { width, height };
      if (input.size!.scaleItems === false || !objects.length || (from.width === width && from.height === height)) return;

      const factor = Math.min(width / from.width, height / from.height);
      const offset = { x: (width - from.width * factor) / 2, y: (height - from.height * factor) / 2 };
      const map = objectMapOf(objects);
      objects = objects.map((object) => {
        if (object.parentId && map.has(object.parentId)) return object;
        changed.add(object.id);
        const box = pageBoxOf(object, map);
        // Whatever filled the old page fills the new one
        if (!box.rotation && covers(box, { x: 0, y: 0, ...from }, 4) && (object.type === 'image' || object.type === 'rectangle')) {
          const scale = sizeScaleOf(object, map);
          const filled = withSize(object, width / scale.x, height / scale.y);
          const cropped = filled.type === 'image' ? { ...filled, ...cropFor(filled, { width, height }) } : filled;
          return placedAt(cropped, { x: 0, y: 0, rotation: 0 }, map);
        }
        const grown = { ...object, scaleX: object.scaleX * factor, scaleY: object.scaleY * factor } as CanvasObject;
        return bakedText(placedAt(grown, { x: offset.x + box.x * factor, y: offset.y + box.y * factor, rotation: box.rotation }, map));
      });
    });
  }

  // ── Background ────────────────────────────────────────────────────────────
  if (input.background && (input.background.color || input.background.gradient?.colors?.length || input.background.image)) {
    attempt('Changing the background', () => {
      if (customerArea) throw new Refusal('a product has no page background. Add a rectangle or picture behind the design instead.');
      background = backgroundFrom(input.background!, picture);
    });
  }

  // ── Colours and fonts across the page ─────────────────────────────────────
  for (const { from, to } of input.recolor ?? []) {
    attempt(`Changing ${from} to ${to}`, () => {
      const swap = colorSwap(color(from), color(to));
      let count = 0;
      objects = objects.map((object) => {
        if (!canEdit(object)) return object;
        const next = recolored(object, swap);
        if (next !== object) {
          count += 1;
          changed.add(object.id);
        }
        return next;
      });
      const nextBackground = customerArea ? background : recoloredBackground(background, swap);
      if (nextBackground !== background) count += 1;
      background = nextBackground;
      if (!count) throw new Refusal('nothing on the page has that colour.');
    });
  }

  for (const { from, to } of input.refont ?? []) {
    attempt(`Changing the font ${from} to ${to}`, () => {
      const family = font(to);
      if (!family) throw new Refusal('that font isn’t available.');
      const same = (name: string | undefined) => name?.toLowerCase() === from.toLowerCase();
      let count = 0;
      for (const object of [...objects]) {
        if (!canEdit(object)) continue;
        let next = object;
        if (object.type === 'text' && (same(object.fontFamily) || object.richText?.some((span) => same(span.fontFamily)))) {
          next = {
            ...object,
            fontFamily: same(object.fontFamily) ? family : object.fontFamily,
            richText: object.richText?.map((span) => (same(span.fontFamily) ? { ...span, fontFamily: family } : span)),
          };
          next = sized(next, {}, object);
        } else if (object.type === 'table' && same(object.defaultFontFamily)) next = { ...object, defaultFontFamily: family };
        else if (object.innerText && same(object.innerTextFontFamily ?? DEFAULT_FONT_FAMILY)) next = sized({ ...object, innerTextFontFamily: family } as CanvasObject, { font: family }, object);
        if (next === object) continue;
        put(next);
        changed.add(object.id);
        count += 1;
      }
      if (!count) throw new Refusal('nothing on the page uses that font.');
    });
  }

  // ── Items ─────────────────────────────────────────────────────────────────
  // Models sometimes name a new item in `id` ("logo"). With no such item, and words or a picture to show, it's a new one
  const isNew = (item: DesignItemChange) =>
    !item.id || (!objects.some((object) => object.id === item.id) && /^[a-z][a-z0-9 _-]{0,30}$/i.test(item.id) && !/\d{5}/.test(item.id) && !!(item.type || item.src || item.text || item.icon));
  const additions = (input.items ?? []).filter(isNew);
  for (const update of (input.items ?? []).filter((item): item is DesignItemChange & { id: string } => !isNew(item))) {
    attempt(`Changing ${update?.id}`, () => {
      const object = find(update.id);
      if (object.locked && update.locked !== false) throw new Refusal('this item is locked. Ask the person before unlocking it with locked: false.');
      const before = pageBoxOf(object, objectMapOf(objects));
      if (update.icon && (object.type === 'path' || object.type === 'image')) {
        const box = { x: update.x ?? before.x, y: update.y ?? before.y, width: update.width ?? before.width, height: update.height ?? before.height };
        const replacement = createItem({ ...update, ...box, type: 'icon', color: update.color ?? (object.type === 'path' ? object.fill : undefined) });
        put(placedAt({ ...replacement, id: object.id, parentId: object.parentId, name: object.name }, { ...box, rotation: before.rotation }, objectMapOf(objects)));
      } else {
        const restyled = styled(object, update);
        const { image, cut } = restyled.type === 'image' ? cutAway(restyled, update) : { image: undefined, cut: undefined };
        const next = image ?? restyled;
        // A cut-out is never cropped to a new box, a logo neither
        const shape = image?.naturalWidth && image.naturalHeight && (cut || update.fit === 'contain' || (image.removedBgSrc && given(update.width) && given(update.height)))
          ? { width: image.cropWidth || image.naturalWidth, height: image.cropHeight || image.naturalHeight }
          : undefined;
        const whole = shape && containedIn(
          { x: update.x ?? before.x, y: update.y ?? before.y, width: update.width ?? before.width, height: update.height ?? before.height },
          shape, cut?.cutAt,
        );
        const asked = whole ? { ...update, ...whole } : update;
        put(placed(sized(next, asked, object), asked, before));
        notePicture(object.id, update);
      }
      changed.add(object.id);
      layered(object.id, update);
    });
  }

  /** A new item, ready to go on the page (page pixels are its own units: it's in no group). */
  function createItem(props: DesignItemInput): CanvasObject {
    const type = props.type ?? (props.icon ? 'icon' : props.src ? 'image' : props.rows ? 'table' : props.text || props.spans ? 'text' : null);
    if (!type) throw new Refusal('say what type of item it is.');
    const area = customerArea ?? { x: 0, y: 0, ...size };
    const at = { x: 0, y: 0 };
    const centred = (object: CanvasObject) => ({ x: area.x + (area.width - object.width) / 2, y: area.y + (area.height - object.height) / 2, rotation: 0 });
    const finish = (object: CanvasObject, rest: DesignItemInput) => {
      const ready = sized(styled(object, rest), rest);
      return placed(ready, rest, centred(ready));
    };

    if (type === 'text') {
      const base = createDefaultObject('text', at) as TextObject;
      return finish({
        ...base,
        text: '',
        width: props.width ?? area.width * 0.84,
        fontSize: Math.round(Math.min(size.width, size.height) * 0.045),
        fontFamily: fontsOn(objects)[0] ?? base.fontFamily,
        align: 'left',
      }, props);
    }

    if (type === 'image') {
      if (!props.src) throw new Refusal('a picture needs its address in src.');
      const natural = picture(props.src);
      const cutting = props.cutout ? cutAway(createImageObject(natural.src, at, natural, natural), props) : undefined;
      const shape = cutting?.cut?.subject ?? natural;
      const ratio = shape.width / shape.height;
      const fit = Math.min((area.width * 0.6) / shape.width, (area.height * 0.6) / shape.height);
      const width = props.width ?? (props.height ? props.height * ratio : shape.width * fit);
      const height = props.height ?? width / ratio;
      const image: ImageObject = { ...(cutting?.image ?? createImageObject(natural.src, at, natural, natural)), width, height };
      const { width: _width, height: _height, src: _src, ...rest } = props;
      if ((props.fit === 'contain' || cutting?.cut) && given(props.width) && given(props.height)) {
        const whole = containedIn({ x: props.x ?? 0, y: props.y ?? 0, width, height }, shape, cutting?.cut?.cutAt);
        return finish({ ...image, width: whole.width, height: whole.height }, { ...rest, ...(given(props.x) ? { x: whole.x } : {}), ...(given(props.y) ? { y: whole.y } : {}) });
      }
      return finish({ ...image, ...cropFor(image, { width, height }, props.focus) }, rest);
    }

    if (type === 'icon') {
      if (!props.icon) throw new Refusal('an icon needs its name, such as mdi:phone.');
      const icon = assets.icons.get(props.icon);
      if (!icon) {
        const similar = assets.similarIcons.get(props.icon) ?? [];
        throw new Refusal(`there's no icon called ${props.icon}.${similar.length ? ` Similar ones: ${similar.join(', ')}.` : ''}`);
      }
      const ratio = icon.width / icon.height;
      const width = props.width ?? (props.height ? props.height * ratio : Math.min(size.width, size.height) * 0.08);
      const { width: _width, height: _height, ...rest } = props;
      const fill = props.color ? color(props.color) : '#111827';
      if (icon.kind === 'path') return finish(createPathObject(icon.data, at, { width, height: width / ratio }, fill, { width: icon.width, height: icon.height }), { ...rest, color: fill, gradient: props.gradient });
      return finish(createImageObject(icon.src(icon.ownColors ? undefined : fill), at, { width, height: width / ratio }), { ...rest, src: undefined });
    }

    if (type === 'table') {
      if (!props.rows?.length) throw new Refusal('a table needs its rows.');
      const width = props.width ?? area.width * 0.84;
      const height = props.height ?? props.rows.length * Math.min(size.width, size.height) * 0.07;
      const table = createDefaultTableObject(props.rows.length, Math.max(1, ...props.rows.map((row) => row.length)), at, width, height);
      return finish({ ...table, cellPadding: Math.round(height / props.rows.length * 0.2), defaultVerticalAlign: 'middle', defaultFontSize: Math.round((height / props.rows.length) * 0.38), defaultFontFamily: fontsOn(objects)[0] ?? table.defaultFontFamily } as TableObject, props);
    }

    if (type === 'line' || type === 'arrow') {
      const width = props.width ?? 200;
      const height = props.height ?? 0;
      const line = createDefaultObject(type, at) as LineObject;
      if (height > width) {
        // Upright: its width is its thickness
        const strokeWidth = props.borderWidth ?? Math.max(1, width);
        const { width: _width, height: _height, ...rest } = props;
        return finish({ ...line, points: [0, 0, 0, height], width: strokeWidth, height, strokeWidth } as CanvasObject, rest);
      }
      return finish({ ...line, points: [0, 0, width, 0], width } as CanvasObject, props);
    }

    if (!SHAPES.has(type)) throw new Refusal(`"${type}" isn't a type of item.`);
    const shape = createDefaultObject(type as CanvasObjectType, at);
    return finish({ ...shape, fill: '#E5E7EB', stroke: 'transparent', innerTextFontSize: props.text ? Math.round((props.height ?? 100) * 0.36) : undefined, innerTextFontFamily: props.text ? fontsOn(objects)[0] : undefined } as CanvasObject, props);
  }

  for (const addition of additions) {
    attempt(`Adding ${addition?.name ?? addition?.text?.slice(0, 30) ?? addition?.type ?? 'an item'}`, () => {
      let fresh: CanvasObject[];
      if (addition.copyOf) {
        const source = find(addition.copyOf);
        const family = [source];
        for (let i = 0; i < family.length; i += 1) family.push(...objects.filter((item) => item.parentId === family[i].id));
        const copies = withFreshIds(family);
        const map = objectMapOf(objects);
        const box = pageBoxOf(source, map);
        const root = sized(styled({ ...copies[0], parentId: source.parentId }, addition), addition, source);
        fresh = [placed(root, addition, { x: box.x + size.width * 0.02, y: box.y + size.height * 0.02, rotation: box.rotation }), ...copies.slice(1)];
      } else {
        fresh = [createItem(addition)];
      }
      if (customerArea) fresh = fresh.map((item) => ({ ...item, objectRole: 'customer' as const }));
      objects = [...objects, ...fresh];
      added.push(fresh[0].id);
      notePicture(fresh[0].id, addition);
      layered(fresh[0].id, addition);
    });
  }

  return { page: { objects, background, size }, added, changed: [...changed].filter((id) => objects.some((object) => object.id === id)), removed, notes: [...new Set(notes)], refused };
}

/** Black or white, whichever reads better on a colour. */
export function readableOn(background: string): string {
  const parsed = parseCssColor(background);
  if (!parsed || parsed.a < 0.5) return '#111827';
  return contrastOf(parsed, { r: 255, g: 255, b: 255, a: 1 }) >= 3 ? '#FFFFFF' : '#111827';
}

/** Text resized by scale as text with a bigger font, as the editor keeps it. */
function bakedText(object: CanvasObject): CanvasObject {
  if (object.type !== 'text') return object;
  const factor = Math.abs(object.scaleY);
  if (Math.abs(factor - 1) < 0.001 || Math.abs(Math.abs(object.scaleX) - factor) > 0.001) return object;
  const times = (value: number | undefined) => (value === undefined ? undefined : value * factor);
  return {
    ...object,
    width: object.width * factor,
    height: object.height * factor,
    fontSize: object.fontSize * factor,
    letterSpacing: times(object.letterSpacing),
    textStrokeWidth: times(object.textStrokeWidth),
    textBgPadding: times(object.textBgPadding),
    textBgCornerRadius: times(object.textBgCornerRadius),
    scaleX: Math.sign(object.scaleX) || 1,
    scaleY: Math.sign(object.scaleY) || 1,
  };
}

export function backgroundFrom(
  input: NonNullable<ChangeDesignInput['background']>,
  picture: (src: string) => { src: string },
): CanvasBackground {
  if (input.image) return { type: 'image', src: picture(input.image).src };
  if (input.gradient?.colors?.length) {
    const { fillType, gradientColors, gradientAngle } = gradientFields(input.gradient);
    return fillType === 'radial-gradient'
      ? { type: 'radial-gradient', colors: gradientColors! }
      : { type: 'linear-gradient', colors: gradientColors!, angle: gradientAngle! };
  }
  const solid = color(input.color!);
  return solid === 'transparent' ? { type: 'transparent' } : { type: 'solid', color: solid };
}

type Swap = (value: string | undefined) => string | undefined;

/** Swaps one colour for another, keeping how see-through each use of it is. */
function colorSwap(from: string, to: string): Swap {
  const source = parseCssColor(from);
  const target = parseCssColor(to);
  return (value) => {
    if (!value || !source || !target) return value;
    const parsed = parseCssColor(value);
    if (!parsed || !isSameColor({ ...parsed, a: 1 }, { ...source, a: 1 })) return value;
    return formatColor({ ...target, a: parsed.a });
  };
}

const COLOR_KEYS = ['fill', 'stroke', 'textStrokeColor', 'textBgColor', 'innerTextFill', 'shadowColor', 'defaultCellFill', 'defaultTextColor', 'headerFill', 'headerTextColor'];

function recolored(object: CanvasObject, swap: Swap): CanvasObject {
  const source = object as unknown as Record<string, unknown>;
  const changes: Record<string, unknown> = {};
  COLOR_KEYS.forEach((key) => {
    const value = source[key];
    if (typeof value !== 'string') return;
    const next = swap(value);
    if (next !== value) changes[key] = next;
  });
  if (Array.isArray(source.gradientColors)) {
    const next = (source.gradientColors as string[]).map((value) => swap(value)!);
    if (next.some((value, index) => value !== (source.gradientColors as string[])[index])) changes.gradientColors = next;
  }
  for (const key of ['richText', 'innerRichText']) {
    const spans = source[key] as TextSpan[] | undefined;
    if (!spans?.some((span) => span.color && swap(span.color) !== span.color)) continue;
    changes[key] = spans.map((span) => (span.color ? { ...span, color: swap(span.color) } : span));
  }
  if (object.type === 'image' && object.svgPalette?.length) {
    const colors = { ...object.svgColors };
    let hit = false;
    object.svgPalette.forEach((original) => {
      const shown = colors[original] ?? original;
      const next = swap(shown);
      if (next && next !== shown) {
        colors[original] = next;
        hit = true;
      }
    });
    if (hit) changes.svgColors = colors;
  }
  return Object.keys(changes).length ? ({ ...object, ...changes } as CanvasObject) : object;
}

function recoloredBackground(background: CanvasBackground | undefined, swap: Swap): CanvasBackground | undefined {
  if (!background || background.type === 'solid') {
    const current = background && 'color' in background ? background.color : '#ffffff';
    const next = swap(current)!;
    return next === current ? background : { type: 'solid', color: next };
  }
  if (background.type !== 'linear-gradient' && background.type !== 'radial-gradient') return background;
  const colors = background.colors.map((value) => swap(value)!);
  return colors.some((value, index) => value !== background.colors[index]) ? { ...background, colors } : background;
}
