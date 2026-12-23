import { parseCssColor, type RgbaColor } from '@sabi-canvas/lib/color';
import type { CanvasObject, RectangleObject, TextObject } from '@sabi-canvas/types/canvas-objects';
import type { CanvasBackground } from '@sabi-canvas/types/pages';
import { areaOf, boundsOf, covers, objectMapOf, overlapBox, overlapOf, pageBoxOf, pageScaleOf, round, type Box } from './geometry';
import { measureInnerText, measureText } from './measure';

/*
 * What a designer would notice at a glance and a model can't see in numbers:
 * words that run off the page, sit on each other, hide behind something, or
 * can't be read. Only about the items just changed, so a template's own
 * choices aren't questioned.
 */

const MAX_PROBLEMS = 10;

const labelOf = (object: CanvasObject) => {
  const words = object.type === 'text' ? object.text : object.innerText || object.name || '';
  const text = words.replace(/\s+/g, ' ').trim();
  return text ? `"${text.length > 32 ? `${text.slice(0, 32)}…` : text}" (${object.id})` : `The ${object.type} ${object.id}`;
};

/** The area the words really take, which is often narrower than the item's box. */
function inkOf(text: TextObject, map: Map<string, CanvasObject>): Box {
  const box = pageBoxOf(text, map);
  if (Math.abs(text.textCurve ?? 0) >= 1) return boundsOf(box);
  const { widestLine } = measureText(text);
  const width = Math.min(box.width, widestLine * (text.width ? box.width / text.width : 1));
  const x = text.align === 'left' ? box.x : text.align === 'right' ? box.x + box.width - width : box.x + (box.width - width) / 2;
  if (box.rotation) return boundsOf(box);
  return { x, y: box.y, width, height: box.height };
}

const blend = (over: RgbaColor, alpha: number, under: RgbaColor | null): RgbaColor | null => {
  if (alpha >= 0.98) return { ...over, a: 1 };
  if (!under) return alpha >= 0.8 ? { ...over, a: 1 } : null;
  const mix = (a: number, b: number) => a * alpha + b * (1 - alpha);
  return { r: mix(over.r, under.r), g: mix(over.g, under.g), b: mix(over.b, under.b), a: 1 };
};

const average = (colors: string[]): RgbaColor | null => {
  const parsed = colors.map((color) => parseCssColor(color)).filter((color): color is RgbaColor => !!color);
  if (!parsed.length) return null;
  const sum = parsed.reduce((all, color) => ({ r: all.r + color.r, g: all.g + color.g, b: all.b + color.b, a: all.a + color.a }), { r: 0, g: 0, b: 0, a: 0 });
  return { r: sum.r / parsed.length, g: sum.g / parsed.length, b: sum.b / parsed.length, a: sum.a / parsed.length };
};

const backgroundColor = (background: CanvasBackground | undefined): RgbaColor | null => {
  if (!background || background.type === 'transparent') return { r: 255, g: 255, b: 255, a: 1 };
  if (background.type === 'solid') return parseCssColor(background.color) ?? { r: 255, g: 255, b: 255, a: 1 };
  if (background.type === 'image') return null;
  return average(background.colors);
};

const fillOf = (object: CanvasObject): RgbaColor | null => {
  const shape = object as RectangleObject;
  if (shape.fillType && shape.fillType !== 'solid' && shape.gradientColors?.length) return average(shape.gradientColors);
  return parseCssColor(shape.fill);
};

const luminance = ({ r, g, b }: RgbaColor) => {
  const channel = (value: number) => {
    const part = value / 255;
    return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};

export const contrastOf = (a: RgbaColor, b: RgbaColor) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

const FILLED = new Set(['rectangle', 'circle', 'ellipse', 'polygon', 'triangle', 'star', 'path']);

/**
 * What makes a whole new design look unfinished: a large part of the page with
 * nothing in it, or a headline no bigger than the rest. Said only when most of
 * the page was just made: a small change isn't the time to question the layout.
 */
function unfinishedParts(
  shown: CanvasObject[], texts: TextObject[], inks: Map<string, Box>, map: Map<string, CanvasObject>,
  size: { width: number; height: number }, changed: ReadonlySet<string>,
): string[] {
  const fresh = shown.filter((object) => changed.has(object.id)).length;
  if (texts.length < 3 || fresh < 4 || fresh < shown.length * 0.6) return [];
  const found: string[] = [];
  const pageBox = { x: 0, y: 0, ...size };
  const boxes = shown.map((object) => ({ object, box: overlapBox(inks.get(object.id) ?? boundsOf(pageBoxOf(object, map)), pageBox) }));
  // A picture behind everything fills the page by itself; a colour behind everything doesn't
  const covering = ({ box }: { box: Box }) => areaOf(box) > areaOf(pageBox) * 0.85;
  if (!boxes.some((entry) => entry.object.type === 'image' && covering(entry))) {
    // Thin lines don't fill anything
    const filling = boxes.filter((entry) => !covering(entry) && entry.box.width > 0 && entry.box.height > size.height * 0.008).map(({ box }) => box).sort((a, b) => a.y - b.y);
    const top = filling.length ? Math.max(0, filling[0].y) : 0;
    let reached = top;
    for (const box of filling) {
      if (box.y - reached > size.height * 0.2) found.push(`Nothing is between y ${round(reached)} and y ${round(box.y)}. Make things bigger or bring them together, so the page doesn't look unfinished.`);
      reached = Math.max(reached, box.y + box.height);
    }
    const below = size.height - reached;
    if (below > size.height * 0.16 && below > top * 1.6) found.push(`Nothing is below y ${round(reached)}, ${Math.round((below / size.height) * 100)}% of the page. Make the picture and the words bigger, so the page is used to the bottom.`);
    const right = size.width - Math.max(...filling.map((box) => box.x + box.width));
    if (right > size.width * 0.3) found.push(`Nothing is in the right ${Math.round((right / size.width) * 100)}% of the page. Make the words bigger, or put a picture there.`);
  }
  const shortSide = Math.min(size.width, size.height);
  const largest = Math.max(...texts.map((text) => text.fontSize * pageScaleOf(text, map)));
  if (largest < shortSide * 0.08) found.push(`The biggest words are only ${round(largest)} px. Make the headline at least ${Math.round(shortSide * 0.1)} px: a larger box with fillBox does it.`);
  return found;
}

export function checkPage(
  page: { objects: CanvasObject[]; background?: CanvasBackground },
  size: { width: number; height: number },
  changed: ReadonlySet<string>,
): string[] {
  const map = objectMapOf(page.objects);
  const shown = page.objects.filter((object) => object.visible !== false && object.opacity > 0.05 && object.type !== 'print-area' && object.type !== 'group');
  const texts = shown.filter((object): object is TextObject => object.type === 'text' && !!object.text.trim());
  const inks = new Map(texts.map((text) => [text.id, inkOf(text, map)]));
  const problems: string[] = [];
  const shortSide = Math.min(size.width, size.height);
  const margin = shortSide * 0.025;

  for (const text of texts) {
    const ink = inks.get(text.id)!;
    const isChanged = changed.has(text.id);

    if (isChanged) {
      const past = [
        ink.x < -2 && 'left', ink.y < -2 && 'top',
        ink.x + ink.width > size.width + 2 && 'right', ink.y + ink.height > size.height + 2 && 'bottom',
      ].filter(Boolean);
      const near = [
        ink.x < margin && 'left', ink.y < margin && 'top',
        ink.x + ink.width > size.width - margin && 'right', ink.y + ink.height > size.height - margin && 'bottom',
      ].filter(Boolean);
      if (past.length) problems.push(`${labelOf(text)} runs off the ${past.join(' and ')} of the page.`);
      else if (near.length) problems.push(`${labelOf(text)} almost touches the ${near.join(' and ')} edge. Leave at least ${Math.round(shortSide * 0.05)} px.`);

      const fontSize = text.fontSize * pageScaleOf(text, map);
      if (fontSize < shortSide * 0.018) problems.push(`${labelOf(text)} is only ${round(fontSize)} px, too small to read on a phone. Use at least ${Math.ceil(shortSide * 0.022)} px.`);
      const layout = measureText(text);
      if (layout.widestWord > text.width + 1) problems.push(`${labelOf(text)} has a word wider than its box, so it's broken across lines. Make the box wider or the font smaller.`);
    }

    // What's right behind the words, from the page up
    const index = page.objects.indexOf(text);
    let behind = backgroundColor(page.background);
    for (const under of shown) {
      if (page.objects.indexOf(under) >= index) break;
      if (under.type !== 'image' && !FILLED.has(under.type)) continue;
      const box = boundsOf(pageBoxOf(under, map));
      if (overlapOf(box, ink) < areaOf(ink) * 0.6) continue;
      if (under.type === 'image') behind = null;
      else if (under.type !== 'path') {
        const fill = fillOf(under);
        if (fill) behind = blend(fill, fill.a * under.opacity, behind);
      }
    }
    const color = text.textBgColor ? null : parseCssColor(text.richText?.[0]?.color ?? text.fill);
    if (isChanged && color && behind) {
      const contrast = contrastOf(color, behind);
      if (contrast < 2.6) problems.push(`${labelOf(text)} is hard to read: its colour is too close to what's behind it (contrast ${round(contrast, 1)}, aim for 4.5 or more).`);
    }

    // Anything solid in front of the words
    for (const over of page.objects.slice(index + 1)) {
      if (!(isChanged || changed.has(over.id)) || over.visible === false || over.opacity < 0.6) continue;
      if (over.type !== 'image' && !FILLED.has(over.type)) continue;
      if (over.type === 'path') continue;
      if (over.type !== 'image' && (fillOf(over)?.a ?? 0) < 0.6) continue;
      if (overlapOf(boundsOf(pageBoxOf(over, map)), ink) > areaOf(ink) * 0.15) problems.push(`${labelOf(text)} is covered by ${labelOf(over)}, which is in front of it.`);
    }

    // Words on words
    for (const other of texts) {
      if (page.objects.indexOf(other) <= index || !(isChanged || changed.has(other.id))) continue;
      const otherInk = inks.get(other.id)!;
      if (overlapOf(ink, otherInk) > Math.min(areaOf(ink), areaOf(otherInk)) * 0.1) problems.push(`${labelOf(text)} and ${labelOf(other)} overlap.`);
    }
  }

  const pageBox = { x: 0, y: 0, ...size };
  for (const object of shown) {
    if (!changed.has(object.id) || object.type === 'text') continue;
    const box = boundsOf(pageBoxOf(object, map));
    if (overlapOf(box, pageBox) < areaOf(box) * 0.05 && areaOf(box) > 0) problems.push(`${labelOf(object)} is outside the page.`);
    const inner = measureInnerText(object);
    if (!inner) continue;
    if (!inner.fits) problems.push(`The words in ${labelOf(object)} don't fit inside it.`);
    const fill = fillOf(object);
    const color = parseCssColor(object.innerTextFill ?? '#000000');
    if (fill && color && fill.a > 0.8 && contrastOf(fill, color) < 2.6) problems.push(`The words in ${labelOf(object)} are hard to read on its colour.`);
    if (!covers(pageBox, box, 2)) problems.push(`${labelOf(object)} runs off the page.`);
  }

  problems.push(...unfinishedParts(shown, texts, inks, map, size, changed));

  const unique = [...new Set(problems)];
  return unique.length > MAX_PROBLEMS ? [...unique.slice(0, MAX_PROBLEMS), `${unique.length - MAX_PROBLEMS} more like these.`] : unique;
}
