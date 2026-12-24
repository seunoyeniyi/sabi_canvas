# Sabi Canvas

A powerful, open-source canvas design editor framework built with React and Konva. Sabi Canvas gives developers a full-featured graphic design editor , shapes, images, text, fonts, templates, layers, undo/redo, export to PDF/PNG , ready to embed in any React application.

## Features

- **Konva-powered canvas** , high-performance 2D rendering
- **Rich text editing** , multiple fonts, sizes, colors, alignment
- **Image management** , upload, crop, background removal, drag-drop
- **Shape library** , rectangles, circles, polygons, custom SVG shapes
- **Design templates** , the free Sabi Canvas templates library out of the box, with live filters; plug in your own templates API or panel
- **Layer management** , reorder, group, lock, hide layers
- **Undo/Redo** , full history management
- **Export** , PDF and PNG export with configurable DPI
- **Auto-save** , project persistence via localStorage
- **Dark/Light mode** , full theme support
- **AI writing** , AI-powered text assistant (OpenAI, Gemini, Claude, Deepseek, Grok)
- **Your own AI assistant** , your button and chat in the editor, a prompt by the selected items, your model on your server, and tools that let it read, see and change the design
- **Photo search** , Unsplash integration
- **Graphics search** , Pixabay transparent illustrations
- **Background removal** , Cloudinary-powered
- **Google Fonts** , dynamic font catalog via Google Fonts API
- **Mobile responsive** , works on desktop and mobile

---

## Installation

```bash
npm install sabi-canvas
```

### Peer Dependencies

```bash
npm install react react-dom konva@10.9.1 react-konva@19.2.7 framer-motion lucide-react react-router-dom @tanstack/react-query
```

Use the same `konva` / `react-konva` versions as the other apps that embed the editor, so every app renders and
exports designs identically. `react-konva` 19.2.x needs React 19.2; `react-konva` 19.3+ needs React 19.3 or later.

---

## Quick Start

```tsx
import { EditorLayout } from 'sabi-canvas';

function DesignEditorPage() {
  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <EditorLayout isBlank />
    </div>
  );
}
```

---

## API Keys & Runtime Configuration

Features like photo search, AI writing, and background removal require external API keys. Because sabi-canvas is a **pre-built npm package**, it cannot read your `.env` file directly , Vite evaluates `import.meta.env` at _your_ project's build time, not the package's.

### How it works

Pass your API keys to `<EditorLayout>` via the `config` prop. Vite resolves `import.meta.env.*` from your project's environment at your build time, and the values are injected into the editor at runtime.

```tsx
import { EditorLayout } from 'sabi-canvas';

const editorConfig = {
  sabiCanvasApiKey:        import.meta.env.VITE_SABI_CANVAS_API_KEY, // optional: unlocks paid templates
  unsplashAccessKey:       import.meta.env.VITE_UNSPLASH_ACCESS_KEY,
  pixabayApiKey:           import.meta.env.VITE_PIXABAY_API_KEY,
  googleFontsApiKey:       import.meta.env.VITE_GOOGLE_FONTS_API_KEY,
  cloudinaryCloudName:     import.meta.env.VITE_CLOUDINARY_CLOUD_NAME,
  cloudinaryUploadPreset:  import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET,
  ai: {
    provider: import.meta.env.VITE_AI_PROVIDER, // 'openai' | 'gemini' | 'claude' | 'deepseek' | 'grok'
    openai: {
      apiKey: import.meta.env.VITE_OPENAI_API_KEY,
    },
    gemini: {
      apiKey: import.meta.env.VITE_GEMINI_API_KEY,
    },
  },
};

function DesignEditorPage() {
  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <EditorLayout isBlank config={editorConfig} />
    </div>
  );
}
```

### Alternative: `<SabiCanvasProvider>` wrapper

If you use multiple editor components, or want to configure keys once at the app level, wrap your app (or the relevant subtree) with `SabiCanvasProvider`:

```tsx
import { SabiCanvasProvider } from 'sabi-canvas';

const config = {
  unsplashAccessKey: import.meta.env.VITE_UNSPLASH_ACCESS_KEY,
  pixabayApiKey:     import.meta.env.VITE_PIXABAY_API_KEY,
  // ...
};

function App() {
  return (
    <SabiCanvasProvider config={config}>
      <Router>
        {/* EditorLayout will automatically pick up the config */}
        <Routes>...</Routes>
      </Router>
    </SabiCanvasProvider>
  );
}
```

### Backend Proxy / API Gateway (Recommended for Production)

To protect your 3rd-party API keys (Unsplash, Pixabay, Gemini, etc.) and avoid exposing them in public browser bundles, you can route requests through your own backend API gateway using the `proxy` config:

```tsx
import { EditorLayout } from 'sabi-canvas';

const editorConfig = {
  // Route Unsplash, Pixabay, and AI through your backend proxy
  proxy: {
    baseUrl: 'https://api.yourdomain.com/api/canvas/proxy',
    // Or specify individual custom endpoints:
    // unsplashUrl:    'https://api.yourdomain.com/api/canvas/proxy/unsplash/photos',
    // pixabayUrl:     'https://api.yourdomain.com/api/canvas/proxy/pixabay',
    // aiUrl:               'https://api.yourdomain.com/api/canvas/proxy/ai/generate-text',
    // googleFontsUrl:      'https://api.yourdomain.com/api/canvas/proxy/google-fonts',
    // removeBackgroundUrl: 'https://api.yourdomain.com/api/canvas/proxy/remove-background',
  },
};
```

When `proxy` is provided, the editor routes requests to your backend endpoints instead of calling 3rd-party APIs directly. If direct keys (`unsplashAccessKey`, `pixabayApiKey`, `googleFontsApiKey`, `cloudinaryCloudName/uploadPreset`, `ai.*.apiKey`) are also provided, they serve as fallback. If neither is provided, `sabi-canvas` gracefully falls back to its built-in offline font catalog and local file handling.

#### Backend Proxy Contract (Framework-Agnostic)

You can build these 5 simple endpoints in any backend language or framework (Node.js/Express, Next.js API routes, FastAPI, Laravel, Go, Ruby, etc.):

| Endpoint | Method | Query / Body | Expected Response |
|---|---|---|---|
| `/unsplash/photos` | `GET` | `?query=...&page=1&per_page=20&orientation=portrait` (`orientation` is optional: `portrait`, `landscape` or `squarish`) | JSON array of Unsplash image objects (`[{ urls: { small, regular } }]`) |
| `/pixabay` | `GET` | `?q=...&page=1&per_page=20&image_type=illustration&orientation=vertical` (`orientation` is optional: `vertical` or `horizontal`) | JSON `{ hits: [{ webformatURL, largeImageURL }], totalHits }` |
| `/google-fonts` | `GET` | `?sort=popularity` | JSON `{ items: [{ family, category, variants }] }` |
| `/remove-background` | `POST` | `{ image: "https://... or base64" }` | JSON `{ resultUrl: "https://..." }` |
| `/ai/generate-text` | `POST` | `{ prompt, provider?, model? }` | JSON `{ text: "Generated copy...", provider?, model? }` |

### Full config reference

```ts
interface SabiCanvasConfig {
  /**
   * Backend proxy configuration to route Unsplash, Pixabay, Google Fonts, background removal, and AI requests
   * through your server, keeping secret API keys hidden from client browsers.
   */
  proxy?: {
    baseUrl?: string;
    unsplashUrl?: string;
    pixabayUrl?: string;
    aiUrl?: string;
    googleFontsUrl?: string;
    removeBackgroundUrl?: string;
  };

  /**
   * Sabi Canvas API key (cpk_…) , optional. Without it every template is listed and the free ones open;
   * with it, the paid templates your plan includes open too. Ignored when `templates.source` is set.
   */
  sabiCanvasApiKey?: string;

  /** Unsplash API access key , photo search/browse panel (fallback if no proxy configured) */
  unsplashAccessKey?: string;

  /** Pixabay API key , transparent graphics/illustrations panel (fallback if no proxy configured) */
  pixabayApiKey?: string;

  /** Google Fonts API key , enables dynamic full font catalog (fallback if no proxy configured) */
  googleFontsApiKey?: string;

  /** Cloudinary cloud name , background removal feature */
  cloudinaryCloudName?: string;

  /** Cloudinary unsigned upload preset , background removal feature */
  cloudinaryUploadPreset?: string;

  /** AI writing assistant config */
  ai?: {
    /** Active provider: 'openai' | 'gemini' | 'claude' | 'deepseek' | 'grok'. Default: 'openai' */
    provider?: string;

    /** Global model override , used when a provider-specific model is not set */
    model?: string;

    /** Leaves out the AI Write button, e.g. when your own AI in `selectionTools` does the same */
    hideWriteButton?: boolean;

    openai?:    { apiKey?: string; model?: string };
    gemini?:    { apiKey?: string; model?: string };
    claude?:    { apiKey?: string; model?: string };
    deepseek?:  { apiKey?: string; model?: string };
    grok?:      { apiKey?: string; model?: string };
  };

  /**
   * Optional upload adapter for image uploads (toolbar upload, drag-drop,
   * replace image, background upload).
   *
   * When provided, sabi-canvas sends File objects to this callback and expects
   * a hosted URL in return. When omitted, sabi-canvas falls back to local
   * in-browser processing/data URLs for maximum backward compatibility.
   */
  uploadImageFile?: (
    file: File,
    options?: { maxSize?: number }
  ) => Promise<{
    src: string;
    width?: number;
    height?: number;
  }>;

  /**
   * Optional recent uploads adapter for Upload panel history.
   * Return most-recent items first.
   */
  listRecentUploads?: (
    options?: { limit?: number }
  ) => Promise<Array<{
    id?: string;
    src: string;
    width?: number;
    height?: number;
    createdAt?: string;
  }>>;

  /**
   * Disable localStorage for recent uploads (memory-only list).
   * Useful when your platform policy disallows local persistence.
   */
  disableRecentUploadsLocalStorage?: boolean;

  /**
   * Templates panel. Defaults to the free Sabi Canvas templates API (no key,
   * no env). See "Templates" below.
   */
  templates?: {
    source?: TemplateSource;                                // where templates and filters come from
    panel?: React.ComponentType<{ onClose: () => void }>;    // replaces the whole panel
    pageSize?: number;                                      // templates per request, default 20
    onLockedTemplate?: (template: TemplateSummary, error: unknown) => void; // a locked template was refused
    onTemplateApplied?: (design: TemplateDesign) => void;   // after a template lands on the canvas
  };
}
```

### `.env` variables (recommended naming)

```bash
# Templates (optional: the free templates work without it)
VITE_SABI_CANVAS_API_KEY=cpk_...

# Photos
VITE_UNSPLASH_ACCESS_KEY=...

# Graphics
VITE_PIXABAY_API_KEY=...

# Fonts
VITE_GOOGLE_FONTS_API_KEY=...

# Background removal
VITE_CLOUDINARY_CLOUD_NAME=...
VITE_CLOUDINARY_UPLOAD_PRESET=...

# AI writing , choose one provider
VITE_AI_PROVIDER=openai          # openai | gemini | claude | deepseek | grok

# OpenAI
VITE_OPENAI_API_KEY=...
VITE_OPENAI_MODEL=gpt-4o-mini    # optional, default: gpt-4o-mini

# Google Gemini
VITE_GEMINI_API_KEY=...
VITE_GEMINI_MODEL=...            # optional, default: gemini-2.0-flash

# Anthropic Claude
VITE_ANTHROPIC_API_KEY=...
VITE_ANTHROPIC_MODEL=...         # optional, default: claude-3-5-haiku-latest

# Deepseek
VITE_DEEPSEEK_API_KEY=...
VITE_DEEPSEEK_MODEL=...          # optional, default: deepseek-chat

# Grok
VITE_GROK_API_KEY=...
VITE_GROK_MODEL=...              # optional, default: grok-2-latest
```

> **Note:** All config keys are optional. Features that require a missing key are gracefully disabled (no crash).

---

## EditorLayout Props

| Prop | Type | Default | Description |
|---|---|---|---|
| `config` | `SabiCanvasConfig` | , | Runtime API keys (see above) |
| `isBlank` | `boolean` | `false` | Start with a blank canvas |
| `templateId` | `string` | , | Open a template by its id (or slug, on the Sabi Canvas API), fetched from the template source |
| `projectId` | `string` | , | Backend design ID. When set, auto-save calls `onSave` instead of writing to localStorage |
| `initialProject` | `Project` | , | Pre-loaded design data to hydrate the editor (e.g. fetched from your API on open) |
| `onSave` | `(project: Project) => Promise<void>` | , | Called on every auto-save. Receives the full project object. Use to PATCH your backend |
| `externalProjects` | `Project[]` | , | External projects list for the sidebar Projects panel. When provided, replaces localStorage. Pass `[]` while loading |
| `isLoadingProjects` | `boolean` | `false` | Show a loading spinner in the Projects panel while fetching |
| `onDeleteProject` | `(id: string) => Promise<void> \| void` | , | Called when the user confirms deletion from the Projects panel. Remove the item from `externalProjects` in your handler |
| `onRefreshProjects` | `() => void` | , | Called on Projects panel mount and when the user clicks the refresh button |
| `onSelectProject` | `(project: Project) => void` | , | When provided, clicking a project calls this instead of loading it into the current canvas. Use to navigate to another design |
| `hideTitle` | `boolean` | `false` | Hide the project title in the app bar |
| `config.uploadImageFile` | `(file, options?) => Promise<{ src; width?; height?; }>` | , | Optional host upload adapter. Use your own backend/cloud provider and return a hosted image URL |
| `config.previewImageUrl` | `(src) => string` | 600px copy for Cloudinary images | Optional. Builds the address for the small previews in the Uploads panels. Adding an upload to the canvas always uses its original address. Pass `(src) => src` to always show the original |
| `config.uploadFontFile` | `(file) => Promise<{ src; publicId?; }>` | , | Optional host font upload adapter. Return a hosted URL and optional backend file id |
| `config.deleteFontFile` | `({ src?, publicId? }) => Promise<void>` | , | Optional host font delete adapter. Called when a custom font is deleted |
| `config.listRecentUploads` | `({ limit? }) => Promise<Array<{ src; width?; height?; ... }>>` | , | Optional adapter to load Upload panel history from your backend |
| `config.deleteRecentUpload` | `(upload) => Promise<void>` | , | Optional adapter used by the drawer Uploads panel to delete a backend upload by metadata (e.g. publicId/resourceType) |
| `config.disableRecentUploadsLocalStorage` | `boolean` | `false` | Disable localStorage for recent uploads and keep the list memory-only |
| `config.disableCustomFontsLocalStorage` | `boolean` | `false` | Disable localStorage for custom fonts state in sabi_canvas |
| `config.disableRecentFontsLocalStorage` | `boolean` | `false` | Disable localStorage for recent font picks in FontFamilyPicker |
| `config.colorSwatches` | `string[]` | built-in palette | Swatches in every colour picker (any CSS colour, including `rgba(…)`). The picker shows two rows of 8: colours already used in the design first, then these |
| `config.thumbnail` | `{ maxSide?; quality?; mimeType? }` | `{ maxSide: 600, quality: 0.7, mimeType: 'image/webp' }` | The thumbnail saved with a project on every auto-save and shown on project and template cards. `maxSide` is the longest side in pixels (never larger than the design), `quality` is 0–1 for WebP/JPEG, `mimeType` is `'image/webp'` (smallest, about 10 KB for a typical 600px design; browsers that can't write WebP, such as Safari, save JPEG), `'image/jpeg'` or `'image/png'` (much larger). Keep it small: every card in a gallery downloads one |
| `config.sabiCanvasApiKey` | `string` | , | Optional Sabi Canvas API key. Paid templates your plan includes open too. See [Templates](#templates) |
| `config.templates.source` | `TemplateSource` | Sabi Canvas API | Where the Templates panel and `templateId` get templates, filters and designs. See [Templates](#templates) |
| `config.templates.panel` | `ComponentType<{ onClose }>` | , | Replaces the Templates panel with your own component |
| `config.templates.pageSize` | `number` | `20` | Templates per request |
| `config.templates.onLockedTemplate` | `(template, error) => void` | , | Called when a locked template (`hasAccess: false`) is refused, e.g. to offer an upgrade. Without it, a dialog says which plan it needs |
| `config.templates.onTemplateApplied` | `(design) => void` | , | Called after a template is applied to the canvas |
| `saveAction` | `AppBarSaveAction` | , | Optional custom action button rendered in the app bar before the Download button. Useful for "Save", "Publish", or any app-specific primary action. See below. |
| `customerMode` | `boolean` | `false` | Print on demand: a customer designs on a product. Open a design made with `createMockupProject`; the product picture and print area stay locked, new items land inside the print area, and the mockup controls, page management and side menu are hidden. See [Print on demand](#print-on-demand) |
| `hideDownload` | `boolean` | `false` | Hides the Download button, e.g. when designs are only sold printed |
| `touchSelection` | `TouchSelectionOptions` | all on | Selecting several items on phones, where one finger moves the view. `pressAndHold`: press and hold an empty spot, then drag, to draw a selection box (a quick drag still moves the view, and the hold no longer opens the menu there). `holdMs`: how long to hold (default 400). `selectMore`: a "Select more" button over the selection, so each tap adds or removes an item, with an "N selected · Done" chip. `showTip`: a one-time tip about press and hold once there are two or more items |
| `customTools` | `EditorCustomTool[]` | , | Your own buttons in the side toolbar (the bottom bar on phones), each opening your own panel. See [Your own toolbar tools](#your-own-toolbar-tools) |
| `sidePanels` | `EditorSidePanel[]` | , | Your own panels docked beside the canvas (below it on phones), each with a button in the top bar, e.g. a chat with your AI. See [Your own AI assistant](#your-own-ai-assistant) |
| `selectionTools` | `EditorSelectionTool[]` | , | Your own buttons in the toolbar that floats by the selected items, each opening your own content there, e.g. a prompt that asks your AI to change just those items. See [A prompt by the selected items](#3-a-prompt-by-the-selected-items) |
| `appBarEnd` | `ReactNode` | , | Anything of yours in the top bar, just before `saveAction` and Download, e.g. a button of your own |
| `hideTools` | `string[]` | , | Toolbar tools to leave out, by id: `templates`, `elements`, `text`, `photos`, `upload`, `background`, `layers`, `resize`, or yours |
| `appBarStart` | `ReactNode` | , | Your own content at the very start of the top bar, before the menu button and the title, e.g. a back arrow out of an editor opened as a full-screen dialog |
| `downloadButton` | `DownloadButtonOptions` | , | How Download looks and where it goes on phones: `variant` (default filled, or outlined when your `saveAction` is the filled button, so only one stands out), `label` (default "Download"), `phone`: `'menu'` (in the "⋯" menu, the default) or `'bar'` |
| `warnOnTabClose` | `'unsaved' \| 'edited' \| false` | `'unsaved'` | The browser's "Leave site?" warning on closing or reloading the tab when work would be lost. See [Leaving the editor](#leaving-the-editor) |
| `hideMenu` | `boolean` | `false` | Hides the menu button (☰) and its side drawer (projects, uploads, help…), e.g. when your app lists designs itself. Put your own way out in `appBarStart`, such as a back arrow that checks `editorRef.current.saveState()` first |
| `hideMockupToggle` | `boolean` | `false` | Hides "Enable Mockup" (setting up a product picture and print area), e.g. for customers who only design. Customer mode never shows it |
| `appBarCenter` | `ReactNode` | , | Your own content in the middle of the top bar, e.g. a product's colour and size picker. Swap the product picture with `editorRef.current.replaceMockupPicture(pageId, src)`; the design and undo history stay |
| `mobileToolPanelHeight` | `string` | `'85dvh'` | Height of the tool panel sheet on phones and tablets, as any CSS length (`'90dvh'`, `'600px'`) |
| `editorRef` | `Ref<EditorApi>` | , | Receives `{ snapshot, exportPages, replaceMockup, saveState, markSaved }` once the editor mounts, to save or export from outside the editor, and to ask before leaving only when it would lose changes. See [Leaving the editor](#leaving-the-editor) |
| `enableJsonDevTools` | `boolean` | `false` | Adds dev tools to the app bar: export/import the active page as JSON, and import a Polotno design into the open project (it replaces a single empty page, otherwise its pages are added after the existing ones) |
| `className` | `string` | , | Extra CSS class on the root element |

---

## Templates

The Templates panel lists the **Sabi Canvas templates** by default, free and paid. Listing, filters and free designs are
public: there's no key, account or environment variable to set. Paid templates show with a lock (and the plan, e.g.
`Pro`); picking one asks the API, which refuses it unless your key's plan includes it. The API is documented at
[sabicanvas.sabiflow.shop/developers](https://sabicanvas.sabiflow.shop/developers).

### Paid templates: add your Sabi Canvas API key

Make a key in your account on [sabicanvas.sabiflow.shop](https://sabicanvas.sabiflow.shop) (Account → API) and pass it as
`sabiCanvasApiKey`. Nothing else changes: the editor keeps using the Sabi Canvas API, and the designs your plan includes
open. Upgrade your plan and the same key opens more templates straight away.

```tsx
<EditorLayout config={{ sabiCanvasApiKey: import.meta.env.VITE_SABI_CANVAS_API_KEY }} />
```

The key is sent from the browser in the `x-api-key` header, so anyone using your app can see it, and requests made with
it count toward your monthly limit. It can only read templates; revoke it in your account if it's misused. A key that
isn't valid stops the panel loading, and the panel shows the API's reason.

Nothing in the panel is hardcoded. It shows what the template source returns:

- **Search** goes to the source as `search`.
- **Filters** come from the source's `filters()` reply. Every group, and the sort orders, are under the Filters button;
  the first single-choice group (categories, on the Sabi Canvas API) is also offered as chips. Each option can carry a
  live `count`. No group is ever hidden: the panel also asks for the filters with nothing chosen, and keeps every group
  and option from that full set on screen, even when the current choices leave them finding nothing (count 0).
- **Page size** is chosen to start with: the panel opens filtered to the page's size (it counts on the Filters button) and
  follows the page if it's resized, until someone picks another size or "Any size". Not in customer mode, where
  templates are scaled into the print area. Sources opt in with `pageSizeFilter`.
- **Paging** follows the source's `hasMore`; the next page loads as the list scrolls.

Picking a template replaces what's on the active page with the design's first page, including its size and background
(undo brings the old objects back), and adds any further pages after it. In customer mode with a print area, the design is scaled into the print area instead.

### The default source

```tsx
import { EditorLayout, createSabiCanvasTemplateSource } from 'sabi-canvas';

// Nothing to configure: this is what the editor uses already.
<EditorLayout isBlank />

// Only to show another Canvas Pro business's templates instead:
const source = createSabiCanvasTemplateSource({
  baseUrl: 'https://api.sabiflow.com/api/canvas-pro/api/v1/<business-slug>',
  apiKey: 'cpk_...', // optional, a key from that business's website
});

<EditorLayout config={{ templates: { source } }} />
```

### Your own templates API

Implement `TemplateSource` and pass it as `config.templates.source`. The filters your backend returns are the filters
the panel shows; whatever is chosen comes back to `list()` and `filters()` as `state.filters`, keyed by group `key`.

```tsx
import type { TemplateSource } from 'sabi-canvas';

const myTemplates: TemplateSource = {
  // Names this source in the editor's cache. Make it unique per set of templates.
  id: `my-api:${workspaceId}`,

  async list({ page, limit, search, filters, sort }, { signal } = {}) {
    const params = new URLSearchParams({ page: String(page), limit: String(limit), search });
    Object.entries(filters).forEach(([key, values]) => values.length && params.set(key, values.join(',')));
    if (sort) params.set('sort', sort);
    const res = await fetch(`/api/templates?${params}`, { signal }).then((r) => r.json());
    return {
      items: res.data.map((t) => ({ id: t.id, name: t.name, thumbnail: t.thumb, width: t.w, height: t.h })),
      hasMore: res.page < res.totalPages,
      total: res.total,
    };
  },

  // Optional. Leave it out to offer search only.
  async filters({ search, filters }, { signal } = {}) {
    return fetch(`/api/templates/filters?...`, { signal }).then((r) => r.json());
    // → {
    //     groups: [
    //       { key: 'category', label: 'Categories', type: 'single', allLabel: 'All templates',
    //         options: [{ value: 'instagram', label: 'Instagram', count: 5 }] },
    //       { key: 'tags', label: 'Topics', type: 'multi', options: [{ value: 'promo', label: 'promo', count: 2 }] },
    //     ],
    //     sort: { default: 'popular', options: [{ value: 'popular', label: 'Most popular' }, { value: 'newest', label: 'Newest' }] },
    //   }
  },

  // Optional. Start the panel filtered to the page's size: the group key and the value for a size.
  pageSizeFilter: ({ width, height }) => ({ key: 'size', value: `${width}x${height}` }),

  // The design to apply, by the id from list() or the editor's templateId prop.
  async getDesign(id, { signal } = {}) {
    const t = await fetch(`/api/templates/${id}`, { signal }).then((r) => r.json());
    return {
      id: t.id, name: t.name, width: t.w, height: t.h,
      content: {
        // Each page: { size: { width, height }, objects: CanvasObject[], background?, name? }
        pages: t.pages,
        customFonts: t.customFonts, // optional, uploaded fonts the design uses
      },
    };
  },
};

<EditorLayout config={{ templates: { source: myTemplates } }} />
```

A template can be in several categories: give them all in `categories`, the main one first, and the main one again
in `category` for code that reads only one. The Sabi Canvas API fills both (older replies send only `category`, which
the default source turns into a one-item `categories`).

Templates you return with `hasAccess: false` show a lock (and `badge`, e.g. `Pro`). Picking one still calls
`getDesign`, so your backend decides. If it throws, `config.templates.onLockedTemplate(template, error)` is called, so you
can offer an upgrade or sign-in; without it, a dialog says which plan the template needs. Give your errors a numeric
`status` (as `SabiCanvasApiError` does) so a refusal (4xx) isn't mistaken for a network failure.

### Your own panel

Pass any component as `config.templates.panel`. It renders inside the editor, so the same hooks the built-in panel uses
are available:

```tsx
import {
  useTemplateList, useTemplateFilters, useTemplateDesignLoader, useApplyTemplate,
  type TemplatesPanelProps,
} from 'sabi-canvas';

function MyTemplatesPanel({ onClose }: TemplatesPanelProps) {
  const [state, setState] = useState({ search: '', filters: {} });
  const { data } = useTemplateList(state);        // TanStack infinite query over config.templates.source
  const { data: filters } = useTemplateFilters(state);
  const loadDesign = useTemplateDesignLoader();    // cached fetch of a design
  const applyTemplate = useApplyTemplate();        // puts a design on the canvas

  const pick = async (id: string) => {
    const result = applyTemplate(await loadDesign(id));
    if (result.success) onClose();
  };
  // ...render your own UI
}

<EditorLayout config={{ templates: { panel: MyTemplatesPanel } }} />
```

The panel and the hooks use TanStack Query. If your app has a `QueryClientProvider`, the editor uses its client;
otherwise `<EditorLayout>` provides its own.

---

## App Bar Custom Action (`saveAction`)

The `saveAction` prop lets you inject a custom button into the editor app bar , immediately before the Download button , without modifying the package. Use it for app-level actions like "Save", "Publish", or "Submit for Review".

### `AppBarSaveAction` type

```ts
interface AppBarSaveAction {
  /** Button label text. */
  label: string;
  /**
   * Called when the button is clicked, with the design as it is right now.
   * Return a promise to keep the button busy (spinner, further clicks ignored) until it settles.
   */
  onClick: (context: SaveActionContext) => void | Promise<void>;
  /** Optional icon element (e.g. a Lucide icon). Rendered before the label. */
  icon?: React.ReactNode;
  /** Show the label on phones too; by default phones show only the icon. */
  labelOnPhones?: boolean;
  /** Disable the button (e.g. while a save is in progress). */
  disabled?: boolean;
  /**
   * shadcn/ui button variant.
   * Default: 'outline'
   */
  variant?: 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link';
  /** Extra CSS class applied to the button. */
  className?: string;
}
```

```ts
interface SaveActionContext {
  /**
   * The design exactly as it is on screen, with a thumbnail captured now (sized by `config.thumbnail`, like
   * auto-save's). What auto-save would send next, even if it hasn't run yet. Saves nothing. `id` is empty for a
   * design that hasn't been saved; `thumbnail` is missing if the capture failed.
   */
  snapshot: () => Promise<Project>;
  /** Pictures of the pages: proofs and print files. See "Print on demand". */
  exportPages: (options?: ExportPagesOptions) => Promise<ExportedPage[]>;
}
```

### Example , publish what's on screen

Auto-save waits a moment after each change, so the last change may not be saved (or its thumbnail made) when the
button is clicked. Take a snapshot to show and publish exactly what's on screen:

```tsx
const saveAction: AppBarSaveAction = {
  label: 'Publish',
  // The button shows a spinner while the snapshot is taken
  onClick: async ({ snapshot }) => {
    const design = await snapshot();
    openPublishDialog({ thumbnail: design.thumbnail, pages: design.pages });
  },
};
```

### Example , dynamic Save / Publish button

```tsx
import { Save } from 'lucide-react';
import { EditorLayout } from 'sabi-canvas';
import type { AppBarSaveAction } from 'sabi-canvas';

function DesignEditor({ design, onPublish, onSave }) {
  const saveAction: AppBarSaveAction = {
    label: design.status === 'published' ? 'Save' : 'Publish',
    icon: <Save className="h-3.5 w-3.5" />,
    onClick: () => {
      if (design.status === 'published') {
        onSave();
      } else {
        onPublish();
      }
    },
  };

  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <EditorLayout
        projectId={design._id}
        initialProject={design.project}
        onSave={handleAutoSave}
        saveAction={saveAction}
      />
    </div>
  );
}
```

The button is also rendered in the mobile toolbar with the icon visible and the label hidden (screen-reader accessible via `sr-only`). No configuration required.

---

## Projects Panel , External Data

By default the Projects panel reads from **localStorage**. To replace it with a backend-driven list, pass `externalProjects`:

```tsx
<EditorLayout
  projectId={currentDesignId}
  externalProjects={designs}          // Project[] from your API
  isLoadingProjects={isLoading}
  onRefreshProjects={loadDesigns}     // called on panel mount / refresh button
  onDeleteProject={async (id) => {
    await api.deleteDesign(id);
    await loadDesigns();              // re-fetch or remove from local state
  }}
  onSelectProject={(project) => {
    // navigate to a different design without reloading the page
    openDesign(project.id);
  }}
  onSave={handleSave}
/>
```

When `externalProjects` is provided the panel **never touches localStorage**. When it is omitted the original localStorage behaviour is preserved , so package consumers who don't use a backend are unaffected.

---

## Backend-Powered Image Uploads (Optional)

sabi-canvas is platform-agnostic by default. To route image uploads through your own backend, provide `config.uploadImageFile`.

This adapter is used by:

- Upload panel device uploads
- Replace-image flow
- Drag-and-drop image uploads
- Background image uploads

### Adapter example

```tsx
import { EditorLayout } from 'sabi-canvas';
import axios from 'axios';

const editorConfig = {
  uploadImageFile: async (file: File, options?: { maxSize?: number }) => {
    const formData = new FormData();
    formData.append('file', file);

    // Optional hint to your backend image optimizer
    if (options?.maxSize) {
      formData.append('width', String(options.maxSize));
    }

    const { data } = await axios.post('/api/upload/image', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });

    return {
      src: data.secure_url ?? data.url,
      width: data.width,
      height: data.height,
    };
  },

  // Optional: load recent uploads from your backend
  listRecentUploads: async ({ limit } = {}) => {
    const { data } = await axios.get('/api/upload/recent', {
      params: { limit: limit ?? 50 },
    });
    return data;
  },

  // Optional: avoid localStorage for recent uploads
  disableRecentUploadsLocalStorage: true,
};

<EditorLayout isBlank config={editorConfig} />
```

Notes:

- If `uploadImageFile` is omitted, sabi-canvas keeps its legacy local fallback behavior.
- The Uploads panels show a 600px copy of each Cloudinary image (`res.cloudinary.com/.../image/upload/...`), so a grid of print-size uploads stays light. Other addresses are shown as they are. Set `config.previewImageUrl` to change this.
- The package does not assume Axios, Fetch, Cloudinary, NestJS, or any specific backend.
- Your backend should optimize uploaded images for canvas performance (for example width cap + good-quality compression).

---

## Backend / Cloud Save Integration

`sabi-canvas` supports saving to a backend API instead of (or in addition to) localStorage. Use the `projectId`, `initialProject`, and `onSave` props together.

### How it works

- **`projectId`** , tells the editor which backend record to update. When set, auto-save routes through `onSave` rather than localStorage.
- **`initialProject`** , hydrates the editor with existing design data fetched from your API before opening.
- **`onSave`** , called after each debounced change (1.5 s). Receives a `Project` object containing `pages`, `thumbnail`, `canvasSize`, `activePageId`, `customFonts`, and `isMockupEnabled`.

> **Important**: `onSave` is only called once `projectId` is a non-null string. If `projectId` is not yet set (e.g. while the backend record is being created), auto-save is suppressed to prevent writes with no valid target.

### Example

```tsx
import { useState, useEffect } from 'react';
import { EditorLayout } from 'sabi-canvas';
import type { Project } from 'sabi-canvas';

function DesignEditor({ designId }: { designId: string }) {
  const [initialProject, setInitialProject] = useState<Project | undefined>();

  // 1. Fetch existing design data on mount
  useEffect(() => {
    fetch(`/api/canvas/designs/${designId}`)
      .then((r) => r.json())
      .then((data) => setInitialProject(data)); // map to Project shape if needed
  }, [designId]);

  // 2. Handle auto-save , called every ~1.5 s after a change
  const handleSave = async (project: Project) => {
    await fetch(`/api/canvas/designs/${designId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title:          project.title,
        thumbnail:      project.thumbnail,
        canvasSize:     project.canvasSize,
        pages:          project.pages,
        activePageId:   project.activePageId,
        customFonts:    project.customFonts,
        isMockupEnabled: project.isMockupEnabled,
      }),
    });
  };

  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <EditorLayout
        config={editorConfig}
        projectId={designId}
        initialProject={initialProject}
        onSave={handleSave}
      />
    </div>
  );
}
```

### Opening a template with a backend record

When you want to open a template and immediately persist it to your backend, create the backend record first, then pass both `projectId` and `templateId` (an id from your template source; the Sabi Canvas API also takes the template's slug):

```tsx
// 1. Create the backend record (empty pages at this point)
const design = await fetch('/api/canvas/designs', { method: 'POST', ... }).then(r => r.json());

// 2. Open editor with both props , the template's design is fetched and loaded,
//    and auto-save writes to the correct backend record from the first save onward.
<EditorLayout
  config={editorConfig}
  projectId={design._id}
  templateId="house-for-sale"
  onSave={handleSave}
/>
```

> **NestJS / class-transformer note**: If your backend uses `ValidationPipe` with `enableImplicitConversion: true`, the `pages` array elements (plain objects) can be coerced to `[]` by class-transformer's implicit `Array.from()` conversion. Override this in your controller by reading `pages` and `customFonts` directly from `req.body` before the DTO is used:
> ```ts
> if (Array.isArray(req.body?.pages)) dto.pages = req.body.pages;
> if (Array.isArray(req.body?.customFonts)) dto.customFonts = req.body.customFonts;
> ```

### `Project` type reference

```ts
interface Project {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  thumbnail?: string;         // base64 JPEG data URL
  pages: ProjectPage[];
  activePageId: string;
  canvasSize: { width: number; height: number };
  customFonts?: CustomFont[];
  isMockupEnabled?: boolean;
}

interface ProjectPage {
  id: string;
  name: string;
  order: number;
  size?: { width: number; height: number };
  objects: CanvasObject[];
  selectedIds: string[];
  background?: Background;
}
```

---

## Exported API

```ts
// Layout component
import { EditorLayout } from 'sabi-canvas';

// Config provider (app-level setup)
import { SabiCanvasProvider, useSabiCanvasConfig, getSabiCanvasConfig } from 'sabi-canvas';
import type { SabiCanvasConfig, SabiCanvasAIConfig } from 'sabi-canvas';

// App bar and editor API
import type { AppBarSaveAction, SaveActionContext, EditorApi, EditorSaveState, ExportPagesOptions, ExportedPage } from 'sabi-canvas';

// Your own AI assistant (servers: import { designTools } from 'sabi-canvas/agent-tools')
import { useDesignAgent, designTools, PromptField } from 'sabi-canvas';
import type { DesignAgent, DesignCheckpoint, DesignToolResult, EditorSidePanel } from 'sabi-canvas';

// Print on demand
import {
  createMockupProject, replaceMockupPicture, analyzePrintDesign, printPixels,
  customerObjects, printAreaOf, renderStageArea,
} from 'sabi-canvas';
import type { MockupSide, PrintIssue, PrintSpec } from 'sabi-canvas';

// Individual panels (for custom layouts)
import {
  BackgroundPanel, ElementsPanel, LayersPanel,
  MyFontsPanel, PhotosPanel, ProjectsPanel,
  ResizePanel, TemplatesPanel,
} from 'sabi-canvas';

// Contexts & hooks
import {
  EditorProvider, useEditor,
  CanvasObjectsProvider, useCanvasObjects,
  CustomFontsProvider, useCustomFonts,
} from 'sabi-canvas';

// Templates
import {
  createSabiCanvasTemplateSource, getDefaultTemplateSource, SABI_CANVAS_TEMPLATES_URL, SabiCanvasApiError,
  useTemplateSource, useTemplateList, useTemplateFilters, useTemplateDesignLoader, useApplyTemplate,
} from 'sabi-canvas';
import type {
  TemplateSource, TemplateSummary, TemplateDesign, TemplateFilters, TemplateFilterGroup,
  TemplateFilterState, TemplatesPanelProps, SabiCanvasTemplatesConfig,
} from 'sabi-canvas';
```

> **Removed in 0.4:** `DESIGN_TEMPLATES`, `TEMPLATE_CATEGORIES`, and the `DesignTemplate` / `TemplateCategory` /
> `TemplateCategoryItem` types. Templates now come from a template source; use `useTemplateList` and
> `useTemplateFilters` to list them in your own pages.

---

## Leaving the editor

Ask "Leave the editor?" only when leaving would lose something. `editorRef.current.saveState()` returns:

| Field | Meaning |
|---|---|
| `edited` | Something was changed since the design was opened (or since `markSaved()`) |
| `unsaved` | Changes `onSave` hasn't saved yet: waiting, being saved, or a save that failed. False again once a save of the latest design succeeds |
| `saving` | An auto-save is waiting or under way, e.g. to say "still being saved" |

Changes count from the user's first touch, click or key press after a design opens, so what the editor does by itself while opening (laying out text once fonts load, reading picture sizes, its own first save) never counts.

```tsx
const api = useRef<EditorApi>(null);

const leave = () => {
  const state = api.current?.saveState();
  // With auto-save (onSave): `unsaved`. Saved only by your own button: `edited`
  if (state?.unsaved) setConfirmLeave(true);
  else close();
};

<EditorLayout editorRef={api} onSave={saveToServer} />;
```

When your own button saves the design and the editor stays open, call `api.current.markSaved()` so later checks start from there.

Closing or reloading the browser tab shows the browser's own "Leave site?" warning when work would be lost (`warnOnTabClose`: `'unsaved'` by default, `'edited'` for designs saved only by your own button, or `false`). Leaving the editor any other way (another page, another design) saves what's waiting at once instead of dropping it.

---

## Your own toolbar tools

Add buttons to the editor's side toolbar (the bottom bar on phones), each opening a panel you write. The panel is rendered inside the editor, so the editor's hooks work in it: add objects with `useCanvasObjects`, place a design with `useApplyTemplate` (which, while a customer designs on a product, fits it inside the print area).

```tsx
import { EditorLayout, useApplyTemplate, type EditorCustomTool } from 'sabi-canvas';
import { FolderOpen } from 'lucide-react';

function SavedDesignsPanel({ onClose }: { onClose: () => void }) {
  const apply = useApplyTemplate();
  const pick = (design) => { apply(design); onClose(); };
  return <MyDesignList onPick={pick} />;
}

// Made once (a constant or useMemo), so the panel keeps its state
const tools: EditorCustomTool[] = [
  {
    id: 'saved-designs',
    label: 'My projects',
    icon: <FolderOpen className="h-5 w-5" />,
    panel: SavedDesignsPanel,
    placement: { after: 'templates' }, // or 'start', 'end' (default), { before: 'text' }
    showIn: 'all', // or 'editor', or 'customer' (only while a customer designs on a product)
  },
];

<EditorLayout customTools={tools} hideTools={['resize']} />;
```

`useApplyTemplate()` returns `apply(design, { asNewPages })`: by default the design's first page replaces the active page (its other pages are added after it); `asNewPages: true` adds every page after the active one instead, so nothing is lost. While a customer designs on a product it's always added inside the print area.

`title` sets the panel's heading (default: `label`). A tool with the id of a built-in one, or one listed in `hideTools`, isn't shown.

---

## Your own AI assistant

Bring your own AI into the editor: your button in the top bar, your chat beside the canvas, your model on your server. No API key goes in the browser. The package gives your AI hands: seven tools that read the open design, look at it as a picture, and change it.

There are two halves:

- **The tool list** (names, descriptions, JSON Schemas) is plain data. Your server imports it from `sabi-canvas/agent-tools`, which has no React or browser code, and hands it to your model.
- **The work** happens in the open editor: `useDesignAgent().run(name, input)` carries out what the model asked and returns what happened.

### 1. The button and the panel

```tsx
import { EditorLayout, type EditorSidePanel } from 'sabi-canvas';
import { Sparkles } from 'lucide-react';

// Made once (a constant or useMemo), so the chat keeps its state
const sidePanels: EditorSidePanel[] = [
  {
    id: 'ai',
    label: 'Design with AI',
    icon: <Sparkles className="h-4 w-4" />,
    panel: DesignChat,
    defaultOpen: 'wide', // open from the start where it fits beside the canvas
  },
];

<EditorLayout sidePanels={sidePanels} />;
```

The canvas shrinks to make room, so people watch the design change as they chat. On phones the panel sits below the canvas.

| `EditorSidePanel` | Default | |
|---|---|---|
| `id`, `label`, `icon` | , | The button and the panel's heading |
| `panel` | , | Your component. Gets `onClose`. Every editor hook works in it, and it stays mounted while closed |
| `title` | `label` | The heading. `null` leaves the whole header to you |
| `button` | `{ variant: 'outline' }` | `{ variant, labelOnPhones, className }`, or `false` for none |
| `renderButton` | , | `({ isOpen, toggle }) => ReactNode`: draws your own button instead |
| `width`, `phoneHeight` | `380`, `'58dvh'` | Its size beside the canvas, and below it on phones |
| `defaultOpen` | `false` | `true`, or `'wide'` for wide screens only |
| `showIn` | `'all'` | `'editor'`, or `'customer'` (only while a customer designs on a product) |

Open or close it from anywhere with `editorRef.current.openSidePanel('ai')` and `openSidePanel(null)`.

### 2. The chat

Your server asks the model. Whenever the model wants a tool, the browser runs it and sends the result back, until the model is done. This one uses Claude; any model with tool calling works the same way.

```tsx
import { useRef, useState } from 'react';
import { useDesignAgent, type DesignCheckpoint } from 'sabi-canvas';

function DesignChat() {
  const agent = useDesignAgent();
  const [reply, setReply] = useState('');
  const messages = useRef<any[]>([]);
  const before = useRef<DesignCheckpoint | null>(null);

  async function send(text: string) {
    before.current = agent.checkpoint(); // for "Undo" on the whole reply
    messages.current.push({ role: 'user', content: text });
    for (let step = 0; step < 12; step += 1) {
      const answer = await fetch('/api/design-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: messages.current }),
      }).then((response) => response.json());
      messages.current.push({ role: 'assistant', content: answer.content });

      const results = [];
      for (const part of answer.content) {
        if (part.type === 'text') setReply(part.text);
        if (part.type !== 'tool_use') continue;
        const { image, ...result } = await agent.run(part.name, part.input);
        results.push({
          type: 'tool_result',
          tool_use_id: part.id,
          content: [
            { type: 'text', text: JSON.stringify(result) },
            // Send pictures as pictures, so the model sees them
            ...(image ? [{ type: 'image', source: { type: 'base64', media_type: image.mimeType, data: image.data } }] : []),
          ],
        });
      }
      if (!results.length) return;
      messages.current.push({ role: 'user', content: results });
    }
  }

  return <MyChat reply={reply} onSend={send} onUndo={() => before.current && agent.restore(before.current)} />;
}
```

```ts
// Your server
import Anthropic from '@anthropic-ai/sdk';
import { designTools } from 'sabi-canvas/agent-tools';

const claude = new Anthropic(); // reads ANTHROPIC_API_KEY

export async function designChat(messages) {
  return claude.messages.create({
    model: 'claude-opus-5-6',
    max_tokens: 9000, // a whole page of items is a long answer
    system: 'You are a graphic designer working in the design the person has open. …',
    tools: designTools.map(({ name, description, parameters }) => ({ name, description, input_schema: parameters })),
    messages,
  });
}
```

### 3. A prompt by the selected items

Clicking something on the canvas brings up a small toolbar beside it. Put your AI there too, so people can pick an item (or several) and say what to change about just that:

```tsx
import { EditorLayout, PromptField, type CanvasObject, type EditorSelectionTool } from 'sabi-canvas';
import { Sparkles } from 'lucide-react';

function AskAi({ items, onClose }: { items: CanvasObject[]; onClose: () => void }) {
  const chat = useMyChat(); // your chat's state, kept above <EditorLayout> so a reply carries on when this closes
  return (
    <PromptField
      busy={chat.busy}
      status={chat.status} // e.g. "Changing the colours…"
      onStop={chat.stop}
      onSend={(text) => chat.send(`${text}\n\n(Only these items: ${items.map((item) => item.id).join(', ')})`)}
      suggestions={items[0]?.type === 'text' ? ['Make it shorter', 'Make it stand out'] : ['Use my brand colours']}
      toolbar={<MyModelMenu />} // optional, at the bottom left of the field
    >
      {chat.answer && <p className="px-1 text-sm">{chat.answer}</p>}
    </PromptField>
  );
}

// Made once (a constant or useMemo)
const selectionTools: EditorSelectionTool[] = [
  { id: 'ask-ai', label: 'Ask AI', icon: <Sparkles className="h-4 w-4" />, panel: AskAi },
];

<EditorLayout selectionTools={selectionTools} sidePanels={sidePanels} />;
```

The item ids are the ones the design tools use, so your AI can change them straight away.

| `EditorSelectionTool` | Default | |
|---|---|---|
| `id`, `label`, `icon` | , | The button. The label is its tooltip |
| `panel` | , | Your component. Gets `items` (the selected items, up to date) and `onClose`. Every editor hook works in it. It opens where it doesn't cover those items if there's room, and closes (unmounting) when something else is selected |
| `showLabel` | `false` | Writes the label beside the icon |
| `width` | `340` | How wide it opens, in pixels. Never wider than the screen |
| `showFor` | all items | `(items) => boolean`, e.g. `(items) => items.every((item) => item.type === 'image')` |
| `placement` | `'start'` | `'end'` puts the button before Delete |
| `showIn` | `'all'` | `'editor'`, or `'customer'` (only while a customer designs on a product) |

If your AI covers wording too, leave out the built-in AI Write button with `config.ai.hideWriteButton`.

It isn't only for AI: any button of yours for the selected items fits here. `PromptField` is the ready-made text field: Enter sends, Shift+Enter starts a new line, and on phones the keyboard only opens when the field is tapped. `children` go above it, `toolbar` inside it. Clicking one of its `suggestions` puts it in the field, so people can adjust it before sending; `sendSuggestions` sends it at once instead.

Prefer to run the loop on your server? Send each tool call to the browser (over your stream or a socket), call `agent.run` there, and post the result back.

### The tools

| Tool | What it does |
|---|---|
| `read_design` | The pages, and every item on one: ids, positions, words, fonts, colours. Also what the person has selected |
| `look_at_design` | A page as a picture (`image`), for models that can see |
| `change_design` | Everything on one page in one go: background, size, items to add, change or remove, colours and fonts to swap |
| `change_pages` | Add, copy, remove, rename or open a page |
| `find_templates`, `use_template` | Ready-made designs from your [template source](#templates), with a numbered picture of them |
| `find_pictures` | Photos, illustrations and icons, from the sources in `config` |

Items are described simply: page pixels from the top left, rotation around the item's own middle, one `color`. The editor does the hard part: it loads fonts and pictures first, crops pictures to their box instead of stretching them (a tall photo keeps its upper part so heads stay in, `focus` keeps another part, `fit: "contain"` keeps a logo whole), takes a picture's background out (`cutout`), shrinks words that don't fit, makes a headline as big as its box with `fillBox`, and reports `problems` it can see (off the page, too small, hard to read, overlapping, or a new page with a large empty part) for the model to fix.

Good to know:

- `run` never throws. A refusal comes back as `{ ok: false, error }`, written for the model.
- `cutout: true` on a picture leaves only the person or thing. A plain background (a logo or product on white) is taken out in the browser, free; anything else goes to your background remover, the same `proxy` `/remove-background` endpoint or Cloudinary settings as the editor's own button. Without one, only plain backgrounds can be taken out and the model is told so. Removers usually charge per picture, so make your endpoint give the same result for a picture it has seen before.
- Let your AI see its work: call `look_at_design` yourself after each successful `change_design` and send the picture along with that answer, instead of hoping the model asks for it. A model is also too kind to its own design, so a second call that gets only the picture and the request, and lists what's wrong (a head cut off, words nobody can read, the wrong photo), catches far more. A small, cheap model does this well.
- Calls run one at a time. Each change is one undo step on its page, and auto-saves like the person's own.
- `checkpoint()` and `restore()` take back a whole reply. The checkpoint lives in memory, so it lasts while the editor is open.
- While a customer designs on a product, the AI can only touch what they added, inside the print area.
- Properties that are `null` count as not given, for models that send every property.
- The tool list is about 2,500 tokens. If your provider has a strict schema mode, leave it off: it makes the model write out every optional property.
- Outside the panel, use `editorRef.current.agent`: the same object, e.g. to fill in a design from your own code without any AI.

### Designing with nobody there

The same tools can make designs in the background, for a scheduled post or a picture per product. Put `<EditorLayout>` on a page of your app that shows nothing else, open that page in a headless browser on your server (Playwright, Puppeteer), and hand it over on `window`:

```tsx
const editor = useRef<EditorApi>(null);
useEffect(() => {
  window.design = {
    run: (name, input) => editor.current!.agent.run(name, input), // what your model asks for
    finish: async () => ({
      project: await editor.current!.snapshot(), // save it, so people can open it in the editor
      pages: await editor.current!.exportPages({ preview: { mimeType: 'image/jpeg', maxSide: 1350 } }),
    }),
  };
}, []);

return <EditorLayout editorRef={editor} initialProject={project} onSave={async () => {}} config={config} />;
```

Nobody sees the result before it goes out, so have the model look at each page (`look_at_design`) and fix it before you call `finish`, and let that browser load public addresses only: a design can name any picture URL. `finish` returns blobs; turn them into base64 to pass them out of the browser.

---

## Print on demand

Customers design the product they buy (a T-shirt, a mug), the way Printful's and Customily's designers work: each **side** of the product (front, back, sleeve…) is a page holding the product's picture and a **print area**, both locked. The customer designs inside the print area; anything crossing its edge is cut, on screen and in the print file.

```tsx
import { EditorLayout, createMockupProject, analyzePrintDesign, printPixels } from 'sabi-canvas';
import type { EditorApi } from 'sabi-canvas';

const project = createMockupProject({
  title: 'Team shirt',
  sides: [
    {
      id: 'front',
      name: 'Front',
      picture: { src: 'https://…/tee-front.jpg', width: 1600, height: 1600 },
      // Fractions (0–1) of the picture: where the design goes
      printArea: { x: 0.3, y: 0.22, width: 0.4, height: 0.5 },
    },
    { id: 'back', name: 'Back', picture: { src: 'https://…/tee-back.jpg', width: 1600, height: 1600 }, printArea: { x: 0.3, y: 0.18, width: 0.4, height: 0.5 } },
  ],
});

<EditorLayout
  customerMode
  hideDownload
  initialProject={project}
  onSave={async (latest) => keepDraft(latest)}
  saveAction={{
    label: 'Review design',
    variant: 'default',
    onClick: async ({ snapshot, exportPages }) => {
      // A 1600px proof of each side, product picture included
      const pages = await exportPages({ preview: { maxSide: 1600, mimeType: 'image/jpeg', quality: 0.9 } });
      const design = await snapshot();
      // Empty sides, pictures too small for their printed size, items cut off by the print area
      const issues = analyzePrintDesign(design.pages, { front: { widthInches: 10, heightInches: 12.5 } });
      showProof(pages, issues);
    },
  }}
/>;
```

**Print files.** `exportPages({ printFile })` draws only what the customer added, inside the print area, on a transparent background, at the pixel size you return per page. Text and shapes are redrawn sharp at any size; pictures print at up to their own resolution (upload them at full size with `config.uploadImageFile`). Files are limited to `maxPixels` (16.7 million by default, what iPhones can draw) and made smaller beyond that.

```ts
const api = useRef<EditorApi>(null);
// <EditorLayout editorRef={api} … />
const files = await api.current!.exportPages({
  pageIds: ['front'],
  printFile: () => printPixels(25, 31.25, 'cm', 150), // 1476 × 1845 px
});
// files[0].printFile is a PNG Blob
```

The editor can also be mounted off screen (give its container a real width and height) just to make print files from a saved design.

**Realistic previews.** Proofs look printed on the product, the way Photoshop mockup templates and Printful's or Printify's mockups do it. Everything is read from the plain product picture, so nothing else needs uploading:

- **Light and texture**: the picture's shadows darken the design (multiply) and its highlights lighten it (screen), so folds, shine and the fabric's weave show through. It works on white, coloured and black products, and white artwork stays visible.
- **Folds**: a smoothed map of the picture's light moves the design's pixels (a displacement map), so the design bends with creases.
- **Shape**: `roundness` narrows the design towards its sides (mugs, bottles); `curveTop` and `curveBottom` bend its edges (pouches, caps).

While the customer edits, only the light and texture show, live, so the design stays exactly where its handles are. `exportPages({ preview })` gives the full look; pass `preview: { realistic: false }` for a flat proof. Print files are never affected. Set it per side:

```ts
createMockupProject({
  sides: [{
    id: 'front', name: 'Front', picture, printArea,
    // All optional. Defaults: shading 1, folds 0.5, flat
    realism: { shading: 1, folds: 0.5, roundness: 0.75, curveTop: 0.2, curveBottom: 0.3 },
  }],
});
```

Outside the editor, `composeRealisticMockup({ base, design, area, realism })` puts any design canvas on any product canvas the same way. Pictures must allow reading from other sites (Cloudinary does); a picture that doesn't is shown flat.

| Export | What it does |
|---|---|
| `createMockupProject({ sides, title?, pageSize?, printAreaColor? })` | A new design on a product, one page per side (page id = side id). A side without `picture` is a plain page in the print's shape (`printAspect`) |
| `replaceMockupPicture(project, pageId, src, printArea?, realism?)` | Swaps a side's product picture in a saved design (e.g. another colour), optionally with that picture's own print area and the side's current `realism`; the customer's items move and scale with the print area. In an open editor use `editorRef.current.replaceMockup(pageId, { src, printArea, realism })`, which keeps the undo history too |
| `withMockup(objects, pageSize, { src?, printArea?, realism? })` | The same for one page's objects |
| `pageBackgroundItem(background, box, natural?)`, `fitPageInArea(size, area)`, `coverCrop(natural, box, at?)` | Low level: a page's colour, gradient or picture as an item behind a design, where a fitted page lands, and the crop that makes a picture cover a box. `useApplyTemplate` uses them in customer mode, so a template keeps its background on a product |
| `placeDesignOnProduct(project, pages)` | Puts an existing design (e.g. one made from a template in the free editor) on a product design from `createMockupProject`: page 1 on the first side, page 2 on the second…, each fitted inside the print area and centred. A page's colour, gradient or picture comes as an item behind the design; a plain white page doesn't. Async (it reads background pictures' sizes) |
| `isBlankBackground(background)` | Whether a page background prints as nothing (none, see-through or plain white). Handy with `exportPages({ preview: { transparent: true } })` for a picture of a page without its white background |
| `composeRealisticMockup({ base, design, area, realism? })` | A product canvas with a design canvas on it, lit by the picture, bent by its folds and shaped (`MockupRealism`). Returns a new canvas |
| `readMockupLight(imageData)`, `readPictureLight(src, region)`, `mockupLightOverlays(light)` | Low level: the light read from a picture, and the see-through shadow and highlight pictures the editor draws over a design |
| `resolveMockupRealism(realism)`, `DEFAULT_MOCKUP_REALISM` | Settings with every field filled in and in range |
| `analyzePrintDesign(pages, specs, { minDpi?, goodDpi?, tolerance? })` | Preflight: `empty`, `blurry` (< 100 DPI), `soft` (< 150 DPI), `cut-off`, `outside` |
| `printPixels(width, height, unit, dpi)` | A print size in pixels (`unit`: `'cm'`, `'in'` or `'mm'`) |
| `customerObjects(page)`, `printAreaOf(page)` | The customer's items on a page, and its print area |
| `renderStageArea(stage, options)` | Low level: draws part of a Konva stage at any resolution (what `exportPages` uses) |

In customer mode a design's own objects carry `objectRole: 'customer'`; the product picture and print area carry `objectRole: 'mockup'`. The print area keeps the side's `realism`. The customer's design is drawn on a Konva layer of its own, above the product, so the picture's light falls on the design alone.

---

## Importing Polotno designs

With `enableJsonDevTools`, the app bar's **Import Polotno Design** puts a Polotno JSON export into the open
project. To do it from your own code:

```ts
import { importPolotnoDesign } from 'sabi-canvas';

const result = await importPolotnoDesign(json); // downloads picture sizes, linked SVGs and fonts
if ('error' in result) throw new Error(result.error);

result.pages;     // CanvasPage[], each with its own size
result.fontFiles; // the design's own fonts as Files: add them with useCustomFonts().addCustomFont
result.notes;     // plain-language list of anything that couldn't be brought over exactly
```

`convertPolotnoDesign(json)` does the same without downloading anything, so picture crops and the colours of
SVGs stored as links are left out.

| Polotno | Imported as |
|---|---|
| text (plain or HTML) | text or rich text, with letter spacing, background, stroke, curve and casing |
| image, gif | picture with crop, flip, rounded corners, border and filters |
| svg | picture; colour swaps stay editable in the colour panel |
| line | line, or arrow when an end is an arrow |
| figure | rectangle, ellipse, or a picture of the shape (triangle, right triangle, diamond, pentagon, hexagon, star, cross, arrows, heart, speech bubble) |
| group | its elements, placed on the page |
| page background | colour, picture or gradient |

Not imported yet, and listed in `notes` when a design uses them: video and table elements, the other
Polotno shapes (blobs, clouds and so on), clip and mask shapes on pictures, blend modes, borders around text
boxes, circle/square/bar line ends, animations and audio.

---

## Tailwind CSS v4 setup

Sabi Canvas ships its components as Tailwind utility classes and **requires Tailwind CSS v4** in the host app
(it uses v4 class names such as `shadow-xs`, `outline-hidden` and `bg-linear-to-r`). The package does not bundle any
Tailwind CSS: your app generates it. In your main stylesheet:

```css
@import "tailwindcss";

/* 1. Tell Tailwind to scan the canvas for class names (one of the two is enough in production). */
@source "../node_modules/sabi-canvas/dist";

/* 2. Utilities used by the dialogs, sheets, tooltips... (animate-in, fade-in-0, zoom-in-95, ...). */
@plugin "tailwindcss-animate";

/* 3. Same dark-mode switch the components were written for: a `.dark` class on an ancestor. */
@custom-variant dark (&:is(.dark *));

/* 4. Optional: the editor's own tokens (toolbar, panel, canvas-bg, tool-*, editor shadows, animations). */
@import "sabi-canvas/theme.css";
```

- **Colours come from your CSS variables.** The shadcn-style tokens (`--background`, `--primary`, `--border`, ...) and
  the editor ones (`--toolbar`, `--panel`, `--canvas-bg`, ...) are defined by the host, so branding and light/dark mode
  stay yours. `theme.css` only maps them to utilities (`bg-toolbar`, `text-tool-blue`, ...).
- **Customise freely.** Redefine any token in your own `@theme` block, or skip `theme.css` and map just the ones you want.
- **Tooltips need a provider.** Wrap the editor in your app's `TooltipProvider` (`@radix-ui/react-tooltip`).
- **Upgrading from Tailwind v3?** Move your `tailwind.config` to CSS (`npx @tailwindcss/upgrade`) and use `tailwind-merge` v3.

## Local Development & Releasing

`sabi_canvas` is its own git repository and lives **next to** the apps that use it:

```
workspaceos/
  src/ (backend)   client/   storefront/   sabi_canvas/
```

### Working on it alongside client / storefront

Nothing to configure and nothing to publish. `client` and `storefront` each have a
`scripts/sabi-canvas-dev.mjs` that checks for `../sabi_canvas/src/index.ts`:

- **Found** (your machine): `sabi-canvas` resolves to this folder's source, so edits hot-reload in the app.
  React, Konva, React Query and the other peers are pinned to the app's own copies.
- **Not found** (CI, Cloudflare, a lone clone): the published npm package is used.
- Force the published package locally with `SABI_CANVAS=published npm run dev` (in the app).

Run `npm install` here once so the canvas's own dependencies (Radix etc.) resolve.
Keep the two `sabi-canvas-dev.mjs` copies identical.

### Shipping

Push in this order, each repo as usual:

1. Backend.
2. `sabi_canvas`: `npm run release -- patch` (or `minor` / `major`). It bumps, builds, publishes,
   pushes the tag, and updates `sabi-canvas` in `../client` and `../storefront`. Add `--dry-run` to preview.
3. `client` and `storefront`: commit the dependency bump and push.

## Contributing

Pull requests are welcome! Please open an issue first to discuss what you would like to change.

## License

[MIT](LICENSE)
