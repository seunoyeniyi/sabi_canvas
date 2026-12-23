import type { CanvasObject, EllipseObject, StarObject, TableObject } from '@sabi-canvas/types/canvas-objects';

/*
 * The editor keeps a shape's top left corner, turns some shapes around that
 * corner and others around their middle, and places grouped items relative to
 * their group. An assistant only ever sees page boxes: where the item is on
 * the page before turning, turned around its own middle.
 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageBox extends Box {
  rotation: number;
}

type Frame = Pick<CanvasObject, 'x' | 'y' | 'rotation' | 'scaleX' | 'scaleY'>;

const PAGE_FRAME: Frame = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 };

export const round = (value: number, digits = 0) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const turn = (x: number, y: number, degrees: number) => {
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { x: x * cos - y * sin, y: x * sin + y * cos };
};

/** For shapes drawn around their middle: how far the middle is from the stored corner. */
const middleOffset = (object: CanvasObject): { x: number; y: number } | null => {
  if (object.type === 'circle') {
    const radius = Math.min(object.width, object.height) / 2;
    return { x: radius, y: radius };
  }
  if (object.type === 'ellipse') return { x: (object as EllipseObject).radiusX, y: (object as EllipseObject).radiusY };
  if (object.type === 'triangle' || object.type === 'polygon' || object.type === 'star') return { x: object.width / 2, y: object.height / 2 };
  return null;
};

export const objectMapOf = (objects: CanvasObject[]) => new Map(objects.map((object) => [object.id, object]));

/** The page position, turn and scale of an item's group (and that group's group). */
function parentFrame(object: CanvasObject, map: Map<string, CanvasObject>): Frame {
  const chain: CanvasObject[] = [];
  const seen = new Set<string>([object.id]);
  let parent = object.parentId ? map.get(object.parentId) : undefined;
  while (parent && !seen.has(parent.id)) {
    seen.add(parent.id);
    chain.unshift(parent);
    parent = parent.parentId ? map.get(parent.parentId) : undefined;
  }
  return chain.reduce<Frame>((frame, group) => {
    const at = turn(group.x * frame.scaleX, group.y * frame.scaleY, frame.rotation);
    return {
      x: frame.x + at.x,
      y: frame.y + at.y,
      rotation: frame.rotation + group.rotation,
      scaleX: frame.scaleX * group.scaleX,
      scaleY: frame.scaleY * group.scaleY,
    };
  }, PAGE_FRAME);
}

/** Where an item is on the page. */
export function pageBoxOf(object: CanvasObject, map: Map<string, CanvasObject>): PageBox {
  const frame = parentFrame(object, map);
  const offset = middleOffset(object);
  const half = turn((object.width * object.scaleX) / 2, (object.height * object.scaleY) / 2, object.rotation);
  const middle = offset ? { x: object.x + offset.x, y: object.y + offset.y } : { x: object.x + half.x, y: object.y + half.y };
  const onPage = turn(middle.x * frame.scaleX, middle.y * frame.scaleY, frame.rotation);
  const width = Math.abs(object.width * object.scaleX * frame.scaleX);
  const height = Math.abs(object.height * object.scaleY * frame.scaleY);
  return {
    x: frame.x + onPage.x - width / 2,
    y: frame.y + onPage.y - height / 2,
    width,
    height,
    rotation: (((object.rotation + frame.rotation) % 360) + 360) % 360,
  };
}

/** How much an item is enlarged on the page by its own and its groups' scale. Font sizes grow with it. */
export function pageScaleOf(object: CanvasObject, map: Map<string, CanvasObject>): number {
  return Math.abs(object.scaleY * parentFrame(object, map).scaleY) || 1;
}

/** An item resized to `width` × `height` (its own units, scale left alone), with everything that depends on its size. */
export function withSize(object: CanvasObject, width: number, height: number): CanvasObject {
  const next = { ...object, width, height } as CanvasObject;
  switch (next.type) {
    case 'circle':
      return { ...next, width: Math.min(width, height), height: Math.min(width, height) };
    case 'ellipse':
      return { ...next, radiusX: width / 2, radiusY: height / 2 };
    case 'star': {
      const star = object as StarObject;
      const outerRadius = Math.min(width, height) / 2;
      return { ...next, outerRadius, innerRadius: outerRadius * (star.outerRadius ? star.innerRadius / star.outerRadius : 0.5) };
    }
    case 'line':
    case 'arrow': {
      const kx = object.width ? width / object.width : 1;
      return { ...next, height: object.height, points: next.points.map((value, index) => (index % 2 ? value : value * kx)) };
    }
    case 'draw': {
      const kx = object.width ? width / object.width : 1;
      const ky = object.height ? height / object.height : 1;
      return { ...next, points: next.points.map((value, index) => value * (index % 2 ? ky : kx)) };
    }
    case 'table': {
      const table = object as TableObject;
      const kx = table.width ? width / table.width : 1;
      const ky = table.height ? height / table.height : 1;
      return { ...next, colWidths: table.colWidths.map((value) => value * kx), rowHeights: table.rowHeights.map((value) => value * ky) };
    }
    default:
      return next;
  }
}

/** The item moved and turned so that it sits at `box` on the page. Its size isn't touched: set that first (`withSize`). */
export function placedAt(object: CanvasObject, box: { x: number; y: number; rotation: number }, map: Map<string, CanvasObject>): CanvasObject {
  const frame = parentFrame(object, map);
  const width = Math.abs(object.width * object.scaleX * frame.scaleX);
  const height = Math.abs(object.height * object.scaleY * frame.scaleY);
  const back = turn(box.x + width / 2 - frame.x, box.y + height / 2 - frame.y, -frame.rotation);
  const middle = { x: back.x / (frame.scaleX || 1), y: back.y / (frame.scaleY || 1) };
  const rotation = box.rotation - frame.rotation;
  const offset = middleOffset(object);
  if (offset) return { ...object, x: middle.x - offset.x, y: middle.y - offset.y, rotation };
  const half = turn((object.width * object.scaleX) / 2, (object.height * object.scaleY) / 2, rotation);
  return { ...object, x: middle.x - half.x, y: middle.y - half.y, rotation };
}

/** The scale between the page and an item's own width and height. */
export function sizeScaleOf(object: CanvasObject, map: Map<string, CanvasObject>) {
  const frame = parentFrame(object, map);
  return { x: Math.abs(object.scaleX * frame.scaleX) || 1, y: Math.abs(object.scaleY * frame.scaleY) || 1 };
}

/** The upright box around a turned one. */
export function boundsOf(box: PageBox): Box {
  if (!box.rotation) return { x: box.x, y: box.y, width: box.width, height: box.height };
  const angle = (box.rotation * Math.PI) / 180;
  const width = Math.abs(box.width * Math.cos(angle)) + Math.abs(box.height * Math.sin(angle));
  const height = Math.abs(box.width * Math.sin(angle)) + Math.abs(box.height * Math.cos(angle));
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
}

export const areaOf = (box: Box) => Math.max(0, box.width) * Math.max(0, box.height);

export function overlapOf(a: Box, b: Box): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
}

/** The part of `a` that's inside `b`. */
export const overlapBox = (a: Box, b: Box): Box => {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return { x, y, width: Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x), height: Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y) };
};

/** Whether `outer` covers all of `inner`, give or take `slack` pixels. */
export const covers = (outer: Box, inner: Box, slack = 1) =>
  outer.x <= inner.x + slack && outer.y <= inner.y + slack
  && outer.x + outer.width >= inner.x + inner.width - slack
  && outer.y + outer.height >= inner.y + inner.height - slack;
