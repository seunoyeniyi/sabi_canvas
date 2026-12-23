import Konva from 'konva';
import { DEFAULT_FONT_FAMILY } from '@sabi-canvas/lib/fontCatalog';
import { getFontFallbackStack } from '@sabi-canvas/lib/fontLoader';
import { layoutRichText } from '@sabi-canvas/lib/richText';
import type { CanvasObject, TextObject, TextSpan } from '@sabi-canvas/types/canvas-objects';

/*
 * Measures words exactly as the editor draws them (`CanvasText`,
 * `CanvasShape`), before they're on the canvas. Load the fonts first.
 */

export interface TextLayout {
  /** Height of all lines, in the item's own units. */
  height: number;
  lines: number;
  /** Width of the widest line, and of the widest single word. */
  widestLine: number;
  widestWord: number;
}

interface TextStyle {
  text: string;
  spans?: TextSpan[];
  width: number;
  fontSize: number;
  fontFamily: string;
  fontStyle: string;
  lineHeight: number;
  letterSpacing: number;
}

function layout(style: TextStyle): TextLayout {
  const fontFamily = getFontFallbackStack(style.fontFamily);
  const plain = (text: string, width?: number) =>
    new Konva.Text({
      text,
      width,
      fontSize: style.fontSize,
      fontFamily,
      fontStyle: style.fontStyle,
      lineHeight: style.lineHeight,
      letterSpacing: style.letterSpacing,
      wrap: 'word',
    });
  const words = style.text.split(/\s+/).filter(Boolean);
  const longest = [...new Set(words)].sort((a, b) => b.length - a.length).slice(0, 6);
  const widestWord = longest.reduce((widest, word) => Math.max(widest, plain(word).width()), 0);

  if (style.spans?.length) {
    const result = layoutRichText(style.spans, {
      maxWidth: style.width,
      baseFontSize: style.fontSize,
      baseFontFamily: fontFamily,
      baseColor: '#000',
      baseBold: style.fontStyle.includes('bold'),
      baseItalic: style.fontStyle.includes('italic'),
      lineHeight: style.lineHeight,
      letterSpacing: style.letterSpacing,
      align: 'left',
    });
    const widestLine = result.runs.reduce((widest, run) => (run.text.trim() ? Math.max(widest, run.x + run.width) : widest), 0);
    return { height: Math.max(1, result.totalHeight), lines: result.lineCount, widestLine, widestWord };
  }

  const node = plain(style.text, style.width);
  return { height: Math.max(1, node.height()), lines: node.textArr.length, widestLine: node.getTextWidth(), widestWord };
}

export const measureText = (object: TextObject): TextLayout =>
  layout({
    text: object.text,
    spans: object.richText,
    width: object.width,
    fontSize: object.fontSize,
    fontFamily: object.fontFamily,
    fontStyle: object.fontStyle,
    lineHeight: object.lineHeight ?? 1.2,
    letterSpacing: object.letterSpacing ?? 0,
  });

const INNER_TEXT_DEFAULTS = { fontSize: 24, padding: 10, lineHeight: 1.2 };

/** The words inside a shape, and whether they fit it. */
export function measureInnerText(object: CanvasObject): (TextLayout & { fits: boolean }) | null {
  const text = object.innerText ?? '';
  if (!text) return null;
  const padding = object.innerTextPadding ?? INNER_TEXT_DEFAULTS.padding;
  const width = Math.max(1, object.width - padding * 2);
  const measured = layout({
    text,
    spans: object.innerRichText,
    width,
    fontSize: object.innerTextFontSize ?? INNER_TEXT_DEFAULTS.fontSize,
    fontFamily: object.innerTextFontFamily ?? DEFAULT_FONT_FAMILY,
    fontStyle: object.innerTextFontStyle ?? 'normal',
    lineHeight: object.innerTextLineHeight ?? INNER_TEXT_DEFAULTS.lineHeight,
    letterSpacing: object.innerTextLetterSpacing ?? 0,
  });
  return { ...measured, fits: measured.height <= object.height - padding * 2 + 1 && measured.widestWord <= width + 1 };
}

/** The largest size, from `size` down to `smallest`, that passes `fits`. */
export function shrinkToFit(size: number, smallest: number, fits: (size: number) => boolean): number {
  if (fits(size)) return size;
  let low = Math.min(smallest, size);
  let high = size;
  for (let i = 0; i < 9; i += 1) {
    const middle = (low + high) / 2;
    if (fits(middle)) low = middle;
    else high = middle;
  }
  return Math.max(1, Math.floor(low * 2) / 2);
}
