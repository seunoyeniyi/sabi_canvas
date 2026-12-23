import type { ImageMaskShape, TextSpan } from '@sabi-canvas/types/canvas-objects';

/** The tools `useDesignAgent().run()` accepts, in the order they're usually needed. */
export type DesignToolName =
  | 'read_design'
  | 'look_at_design'
  | 'change_design'
  | 'change_pages'
  | 'find_templates'
  | 'use_template'
  | 'find_pictures';

/** A JSON Schema object, as every AI provider's tool calling takes it. */
export type JsonSchema = { [key: string]: unknown };

/** One tool, ready to hand to an AI model. */
export interface DesignToolDefinition {
  name: DesignToolName;
  description: string;
  /** JSON Schema of the tool's input. */
  parameters: JsonSchema;
}

/** What `run` returns. It never throws: a refusal comes back as `ok: false` with a reason the model can act on. */
export interface DesignToolResult {
  ok: boolean;
  /** Why nothing was done, in plain words. */
  error?: string;
  /** A picture for a model that can see, e.g. from `look_at_design`. Send it as an image, not as text. */
  image?: { mimeType: string; /** Base64, without the `data:` part. */ data: string };
  [key: string]: unknown;
}

export interface DesignGradient {
  colors: string[];
  type?: 'linear' | 'radial' | null;
  /** 90 runs left to right, 180 top to bottom. */
  angle?: number | null;
}

export interface DesignShadow {
  color?: string | null;
  blur?: number | null;
  x?: number | null;
  y?: number | null;
  opacity?: number | null;
}

export type DesignItemType =
  | 'text'
  | 'image'
  | 'icon'
  | 'rectangle'
  | 'circle'
  | 'ellipse'
  | 'triangle'
  | 'polygon'
  | 'star'
  | 'line'
  | 'arrow'
  | 'table';

/**
 * An item the way an AI describes it: absolute page pixels from the page's
 * top left corner, `rotation` around the item's own middle, one `color` for
 * whatever the item is filled with. Everything is optional, and `null` means
 * "not given" (some providers send every property).
 */
export interface DesignItemInput {
  type?: DesignItemType | null;
  name?: string | null;
  x?: number | null;
  y?: number | null;
  width?: number | null;
  height?: number | null;
  rotation?: number | null;
  opacity?: number | null;
  locked?: boolean | null;
  hidden?: boolean | null;
  /** The words of a text item, or the words inside a shape (a button, a badge). */
  text?: string | null;
  /** Words with their own styles, replacing `text`. */
  spans?: TextSpan[] | null;
  fontSize?: number | null;
  font?: string | null;
  bold?: boolean | null;
  italic?: boolean | null;
  underline?: boolean | null;
  align?: 'left' | 'center' | 'right' | null;
  /** Words as big as the box allows. */
  fillBox?: boolean | null;
  lineHeight?: number | null;
  letterSpacing?: number | null;
  /** Bends a text item: -100 to 100. */
  curve?: number | null;
  color?: string | null;
  /** The colour of the words inside a shape. */
  textColor?: string | null;
  gradient?: DesignGradient | null;
  borderColor?: string | null;
  borderWidth?: number | null;
  cornerRadius?: number | null;
  /** A coloured box right behind a text item. */
  highlight?: string | null;
  highlightPadding?: number | null;
  shadow?: DesignShadow | null;
  /** A picture's address. */
  src?: string | null;
  /** How a picture fills its width and height: `cover` (default) crops it, `contain` shows all of it. */
  fit?: 'cover' | 'contain' | null;
  /** The part of a cropped picture to keep: 0 its top (or left), 50 the middle, 100 its bottom (or right). Without it, a tall photo keeps its upper part and any other its middle. */
  focus?: number | null;
  /**
   * Takes a picture's background out, so only the person or thing is left, in its own shape inside the box. `false`
   * puts it back. Plain backgrounds are done in the browser, others by the background remover in `config`.
   */
  cutout?: boolean | null;
  mask?: ImageMaskShape | null;
  /** Mirrors a picture left to right. */
  flip?: boolean | null;
  /** An icon's name, e.g. `mdi:phone`. */
  icon?: string | null;
  /** Sides of a polygon, or points of a star. */
  sides?: number | null;
  /** A table's words, row by row. */
  rows?: string[][] | null;
  headerColor?: string | null;
  /** Puts the item just behind another item, or behind everything with `all`. */
  behind?: string | null;
  /** Puts the item just in front of another item, or in front of everything with `all`. */
  inFrontOf?: string | null;
}

/** An item to change (it has an `id`) or to add (it hasn't). */
export interface DesignItemChange extends DesignItemInput {
  id?: string | null;
  /** Makes a new item from a copy of this one, then applies the other properties to the copy. */
  copyOf?: string | null;
}

export interface DesignBackgroundInput {
  color?: string | null;
  gradient?: DesignGradient | null;
  image?: string | null;
}

export interface ChangeDesignInput {
  /** The page's id or number. Default: the open page. */
  page?: string | number | null;
  background?: DesignBackgroundInput | null;
  size?: { width: number; height: number; /** Resizes and moves the items with the page. Default true. */ scaleItems?: boolean | null } | null;
  remove?: string[] | null;
  /** Items to change (with an `id`) and new ones (without), new ones from back to front. */
  items?: DesignItemChange[] | null;
  /** Swaps a colour everywhere on the page. */
  recolor?: { from: string; to: string }[] | null;
  /** Swaps a font everywhere on the page. */
  refont?: { from: string; to: string }[] | null;
}

/** An item as `read_design` reports it. */
export interface DesignItem {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  [property: string]: unknown;
}

export interface DesignPageSummary {
  id: string;
  number: number;
  name: string;
  width: number;
  height: number;
  open?: boolean;
  items: number;
}

/** The whole design at a moment, to go back to with `restore`. Kept in memory; not for saving. */
export interface DesignCheckpoint {
  readonly takenAt: number;
}

/** What an assistant can do with the open design. From `useDesignAgent()` or `editorRef.current.agent`. */
export interface DesignAgent {
  /** The tools, ready to pass to any AI model. The same list as `designTools`. */
  tools: DesignToolDefinition[];
  /**
   * Runs one of the tools with the input the model gave. Runs one at a time,
   * in the order called, and resolves once the change shows on the canvas.
   * Every call that changes something is one undo step on its page.
   */
  run: (name: string, input?: unknown) => Promise<DesignToolResult>;
  /** Remembers the design as it is now, e.g. before a reply starts changing it. */
  checkpoint: () => DesignCheckpoint;
  /** Puts the design back as it was at a checkpoint: pages, sizes, backgrounds and items. */
  restore: (checkpoint: DesignCheckpoint) => void;
}
