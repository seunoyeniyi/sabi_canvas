import type { DesignToolDefinition, JsonSchema } from './types';

/*
 * The tools an AI uses to work on a design, as plain data: no React and no
 * browser code, so a server can import them too
 * (`import { designTools } from 'sabi-canvas/agent-tools'`).
 * `useDesignAgent().run(name, input)` carries them out in the open editor.
 */

const text = (description: string): JsonSchema => ({ type: 'string', description });
const number = (description: string): JsonSchema => ({ type: 'number', description });
const flag = (description: string): JsonSchema => ({ type: 'boolean', description });
const object = (properties: Record<string, JsonSchema>, required: string[] = [], description?: string): JsonSchema => ({
  type: 'object', ...(description ? { description } : {}), properties, required, additionalProperties: false,
});
const list = (items: JsonSchema, description?: string): JsonSchema => ({ type: 'array', ...(description ? { description } : {}), items });

const PAGE = { anyOf: [{ type: 'string' }, { type: 'number' }], description: 'The page’s id or number. Leave out for the page that is open.' };

const gradient = object({
  colors: list({ type: 'string' }, 'Two or more colours. rgba() for see-through ones.'),
  type: { type: 'string', enum: ['linear', 'radial'] },
  angle: number('90 runs left to right, 180 top to bottom.'),
}, ['colors']);

const itemProperties: Record<string, JsonSchema> = {
  name: text('A short name for the item, e.g. "Headline" or "Logo".'),
  x: number('Left edge in page pixels.'),
  y: number('Top edge in page pixels.'),
  width: number('In page pixels. For text: the width its lines wrap at.'),
  height: number('In page pixels. For text: the most height it may take; the font shrinks to fit it. For a line: its thickness.'),
  rotation: number('Degrees clockwise, around the item’s middle.'),
  opacity: number('0 to 1.'),
  text: text('The words of a text item, or the words centred inside a shape (a button or badge).'),
  spans: list(object({
    text: { type: 'string' }, bold: { type: 'boolean' }, italic: { type: 'boolean' }, underline: { type: 'boolean' },
    strikethrough: { type: 'boolean' }, color: { type: 'string' }, fontFamily: { type: 'string' },
  }, ['text']), 'Words with their own styles, instead of text. Keep the spaces between them.'),
  fontSize: number('In page pixels.'),
  font: text('A Google Font’s name, e.g. "Poppins".'),
  bold: flag('Bold words.'),
  italic: flag('Italic words.'),
  underline: flag('Underlined words.'),
  align: { type: 'string', enum: ['left', 'center', 'right'] },
  fillBox: flag('Makes a text item’s words as big as its box allows, whatever fontSize says: for headlines, prices and numbers. Give width and height. Line breaks in the text are kept.'),
  lineHeight: number('1.2 is normal. 0.95 to 1.1 suits big headlines.'),
  letterSpacing: number('Pixels between letters. 0 is normal.'),
  curve: number('Bends a text item: 1 to 100 upwards, -1 to -100 downwards.'),
  color: text('Hex or rgba(). The words’ colour, a shape’s or icon’s fill, or a line’s colour. "transparent" for none.'),
  textColor: text('The colour of the words inside a shape or table.'),
  gradient: { ...gradient, description: 'Fills a shape with a gradient, e.g. a dark fade over a photo so words can be read.' },
  borderColor: text('Outline colour.'),
  borderWidth: number('Outline width, or a line’s thickness.'),
  cornerRadius: number('Rounded corners of a rectangle, picture or highlight.'),
  highlight: text('A coloured box right behind a text item.'),
  highlightPadding: number('Space around the words inside the highlight.'),
  shadow: object({
    color: { type: 'string' }, blur: number('0 removes the shadow.'), x: { type: 'number' }, y: { type: 'number' }, opacity: number('0 to 1.'),
  }),
  src: text('A picture’s address, from find_pictures, the design, or the person. Never made up.'),
  fit: { type: 'string', enum: ['cover', 'contain'], description: 'How a picture fills its box: cover crops it (photos), contain shows all of it (logos, cut-outs).' },
  focus: number('The part of a cropped photo to keep: 0 the top (or left), 50 the middle, 100 the bottom (or right). Tall photos keep near the top unless you say, so heads stay in. Look at the page and move it when a face or the product is cut.'),
  cutout: flag('Takes the background out of a photo or logo, so only the person or thing is left. It keeps its own shape inside the box, never cropped. False puts the background back. Not for see-through illustrations.'),
  mask: { type: 'string', enum: ['none', 'circle', 'ellipse', 'triangle', 'star', 'hexagon', 'rounded-rect'], description: 'Cuts a picture to a shape.' },
  flip: flag('Mirrors a picture left to right.'),
  icon: text('An Iconify name, e.g. mdi:phone, mdi:whatsapp, mdi:instagram, mdi:map-marker.'),
  sides: number('Sides of a polygon, or points of a star.'),
  rows: list(list({ type: 'string' }), 'A table’s words, row by row.'),
  headerColor: text('Makes a table’s first row a header of this colour.'),
  behind: text('An item’s id to put this just behind, or "all" for the very back.'),
  inFrontOf: text('An item’s id to put this just in front of, or "all" for the very front.'),
  hidden: flag('Hides the item without removing it.'),
  locked: flag('Stops the person moving it by accident.'),
};

export const designTools: DesignToolDefinition[] = [
  {
    name: 'read_design',
    description: 'Read the design: its pages, and every item on one page from back to front, with ids, positions, words, fonts and colours. Read before changing anything. `selected` are the items the person has picked: what they mean by "this".',
    parameters: object({ page: PAGE }),
  },
  {
    name: 'look_at_design',
    description: 'See a page as a picture. Look after making or restyling something, and fix what looks wrong before you say it’s done.',
    parameters: object({ page: PAGE }),
  },
  {
    name: 'change_design',
    description: 'Change one page in one go: background, size, items to remove, and items to change or add. Positions are page pixels from the top left. New items go in front, in the order listed, so list what’s behind first. Pictures are never stretched. The reply names the new ids, what was adjusted to fit, and problems to fix.',
    parameters: object({
      page: PAGE,
      background: object({ color: text('Hex or rgba().'), gradient, image: text('A picture’s address. It covers the page.') }, [], 'Set one of these.'),
      size: object({ width: { type: 'number' }, height: { type: 'number' }, scaleItems: flag('Resize the items with the page. True unless you’ll place them yourself.') }, ['width', 'height']),
      remove: list({ type: 'string' }, 'Ids of items to remove.'),
      items: list(object({
        id: text('The item to change. Leave out to add a new one.'),
        type: { type: 'string', enum: ['text', 'image', 'icon', 'rectangle', 'circle', 'ellipse', 'triangle', 'polygon', 'star', 'line', 'arrow', 'table'], description: 'For a new item.' },
        copyOf: text('Makes the new item a copy of the item with this id, then applies the rest.'),
        ...itemProperties,
      }), 'Items to change (with id) or add (without). Give only what matters: no nulls, no defaults.'),
      recolor: list(object({ from: { type: 'string' }, to: { type: 'string' } }, ['from', 'to']), 'Swaps a colour everywhere on the page, e.g. for a brand’s colours.'),
      refont: list(object({ from: { type: 'string' }, to: { type: 'string' } }, ['from', 'to']), 'Swaps a font everywhere on the page.'),
    }),
  },
  {
    name: 'change_pages',
    description: 'Add, copy, remove, rename or open a page.',
    parameters: object({
      action: { type: 'string', enum: ['add', 'copy', 'remove', 'rename', 'open'] },
      page: PAGE,
      name: text('The page’s name, for add, copy and rename.'),
      width: number('For add. Default: the open page’s size.'),
      height: number('For add.'),
    }, ['action']),
  },
  {
    name: 'find_templates',
    description: 'Find ready-made designs to start from. The reply comes with a picture of them, numbered in the same order.',
    parameters: object({
      search: text('One or two words, e.g. "food" or "birthday". Leave out to see them all.'),
      shape: { type: 'string', enum: ['square', 'portrait', 'story', 'landscape'], description: 'Only designs of this shape.' },
    }),
  },
  {
    name: 'use_template',
    description: 'Put a ready-made design in the editor. It opens as a new page, or takes the open page’s place when that is empty or `replace` is true. The reply is the new page, as read_design gives it.',
    parameters: object({ id: text('The template’s id from find_templates.'), replace: flag('True only when the person wants the open page replaced.') }, ['id']),
  },
  {
    name: 'find_pictures',
    description: 'Search free photos, see-through illustrations or icons to put in the design.',
    parameters: object({
      search: text('What the picture shows, in a few plain words.'),
      kind: { type: 'string', enum: ['photo', 'illustration', 'icon'], description: 'Default: photo.' },
      shape: { type: 'string', enum: ['landscape', 'portrait', 'square'], description: 'For photos.' },
    }, ['search']),
  },
];
