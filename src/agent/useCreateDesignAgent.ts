import { useMemo, useRef } from 'react';
import { useCanvasObjects } from '@sabi-canvas/contexts/CanvasObjectsContext';
import { useEditor } from '@sabi-canvas/contexts/EditorContext';
import { useSabiCanvasConfig } from '@sabi-canvas/contexts/SabiCanvasConfigContext';
import { useApplyTemplate } from '@sabi-canvas/hooks/useApplyTemplate';
import { useTemplateDesignLoader, useTemplateSource } from '@sabi-canvas/hooks/useTemplates';
import { ensureFontFamiliesReady } from '@sabi-canvas/lib/fontLoader';
import { searchIcons } from '@sabi-canvas/lib/icons';
import { isBlankBackground, printAreaOf } from '@sabi-canvas/lib/printOnDemand';
import type { CanvasObject, PrintAreaObject } from '@sabi-canvas/types/canvas-objects';
import type { TemplateSummary } from '@sabi-canvas/types/design-templates';
import type { ExportedPage, ExportPagesOptions } from '@sabi-canvas/types/editor';
import type { CanvasPage } from '@sabi-canvas/types/pages';
import { applyChange } from './apply';
import { loadAssets } from './assets';
import { checkPage } from './check';
import { describeItem, describePage, fontsOn, pageSizeOf, summarisePage } from './describe';
import { objectMapOf } from './geometry';
import { contactSheet, searchIllustrations, searchPhotos } from './pictures';
import { designTools } from './tools';
import type { ChangeDesignInput, DesignAgent, DesignCheckpoint, DesignToolName, DesignToolResult } from './types';

/** Longest side of the picture a model looks at: enough to judge a layout and read its words. */
const LOOK_SIDE = 1000;
const MAX_TEMPLATES = 16;

interface Checkpoint extends DesignCheckpoint {
  pages: CanvasPage[];
  openPageId: string;
}

interface AgentHost {
  exportPages: (options?: ExportPagesOptions) => Promise<ExportedPage[]>;
  /** Called right before each change, so it counts as the person's own when it comes to saving. */
  onChange: () => void;
}

const nextFrame = () => new Promise<void>((resolve) => {
  // A hidden tab draws no frames
  if (document.hidden) setTimeout(resolve, 30);
  else requestAnimationFrame(() => resolve());
});

const refused = (error: string): DesignToolResult => ({ ok: false, error });

const newPageId = () => `page_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;

const blobToBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Accepts what models send: JSON as text, or a missing input. */
const inputOf = (value: unknown): Record<string, unknown> => {
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return isRecord(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return isRecord(value) ? value : {};
};

const TEMPLATE_SHAPES: Record<string, (ratio: number) => boolean> = {
  square: (ratio) => ratio > 0.9 && ratio < 1.1,
  portrait: (ratio) => ratio <= 0.9 && ratio > 0.62,
  story: (ratio) => ratio <= 0.62,
  landscape: (ratio) => ratio >= 1.1,
};

/**
 * Builds the open editor's `DesignAgent`. One is made by `EditorLayout`; get
 * it with `useDesignAgent()` or `editorRef.current.agent`.
 */
export function useCreateDesignAgent(host: AgentHost): DesignAgent {
  const canvas = useCanvasObjects();
  const { canvasSize, editorMode, isMockupEnabled, stopTextEdit, stopShapeTextEdit, stopTableCellEdit, setIsCropMode } = useEditor();
  const config = useSabiCanvasConfig();
  const source = useTemplateSource();
  const loadTemplate = useTemplateDesignLoader();
  const applyTemplate = useApplyTemplate();

  // Calls wait for pictures and fonts across renders, so they always read the latest
  const latest = useRef({ canvas, canvasSize, editorMode, isMockupEnabled, config, source, loadTemplate, applyTemplate, host });
  latest.current = { canvas, canvasSize, editorMode, isMockupEnabled, config, source, loadTemplate, applyTemplate, host };
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const closeEditing = useRef(() => {});
  closeEditing.current = () => {
    stopTextEdit();
    stopShapeTextEdit();
    stopTableCellEdit();
    setIsCropMode(false);
  };

  return useMemo<DesignAgent>(() => {
    const now = () => latest.current;

    /** Waits for a change to be drawn. */
    const settled = async (done: () => boolean) => {
      for (let i = 0; i < 90 && !done(); i += 1) await nextFrame();
      await nextFrame();
    };

    const customerArea = (page: CanvasPage) => {
      const { isMockupEnabled: mockup, editorMode: mode } = now();
      if (!mockup || mode !== 'customer') return undefined;
      return printAreaOf(page) as PrintAreaObject | undefined;
    };

    const canEdit = (page: CanvasPage) => {
      const { isMockupEnabled: mockup, editorMode: mode } = now();
      if (mockup && mode === 'customer') return (object: CanvasObject) => object.objectRole === 'customer';
      return (object: CanvasObject) => object.type !== 'print-area';
    };

    const pageFrom = (value: unknown): CanvasPage | null => {
      const { pages, activePage } = now().canvas;
      if (value === undefined || value === null || value === '') return activePage;
      const key = String(value).trim();
      return pages.find((page) => page.id === key) ?? (/^\d+$/.test(key) ? pages[Number(key) - 1] : undefined) ?? null;
    };

    const noPage = (value: unknown) => refused(`There's no page ${String(value)}. The design has ${now().canvas.pages.length}.`);

    const read = (page: CanvasPage) => {
      const { pages, activePageId } = now().canvas;
      const fallback = now().canvasSize;
      const area = customerArea(page);
      return {
        ...(pages.length > 1 ? { pages: pages.map((entry, index) => summarisePage(entry, index, activePageId, fallback)) } : {}),
        page: describePage(page, pages.indexOf(page), activePageId, fallback, canEdit(page)),
        ...(area ? { printArea: { x: Math.round(area.x), y: Math.round(area.y), width: Math.round(area.width * area.scaleX), height: Math.round(area.height * area.scaleY), note: 'A product: only what is inside this area is printed.' } } : {}),
      };
    };

    const isEmpty = (page: CanvasPage) => page.objects.filter(canEdit(page)).length === 0 && isBlankBackground(page.background);

    const commit = async (pages: CanvasPage[], openPageId?: string) => {
      closeEditing.current();
      now().host.onChange();
      const before = now().canvas.pages;
      now().canvas.replacePages(pages, openPageId);
      await settled(() => now().canvas.pages !== before && (!openPageId || now().canvas.activePageId === openPageId));
    };

    const handlers: Record<DesignToolName, (input: Record<string, unknown>) => Promise<DesignToolResult>> = {
      async read_design({ page: wanted }) {
        const page = pageFrom(wanted);
        return page ? { ok: true, ...read(page) } : noPage(wanted);
      },

      async look_at_design({ page: wanted }) {
        const page = pageFrom(wanted);
        if (!page) return noPage(wanted);
        const [exported] = await now().host.exportPages({ pageIds: [page.id], preview: { maxSide: LOOK_SIDE, mimeType: 'image/jpeg', quality: 0.8 } });
        if (!exported?.preview) return refused('The page couldn’t be drawn as a picture.');
        return {
          ok: true,
          page: summarisePage(page, now().canvas.pages.findIndex((entry) => entry.id === page.id), now().canvas.activePageId, now().canvasSize),
          image: { mimeType: exported.preview.type || 'image/jpeg', data: await blobToBase64(exported.preview) },
        };
      },

      async change_design(input) {
        const asked = input as ChangeDesignInput;
        const found = pageFrom(asked.page);
        if (!found) return noPage(asked.page);
        const lists = [asked.items, asked.remove, asked.recolor, asked.refont];
        if (lists.some((entry) => entry !== undefined && entry !== null && !Array.isArray(entry))) return refused('items, remove, recolor and refont must be lists.');
        if (!asked.background && !asked.size && !lists.some((entry) => entry?.length)) return refused('Nothing to change was given.');

        const assets = await loadAssets(asked, found.objects, now().config.uploadImageFile);
        await nextFrame();
        // Read again: the person may have moved something while pictures loaded
        const page = pageFrom(found.id);
        if (!page) return noPage(asked.page);
        const area = customerArea(page);
        const result = applyChange(page, asked, {
          size: pageSizeOf(page, now().canvasSize),
          assets,
          canEdit: canEdit(page),
          customerArea: area ? { x: area.x, y: area.y, width: area.width * area.scaleX, height: area.height * area.scaleY } : undefined,
        });
        const touched = new Set([...result.added, ...result.changed]);
        const nothing = !touched.size && !result.removed && result.page.background === page.background
          && result.page.size.width === pageSizeOf(page, now().canvasSize).width && result.page.size.height === pageSizeOf(page, now().canvasSize).height;
        if (nothing) return { ok: false, error: result.refused.join(' ') || 'Nothing changed.' };

        await commit(now().canvas.pages.map((entry) => (entry.id === page.id ? { ...entry, ...result.page } : entry)), page.id);

        const map = objectMapOf(result.page.objects);
        const brief = (id: string) => {
          const { id: _id, type, name, text, x, y, width, height, fontSize } = describeItem(map.get(id)!, map);
          return { id, type, name: name ?? (typeof text === 'string' ? text.slice(0, 40) : undefined), x, y, width, height, fontSize };
        };
        const problems = checkPage(result.page, result.page.size, touched);
        return {
          ok: true,
          ...(result.added.length ? { added: result.added.map(brief) } : {}),
          // Moving everything (a new size) isn't worth listing item by item
          ...(result.changed.length ? (result.changed.length <= 20 ? { changed: result.changed.map(brief) } : { changedItems: result.changed.length }) : {}),
          ...(result.removed ? { removed: result.removed } : {}),
          ...(result.notes.length ? { adjusted: result.notes } : {}),
          ...(result.refused.length ? { notDone: result.refused } : {}),
          ...(problems.length ? { problems } : {}),
        };
      },

      async change_pages(input) {
        const { pages, activePage, activePageId } = now().canvas;
        const page = pageFrom(input.page);
        const name = typeof input.name === 'string' && input.name.trim() ? input.name.trim().slice(0, 80) : undefined;
        if (!page) return noPage(input.page);
        if (customerArea(activePage) && input.action !== 'open') return refused('Each page is a side of the product, so pages can’t be added or removed.');
        const listed = () => now().canvas.pages.map((entry, index) => summarisePage(entry, index, now().canvas.activePageId, now().canvasSize));
        const after = (id: string, fresh: CanvasPage) => {
          const index = pages.findIndex((entry) => entry.id === id);
          return [...pages.slice(0, index + 1), fresh, ...pages.slice(index + 1)];
        };

        switch (input.action) {
          case 'open':
            now().canvas.setActivePage(page.id);
            await settled(() => now().canvas.activePageId === page.id);
            break;
          case 'rename':
            if (!name) return refused('Give the new name.');
            await commit(pages.map((entry) => (entry.id === page.id ? { ...entry, name } : entry)));
            break;
          case 'remove': {
            if (pages.length === 1) return refused('This is the only page. Remove its items instead.');
            const rest = pages.filter((entry) => entry.id !== page.id);
            await commit(rest, page.id === activePageId ? rest[Math.max(0, pages.indexOf(page) - 1)].id : undefined);
            break;
          }
          case 'add':
          case 'copy': {
            const base = pageSizeOf(page, now().canvasSize);
            const side = (value: unknown, otherwise: number) => (Number(value) >= 50 && Number(value) <= 8000 ? Math.round(Number(value)) : otherwise);
            const fresh: CanvasPage = {
              ...page,
              id: newPageId(),
              name: name ?? (input.action === 'copy' ? `${page.name} copy` : `Page ${pages.length + 1}`),
              ...(input.action === 'add'
                ? { objects: [], background: { type: 'solid', color: '#ffffff' }, size: { width: side(input.width, base.width), height: side(input.height, base.height) } }
                // Its own copies of the items: two pages never share one
                : { objects: page.objects.map((object) => ({ ...object })), size: base }),
              viewState: { zoom: 1, position: { x: 0, y: 0 } },
            };
            // An empty design asked for in another size: its blank page would only be left behind
            const blank = input.action === 'add' && pages.length === 1 && isEmpty(page)
              && (fresh.size!.width !== base.width || fresh.size!.height !== base.height);
            await commit(blank ? [fresh] : after(page.id, fresh), fresh.id);
            if (blank) return { ok: true, note: 'The only page was empty, so this one took its place.', pages: listed() };
            break;
          }
          default:
            return refused('action must be add, copy, remove, rename or open.');
        }
        return { ok: true, pages: listed() };
      },

      async find_templates(input) {
        const { source: templates } = now();
        const search = typeof input.search === 'string' ? input.search.trim() : '';
        const fits = TEMPLATE_SHAPES[String(input.shape)];
        const list = async (words: string) => {
          const { items } = await templates.list({ search: words, filters: {}, page: 1, limit: 48 });
          const open = items.filter((item) => item.hasAccess !== false);
          return fits ? open.filter((item) => fits(item.width / item.height)) : open;
        };
        let found: TemplateSummary[] = search ? await list(search) : [];
        const matched = found.length > 0;
        if (!matched) found = await list('');
        if (!found.length) return { ok: true, templates: [], note: 'There are no ready-made designs of this kind. Make it from scratch.' };
        const shown = found.slice(0, MAX_TEMPLATES);
        const preview = now().config.previewImageUrl;
        const image = await contactSheet(shown.map((item) => (item.thumbnail && preview ? preview(item.thumbnail) : item.thumbnail)));
        return {
          ok: true,
          ...(search && !matched ? { note: `Nothing is labelled "${search}". These are the others: use one only if its layout suits, or make it from scratch.` } : {}),
          templates: shown.map((item, index) => ({
            number: index + 1, id: item.id, name: item.name, size: `${item.width}x${item.height}`,
            ...(item.category ? { category: item.category.name } : {}), ...(item.tags?.length ? { tags: item.tags.slice(0, 6) } : {}),
          })),
          ...(image ? { image } : {}),
        };
      },

      async use_template(input) {
        const { canvas: current } = now();
        if (typeof input.id !== 'string' || !input.id) return refused('Give the template’s id from find_templates.');
        const design = await now().loadTemplate(input.id).catch((error: unknown) => error as Error & { status?: number });
        if (!('content' in design)) {
          const status = (design as { status?: number }).status;
          return refused(status === 401 || status === 403 ? 'This template needs a plan the person doesn’t have. Choose another.' : 'This template couldn’t be opened. Choose another.');
        }
        await ensureFontFamiliesReady(fontsOn(design.content.pages.flatMap((page) => page.objects ?? [])), { timeoutMs: 6_000, concurrency: 6 });
        const asNewPages = !(input.replace === true || isEmpty(now().canvas.activePage));
        closeEditing.current();
        now().host.onChange();
        const before = now().canvas.pages;
        const result = now().applyTemplate(design, { asNewPages });
        if (!result.success) return refused(result.error ?? 'This template couldn’t be opened.');
        await settled(() => now().canvas.pages !== before && (!asNewPages || now().canvas.activePageId !== current.activePageId));
        return { ok: true, template: design.name, openedAs: asNewPages ? 'a new page' : 'the open page', ...read(now().canvas.activePage) };
      },

      async find_pictures(input) {
        const search = typeof input.search === 'string' ? input.search.trim() : '';
        if (!search) return refused('Say what the picture should show.');
        const kind = input.kind === 'illustration' || input.kind === 'icon' ? input.kind : 'photo';
        if (kind === 'icon') {
          const icons = await searchIcons(search, 24);
          return icons.length ? { ok: true, icons } : refused(`No icons for "${search}". Try one plain word.`);
        }
        const found = kind === 'photo'
          ? await searchPhotos(now().config, search, input.shape ? String(input.shape) : undefined, 12)
          : await searchIllustrations(now().config, search, 12);
        if (!found) return refused(`There's no ${kind} library here. Use shapes and icons, or a picture the person gives.`);
        if (!found.length) return refused(`No ${kind}s for "${search}". Try fewer or plainer words.`);
        const image = await contactSheet(found.map((entry) => [entry.preview ?? entry.src, ...(entry.spare ?? [])]));
        return {
          ok: true,
          pictures: found.map(({ preview: _preview, spare: _spare, ...entry }, index) => ({ number: index + 1, ...entry })),
          ...(image ? { image } : {}),
        };
      },
    };

    const run = async (name: string, input?: unknown): Promise<DesignToolResult> => {
      const handler = Object.prototype.hasOwnProperty.call(handlers, name) ? handlers[name as DesignToolName] : undefined;
      if (!handler) return refused(`There's no tool called ${name}.`);
      try {
        return await handler(inputOf(input));
      } catch (error) {
        console.error(`Sabi Canvas: ${name} failed`, error);
        return refused('That didn’t work. Read the design again, then try a simpler change.');
      }
    };

    return {
      tools: designTools,
      run: (name, input) => {
        // One at a time: each call reads what the one before it left
        const job = queue.current.then(() => run(name, input));
        queue.current = job;
        return job;
      },
      checkpoint: () => ({ takenAt: Date.now(), pages: now().canvas.pages, openPageId: now().canvas.activePageId }) as Checkpoint,
      restore: (checkpoint) => {
        const { pages, openPageId } = checkpoint as Checkpoint;
        if (!pages?.length) return;
        closeEditing.current();
        now().host.onChange();
        now().canvas.replacePages(pages, openPageId);
      },
    };
  }, []);
}
