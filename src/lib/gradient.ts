/** Gradient maths shared by page backgrounds, shapes and exports, so all three draw the same gradient. */

/** Konva's flat colour stops, evenly spaced: `[0, first, 0.5, second, 1, last]`. */
export function gradientColorStops(colors: string[]): (string | number)[] {
  if (colors.length === 0) return [0, '#ffffff', 1, '#ffffff'];
  if (colors.length === 1) return [0, colors[0], 1, colors[0]];
  return colors.flatMap((color, index) => [index / (colors.length - 1), color]);
}

/** Where a linear gradient starts and ends so it spans the whole box. `angle` is as in CSS: 0 up, 90 right, 180 down. */
export function linearGradientPoints(
  angle: number,
  width: number,
  height: number,
): { startX: number; startY: number; endX: number; endY: number } {
  const rad = ((angle - 90) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = width / 2;
  const cy = height / 2;
  const len = (Math.abs(cos) * width) / 2 + (Math.abs(sin) * height) / 2;
  return { startX: cx - cos * len, startY: cy - sin * len, endX: cx + cos * len, endY: cy + sin * len };
}

export interface GradientFillSource {
  fill: string;
  fillType?: 'solid' | 'linear-gradient' | 'radial-gradient';
  gradientColors?: string[];
  gradientAngle?: number;
}

/**
 * Konva fill props for a shape: its gradient, or its plain colour. `box` is
 * the shape's area in its own drawing coordinates (centred shapes start at a
 * negative x and y).
 */
export function shapeFillProps(
  source: GradientFillSource,
  box: { x: number; y: number; width: number; height: number },
): Record<string, unknown> {
  const colors = source.gradientColors;
  if (!source.fillType || source.fillType === 'solid' || !colors?.length) return { fill: source.fill };

  if (source.fillType === 'linear-gradient') {
    const points = linearGradientPoints(source.gradientAngle ?? 180, box.width, box.height);
    return {
      fillPriority: 'linear-gradient',
      fillLinearGradientStartPoint: { x: box.x + points.startX, y: box.y + points.startY },
      fillLinearGradientEndPoint: { x: box.x + points.endX, y: box.y + points.endY },
      fillLinearGradientColorStops: gradientColorStops(colors),
    };
  }

  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  return {
    fillPriority: 'radial-gradient',
    fillRadialGradientStartPoint: centre,
    fillRadialGradientEndPoint: centre,
    fillRadialGradientStartRadius: 0,
    fillRadialGradientEndRadius: Math.max(box.width, box.height) / 2,
    fillRadialGradientColorStops: gradientColorStops(colors),
  };
}
