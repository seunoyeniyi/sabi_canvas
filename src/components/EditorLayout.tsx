import React, { useState, useRef, useCallback, useEffect, useContext, useImperativeHandle, useMemo } from 'react';
import { QueryClient, QueryClientContext, QueryClientProvider } from '@tanstack/react-query';
import Konva from 'konva';
import { Download, FileCode2, FileDown, FileUp, Printer, Frame, Loader2 } from 'lucide-react';
import { importPolotnoDesign } from '@sabi-canvas/lib/polotnoConverter';
import type { PolotnoFontFile } from '@sabi-canvas/lib/polotnoConverter';
import { toast } from 'sonner';
import { EditorProvider, useEditor } from '@sabi-canvas/contexts/EditorContext';
import { CanvasObjectsProvider, useCanvasObjects } from '@sabi-canvas/contexts/CanvasObjectsContext';
import { CustomFontsProvider, useCustomFonts } from '@sabi-canvas/contexts/CustomFontsContext';
import { SabiCanvasProvider, useSabiCanvasConfig } from '@sabi-canvas/contexts/SabiCanvasConfigContext';
import type { SabiCanvasConfig } from '@sabi-canvas/contexts/SabiCanvasConfigContext';
import { TopPropertiesBarWrapper } from './canvas/TopPropertiesBarWrapper';
import { AppBar } from './AppBar';
import { BottomToolbar } from './BottomToolbar';
import { EditorDrawer } from './EditorDrawer';
import { DesktopToolbar } from './DesktopToolbar';
import { PropertyPanel } from './PropertyPanel';
import { EffectsPanel } from './EffectsPanel';
import { SidePanelButtons, SidePanels } from './SidePanel';
import { CanvasContainer } from './CanvasContainer';
import { DownloadDialog } from './DownloadDialog';
import { TemplateLockedDialog, useTemplateLockedDialog } from './shared/TemplateLockedDialog';
import { cn } from '@sabi-canvas/lib/utils';
import { AppBarAction } from '@sabi-canvas/types/editor';
import type { AppBarSaveAction, DownloadButtonOptions, EditorApi, EditorCustomTool, EditorSelectionTool, EditorSidePanel, ExportedPage, ExportPagesOptions, SaveActionContext, TouchSelectionOptions } from '@sabi-canvas/types/editor';
import { renderStageArea } from '@sabi-canvas/hooks/useCanvasExport';
import { customerObjects, MOCKUP_PICTURE_NAME, printAreaOf } from '@sabi-canvas/lib/printOnDemand';
import { composeRealisticMockup, MOCKUP_LIGHTING_NAME } from '@sabi-canvas/lib/mockupRealism';
import { DesignAgentContext } from '@sabi-canvas/agent/DesignAgentContext';
import { useCreateDesignAgent } from '@sabi-canvas/agent/useCreateDesignAgent';
import { useKeyboardShortcuts } from '@sabi-canvas/hooks/useKeyboardShortcuts';
import { useAutoSave } from '@sabi-canvas/hooks/useAutoSave';
import { getLastProjectId, getProject, setLastProjectId } from '@sabi-canvas/hooks/useProjectManager';
import { DEFAULT_PROJECT_TITLE, pageToProjectPage, projectPageToCanvasPage } from '@sabi-canvas/types/project';
import { createPrintAreaObject } from '@sabi-canvas/types/canvas-objects';
import { useTemplateDesignLoader } from '@sabi-canvas/hooks/useTemplates';
import { fontFamiliesIn, toCanvasPages } from '@sabi-canvas/lib/templates/placeTemplate';
import { preloadFonts } from '@sabi-canvas/lib/fontLoader';
import type { Project } from '@sabi-canvas/types/project';
import type { CanvasPage } from '@sabi-canvas/types/pages';

export interface EditorLayoutProps {
  children?: React.ReactNode;
  className?: string;
  enableJsonDevTools?: boolean;
  /**
   * Opens a template's design, fetched by id from the template source
   * (`config.templates.source`, or the free Sabi Canvas API by default).
   */
  templateId?: string;
  isBlank?: boolean;
  hideTitle?: boolean;
  /**
   * Optional: pass API keys directly on <EditorLayout> instead of wrapping
   * your app with <SabiCanvasProvider>. When provided, this overrides any
   * ancestor SabiCanvasProvider for the editor subtree.
   */
  config?: SabiCanvasConfig;
  /**
   * External project ID (e.g. a backend MongoDB ID). When provided this is
   * used as the initial `projectId` state so auto-save can PATCH the correct
   * backend record instead of generating a new local ID.
   */
  projectId?: string;
  /**
   * Pre-loaded Project data. When provided the editor loads from this instead
   * of falling back to localStorage. Takes priority over templateId / isBlank.
   */
  initialProject?: Project;
  /** Optional header title override without rehydrating the canvas. */
  projectTitleOverride?: string;
  /**
   * Custom save callback. When provided, called instead of localStorage on
   * every debounced auto-save. Enables cloud / backend storage.
   * A rejected promise is treated as non-fatal.
   */
  onSave?: (project: Project) => Promise<void>;
  /**
   * External projects list for the Projects panel. When provided, the panel
   * shows these designs instead of reading from localStorage. Pass an empty
   * array while loading.
   */
  externalProjects?: Project[];
  /** Show a loading spinner in the Projects panel while fetching. */
  isLoadingProjects?: boolean;
  /**
   * Called when the user confirms deletion from the Projects panel.
   * The host app is responsible for removing the item from `externalProjects`.
   */
  onDeleteProject?: (projectId: string) => Promise<void> | void;
  /** Called on Projects panel mount (and manual refresh) to trigger a fetch. */
  onRefreshProjects?: () => void;
  /**
   * When provided, clicking a project in the panel calls this instead of
   * loading it into the current canvas. Use it to navigate to another design
   * from the host application.
   */
  onSelectProject?: (project: Project) => void;
  /**
   * Called when the user clicks 'Create New Design' in the Home or Projects panel.
   * Host apps can use this to navigate to a new design route or make an API call
   * to create a backend record.
   */
  onNewProject?: () => void;
  /**
   * When provided, clicking the theme toggle button in the AppBar calls this
   * instead of the editor's internal toggle. Wire this to your application's
   * theme system (e.g. next-themes setTheme, zustand store, etc.) so the
   * canvas stays in sync with the rest of your UI.
   */
  onThemeToggle?: () => void;
  /**
   * When provided, renders a prominent action button in the AppBar just before
   * the Download button. Designed for Save / Publish workflows. The label and
   * click handler are fully controlled by the host application.
   *
   * @example
   * saveAction={{
   *   label: template.status === 'published' ? 'Save' : 'Publish',
   *   // The button shows a spinner until this settles
   *   onClick: async ({ snapshot }) => openTemplateForm(await snapshot()),
   * }}
   */
  saveAction?: AppBarSaveAction;
  /**
   * Custom logo to display in the drawer header. Pass any React node
   * (e.g. <img>, SVG, or a styled component).
   */
  logo?: React.ReactNode;
  /** App/brand name shown next to the logo in the drawer header. */
  drawerTitle?: string;
  /**
   * Print on demand: a customer designs on a product. Pass a design made with
   * `createMockupProject` as `initialProject`. The product picture and print
   * area stay locked, new items land inside the print area, and the mockup
   * controls, page management and the side menu (projects, new design) are
   * hidden. Each page is a side of the product.
   */
  customerMode?: boolean;
  /** Hides the Download button, e.g. when designs are only sold printed. */
  hideDownload?: boolean;
  /**
   * How Download looks (`variant`, `label`) and, on phones, whether it's in
   * the "⋯" menu (default) or the bar. By default it's outlined when your
   * `saveAction` is the filled button. See `DownloadButtonOptions`.
   */
  downloadButton?: DownloadButtonOptions;
  /**
   * Closing or reloading the browser tab shows the browser's "Leave site?"
   * warning when it would lose work: `unsaved` (default) while changes are
   * waiting for `onSave` or being saved (or a save failed), `edited` after any
   * change (for designs only saved by your own button), `false` never.
   * Leaving the editor any other way saves what's waiting at once.
   */
  warnOnTabClose?: 'unsaved' | 'edited' | false;
  /**
   * Hides the menu button (☰) and its side drawer (projects, uploads,
   * help…), e.g. when your app lists designs itself. Put your own way out in
   * `appBarStart`, such as a back arrow. Customer mode never shows them.
   */
  hideMenu?: boolean;
  /**
   * Hides the "Enable Mockup" button (setting up a product picture and print
   * area), e.g. for customers who only design. Customer mode never shows it.
   */
  hideMockupToggle?: boolean;
  /**
   * Selecting several items on touch screens: press and hold then drag for a
   * selection box, and a "Select more" button for tapping items in and out.
   * Both on by default. See `TouchSelectionOptions`.
   */
  touchSelection?: TouchSelectionOptions;
  /**
   * Your own buttons in the side toolbar (the bottom bar on phones), each
   * opening your own panel, e.g. a customer's saved designs. Make the list
   * once (a constant or `useMemo`). See `EditorCustomTool`.
   */
  customTools?: EditorCustomTool[];
  /** Tools to leave out of the toolbar, by id: built-in (templates, elements, text, photos, upload, background, layers, resize) or yours. */
  hideTools?: string[];
  /**
   * Your own content in the middle of the top bar, e.g. the product's colour
   * and size picker while a customer designs it. Keep it compact on phones.
   */
  appBarCenter?: React.ReactNode;
  /**
   * Your own content at the very start of the top bar, before the menu button
   * and the title, e.g. a back arrow out of an editor opened over another
   * page. Laid out with the bar, so it never covers the title.
   */
  appBarStart?: React.ReactNode;
  /**
   * Your own content in the top bar, just before the save action and
   * Download, e.g. a button of your own. For a button that opens a panel
   * beside the canvas, use `sidePanels`.
   */
  appBarEnd?: React.ReactNode;
  /**
   * Your own panels docked beside the canvas, each with its own button in the
   * top bar, e.g. a chat with your AI assistant (`useDesignAgent` inside it
   * reads and changes the design). Make the list once (a constant or
   * `useMemo`). See `EditorSidePanel`.
   */
  sidePanels?: EditorSidePanel[];
  /**
   * Your own buttons in the toolbar that floats by the selected items, each
   * opening your own content there, e.g. a prompt that asks your AI to change
   * just those items (`PromptField` is a ready-made one). Make the list once
   * (a constant or `useMemo`). See `EditorSelectionTool`.
   */
  selectionTools?: EditorSelectionTool[];
  /**
   * Height of the tool panel sheet (Text, Shapes, Uploads and the like) on
   * phones and tablets, as any CSS length. Defaults to `85dvh`.
   */
  mobileToolPanelHeight?: string;
  /**
   * Receives the editor's API once it mounts: take a snapshot or export the
   * pages (proofs, print files) at any time, from outside the editor.
   */
  editorRef?: React.Ref<EditorApi>;
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * Waits until every picture on the page has been drawn (or `timeoutMs`
 * passes, e.g. when one can't be loaded). A picture shows a placeholder until
 * it loads, so the stage's pictures are counted against the page's.
 */
/** A canvas as a file; a browser that can't write the type (Safari and WebP) gives JPEG instead. */
async function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality?: number): Promise<Blob | null> {
  const write = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  const blob = await write(mimeType);
  if (blob && blob.type !== mimeType && mimeType !== 'image/png') return write('image/jpeg');
  return blob;
}

async function waitForPictures(stage: Konva.Stage, expected: number, timeoutMs = 8000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const loaded = stage.find('Image').filter((node) => {
      // The live light over a design isn't a picture of the page
      if (node.name() === MOCKUP_LIGHTING_NAME) return false;
      const image = (node as Konva.Image).image();
      return !!image && (!(image instanceof HTMLImageElement) || (image.complete && image.naturalWidth > 0));
    });
    if (loaded.length >= expected) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

const EditorLayoutContent: React.FC<EditorLayoutProps> = ({ children, className, enableJsonDevTools = false, templateId, isBlank, hideTitle, projectId: externalProjectId, initialProject, projectTitleOverride, onSave, externalProjects, isLoadingProjects, onDeleteProject, onRefreshProjects, onSelectProject, onNewProject: onHostNewProject, onThemeToggle, logo, drawerTitle, saveAction, customerMode = false, hideDownload = false, downloadButton, hideMockupToggle = false, warnOnTabClose = 'unsaved', hideMenu = false, editorRef, appBarCenter, appBarStart, appBarEnd, mobileToolPanelHeight }) => {
  useKeyboardShortcuts();

  const {
    isDrawerOpen,
    toggleDrawer,
    closeDrawer,
    isPropertyPanelOpen,
    togglePropertyPanel,
    isEffectsPanelOpen,
    toggleEffectsPanel,
    zoom,
    setZoom,
    interactionMode,
    setInteractionMode,
    canvasSize,
    editorMode,
    setEditorMode,
    isMockupEnabled,
    toggleMockupEnabled,
    setMockupEnabled,
    openSidePanelId,
    setOpenSidePanel,
  } = useEditor();

  const {
    pages,
    activePage,
    activePageId,
    canUndo,
    canRedo,
    exportActivePageJson,
    importActivePageJson,
    loadProjectData,
    loadVersion,
    insertPages,
    setActivePage,
    undo,
    redo,
    selectedIds,
    addObject,
    replaceMockupPicture,
    replaceMockup,
  } = useCanvasObjects();

  const { customFonts, loadProjectFonts, addCustomFont } = useCustomFonts();
  const { uploadFontFile } = useSabiCanvasConfig();

  const hasSelection = selectedIds && selectedIds.length > 0;

  const [isDownloadOpen, setIsDownloadOpen] = useState(false);
  const [projectId, setProjectId] = useState<string | null>(externalProjectId ?? null);
  const [projectTitle, setProjectTitle] = useState<string>(DEFAULT_PROJECT_TITLE);
  const [isOpeningTemplate, setIsOpeningTemplate] = useState(false);
  const lockedDialog = useTemplateLockedDialog();
  const showLockedDialogRef = useRef(lockedDialog.show);
  showLockedDialogRef.current = lockedDialog.show;
  // Read through a ref so a source re-created on every render doesn't reload the design.
  const loadTemplateDesign = useTemplateDesignLoader();
  const loadTemplateDesignRef = useRef(loadTemplateDesign);
  loadTemplateDesignRef.current = loadTemplateDesign;
  const stageRef = useRef<React.RefObject<Konva.Stage> | null>(null);
  const jsonImportInputRef = useRef<HTMLInputElement | null>(null);
  const polotnoImportInputRef = useRef<HTMLInputElement | null>(null);

  const initializeBlankProject = useCallback(() => {
    const freshPage: CanvasPage = {
      id: `page_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`,
      name: 'Page 1',
      order: 0,
      size: canvasSize,
      objects: [],
      selectedIds: [],
      past: [],
      future: [],
      viewState: { zoom: 1, position: { x: 0, y: 0 } },
      background: { type: 'solid', color: '#ffffff' },
    };

    loadProjectData([freshPage], freshPage.id);
    // Important: when host already created a backend design record and passes
    // externalProjectId, keep it so auto-save PATCHes that existing record.
    if (externalProjectId) {
      setProjectId(externalProjectId);
      setLastProjectId(externalProjectId);
    } else {
      setProjectId(null);
      setLastProjectId(null);
    }
    setProjectTitle(DEFAULT_PROJECT_TITLE);
    setMockupEnabled(false);
  }, [canvasSize, externalProjectId, loadProjectData, setMockupEnabled]);

  // Load last project on mount
  useEffect(() => {
    // 0. Load from externally provided project data (backend / cloud)
    if (initialProject) {
      let canvasPages = initialProject.pages.map(projectPageToCanvasPage);
      // When the project has no pages yet (e.g. a brand-new template), create a
      // blank page using the template's canvas size so the editor opens at the
      // correct dimensions instead of falling back to the default size.
      if (canvasPages.length === 0) {
        const freshPage: CanvasPage = {
          id: `page_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`,
          name: 'Page 1',
          order: 0,
          size: initialProject.canvasSize,
          objects: [],
          selectedIds: [],
          past: [],
          future: [],
          viewState: { zoom: 1, position: { x: 0, y: 0 } },
          background: { type: 'solid', color: '#ffffff' },
        };
        canvasPages = [freshPage];
      }
      loadProjectData(canvasPages, initialProject.activePageId || canvasPages[0].id, initialProject.canvasSize);
      setProjectId(externalProjectId ?? initialProject.id);
      setProjectTitle(initialProject.title);
      setMockupEnabled(initialProject.isMockupEnabled ?? false);
      if (initialProject.customFonts?.length) {
        loadProjectFonts(initialProject.customFonts);
      }
      return;
    }

    // 1. Handle intentional blank canvas creation
    if (isBlank) {
      initializeBlankProject();
      return;
    }

    // 2. Open a template from the template source.
    if (templateId) {
      const controller = new AbortController();
      setIsOpeningTemplate(true);
      loadTemplateDesignRef.current(templateId)
        .then((design) => {
          if (controller.signal.aborted) return;
          const canvasPages = toCanvasPages(design.content.pages);
          if (canvasPages.length === 0) throw new Error('This template is empty.');
          loadProjectData(canvasPages, canvasPages[0].id, canvasPages[0].size);
          // Keep an external (backend) projectId so auto-save PATCHes that record.
          if (!externalProjectId) setProjectId(null);
          setProjectTitle(design.name);
          setMockupEnabled(false);
          if (design.content.customFonts?.length) loadProjectFonts(design.content.customFonts);
          const families = fontFamiliesIn(design.content.pages);
          if (families.length) void preloadFonts(families, { maxFonts: families.length, concurrency: 4 });
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          const status = (error as { status?: unknown } | null)?.status;
          if (status === 401 || status === 403) showLockedDialogRef.current();
          else toast.error('This template couldn’t be opened.');
        })
        .finally(() => {
          if (!controller.signal.aborted) setIsOpeningTemplate(false);
        });
      return () => {
        controller.abort();
        setIsOpeningTemplate(false);
      };
    }

    // 3. Fallback: Load last project from local storage
    const lastId = getLastProjectId();
    if (!lastId) return;
    const project = getProject(lastId);
    if (!project) return;
    const canvasPages = project.pages.map(projectPageToCanvasPage);
    loadProjectData(canvasPages, project.activePageId, project.canvasSize);
    setProjectId(project.id);
    setProjectTitle(project.title);
    setMockupEnabled(project.isMockupEnabled ?? false);
    if (project.customFonts?.length) {
      loadProjectFonts(project.customFonts);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templateId, initialProject, isBlank, externalProjectId, loadProjectData, loadProjectFonts, setMockupEnabled]);

  // Keep title in sync when host updates metadata without rehydrating canvas state.
  useEffect(() => {
    if (projectTitleOverride !== undefined) {
      setProjectTitle(projectTitleOverride);
      return;
    }

    if (initialProject?.title) {
      setProjectTitle(initialProject.title);
    }
  }, [projectTitleOverride, initialProject?.title]);

  const getStage = useCallback((): Konva.Stage | null => {
    return stageRef.current?.current ?? null;
  }, []);

  const { snapshot, saveState, markSaved, noteInteraction } = useAutoSave({
    pages,
    activePageId,
    projectId,
    projectTitle,
    getStage,
    onProjectCreated: setProjectId,
    onSave,
    customFonts,
    isMockupEnabled,
    loadVersion,
  });

  // Read inside exportPages, which waits across renders while it switches pages
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const activePageIdRef = useRef(activePageId);
  activePageIdRef.current = activePageId;
  const exportingRef = useRef<Promise<ExportedPage[]> | null>(null);

  const exportPages = useCallback(async (options: ExportPagesOptions = {}): Promise<ExportedPage[]> => {
    // One export at a time: each one switches the open page
    while (exportingRef.current) await exportingRef.current.catch(() => undefined);

    const run = async () => {
      const startPageId = activePageIdRef.current;
      const wanted = options.pageIds ? new Set(options.pageIds) : null;
      const targets = pagesRef.current.filter((page) => !wanted || wanted.has(page.id));
      const maxPixels = options.maxPixels ?? 16_777_216;
      const results: ExportedPage[] = [];

      try {
        for (const target of targets) {
          if (activePageIdRef.current !== target.id) {
            setActivePage(target.id);
            for (let i = 0; i < 60 && activePageIdRef.current !== target.id; i += 1) await nextFrame();
          }
          // Let react-konva draw the page before reading the stage
          await nextFrame();
          await nextFrame();

          const page = pagesRef.current.find((p) => p.id === target.id) ?? target;
          const stage = getStage();
          if (!stage) throw new Error('The editor isn’t ready yet.');

          const pictureCount = page.objects.filter((object) => object.type === 'image' && object.visible !== false).length;
          await waitForPictures(stage, pictureCount);

          const designSize = page.size ?? canvasSize;
          const printArea = printAreaOf(page);
          const mine = isMockupEnabled ? customerObjects(page) : page.objects;
          const result: ExportedPage = { pageId: page.id, name: page.name, isEmpty: mine.length === 0 };

          if (options.preview) {
            const maxSide = options.preview.maxSide ?? 1600;
            const pixelRatio = maxSide / Math.max(designSize.width, designSize.height);
            const mimeType = options.preview.mimeType ?? 'image/png';
            const quality = options.preview.quality;
            const hasPicture = page.objects.some((object) => object.type === 'image' && object.name === MOCKUP_PICTURE_NAME && object.visible !== false);

            // On a product: the design as it would look printed on it (the
            // picture's light, folds and shape). Drawn flat if that fails.
            if (options.preview.realistic !== false && isMockupEnabled && printArea && hasPicture && !result.isEmpty) {
              try {
                const region = { x: printArea.x, y: printArea.y, width: printArea.width * printArea.scaleX, height: printArea.height * printArea.scaleY };
                const base = await renderStageArea(stage, { designSize, background: page.background, pixelRatio, mockupOnly: true, as: 'canvas' });
                const design = await renderStageArea(stage, {
                  designSize,
                  region,
                  pixelRatio: pixelRatio * 2,
                  transparent: true,
                  designOnly: true,
                  as: 'canvas',
                });
                const composed = composeRealisticMockup({
                  base,
                  design,
                  area: { x: region.x * pixelRatio, y: region.y * pixelRatio, width: region.width * pixelRatio, height: region.height * pixelRatio },
                  realism: printArea.realism,
                });
                result.preview = (await canvasToBlob(composed, mimeType, quality)) ?? undefined;
              } catch {
                result.preview = undefined;
              }
            }

            if (!result.preview) {
              result.preview = await renderStageArea(stage, {
                designSize,
                background: page.background,
                pixelRatio,
                mimeType,
                quality,
                transparent: !!options.preview.transparent && !isMockupEnabled,
                as: 'blob',
              });
            }
          }

          const wantedSize = options.printFile?.(pageToProjectPage(page));
          if (wantedSize?.width && wantedSize.height) {
            const region = printArea && isMockupEnabled
              ? { x: printArea.x, y: printArea.y, width: printArea.width * printArea.scaleX, height: printArea.height * printArea.scaleY }
              : { x: 0, y: 0, width: designSize.width, height: designSize.height };
            let width = wantedSize.width;
            let height = wantedSize.height;
            if (width * height > maxPixels) {
              const shrink = Math.sqrt(maxPixels / (width * height));
              width = Math.floor(width * shrink);
              height = Math.floor(height * shrink);
            }
            result.printFile = await renderStageArea(stage, {
              designSize,
              background: page.background,
              region,
              pixelRatio: width / region.width,
              mimeType: 'image/png',
              transparent: !!(printArea && isMockupEnabled),
              designOnly: !!(printArea && isMockupEnabled),
              as: 'blob',
            });
            result.printFileSize = { width, height: Math.round(region.height * (width / region.width)) || height };
          }

          results.push(result);
        }
      } finally {
        if (activePageIdRef.current !== startPageId && pagesRef.current.some((p) => p.id === startPageId)) {
          setActivePage(startPageId);
        }
      }
      return results;
    };

    const job = run();
    exportingRef.current = job;
    try {
      return await job;
    } finally {
      exportingRef.current = null;
    }
  }, [canvasSize, getStage, isMockupEnabled, setActivePage]);

  const agent = useCreateDesignAgent({ exportPages, onChange: noteInteraction });

  useImperativeHandle(
    editorRef,
    () => ({ snapshot, exportPages, replaceMockupPicture, replaceMockup, saveState, markSaved, agent, openSidePanel: setOpenSidePanel }),
    [snapshot, exportPages, replaceMockupPicture, replaceMockup, saveState, markSaved, agent, setOpenSidePanel],
  );

  // Closing or reloading the tab with work that would be lost: the browser asks first
  useEffect(() => {
    if (!warnOnTabClose) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      const state = saveState();
      if (!(warnOnTabClose === 'edited' ? state.edited : state.unsaved)) return;
      event.preventDefault();
      // Older browsers need a return value to ask
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [warnOnTabClose, saveState]);

  // Handed to the save action, so the host can see the design as it is now
  const saveActionContext = useMemo<SaveActionContext>(() => ({ snapshot, exportPages }), [snapshot, exportPages]);

  const handleOpenProject = useCallback(
    (project: Project) => {
      const canvasPages = project.pages.map(projectPageToCanvasPage);
      loadProjectData(canvasPages, project.activePageId);
      setProjectId(project.id);
      setProjectTitle(project.title);
      setLastProjectId(project.id);
      setMockupEnabled(project.isMockupEnabled ?? false);
      if (project.customFonts?.length) {
        loadProjectFonts(project.customFonts);
      }
    },
    [loadProjectData, loadProjectFonts, setMockupEnabled]
  );

  const handleNewProject = useCallback(() => {
    // If a host application controls project creation (e.g. backend routes), let them handle it.
    if (onHostNewProject) {
      closeDrawer();
      onHostNewProject();
      return;
    }

    // Default internal fallback:
    const freshPage: CanvasPage = {
      id: `page_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`,
      name: 'Page 1',
      order: 0,
      size: canvasSize,
      objects: [],
      selectedIds: [],
      past: [],
      future: [],
      viewState: { zoom: 1, position: { x: 0, y: 0 } },
      background: { type: 'solid', color: '#ffffff' },
    };
    loadProjectData([freshPage], freshPage.id);
    setProjectId(null);
    setProjectTitle(DEFAULT_PROJECT_TITLE);
    setLastProjectId(null);
    setMockupEnabled(false);
    
    // Ensure the drawer closes when switching projects internally
    closeDrawer();
  }, [onHostNewProject, closeDrawer, loadProjectData, canvasSize, setMockupEnabled]);

  const handleStageRefReady = useCallback((ref: React.RefObject<Konva.Stage>) => {
    stageRef.current = ref;
  }, []);

  const handleExportJson = useCallback(() => {
    const payload = exportActivePageJson();
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const anchor = document.createElement('a');
    const safePageName = activePage.name.replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase();
    anchor.href = url;
    anchor.download = `${safePageName || 'canvas-design'}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);

    toast.success('Design JSON exported.');
  }, [activePage.name, exportActivePageJson]);

  const handleOpenImportPicker = useCallback(() => {
    jsonImportInputRef.current?.click();
  }, []);

  const handleOpenPolotnoImportPicker = useCallback(() => {
    polotnoImportInputRef.current?.click();
  }, []);

  /**
   * Adds a Polotno design's own fonts to the project's fonts (uploaded through
   * the host's uploader when there is one). Returns how many couldn't be added.
   */
  const addPolotnoFonts = useCallback(
    async (fontFiles: PolotnoFontFile[]): Promise<number> => {
      const known = new Set(customFonts.map((font) => font.family.toLowerCase()));
      let failed = 0;

      for (const { family, file } of fontFiles) {
        if (known.has(family.toLowerCase())) continue;
        try {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
          });

          let assetSrc: string | undefined;
          let assetPublicId: string | undefined;
          if (uploadFontFile) {
            try {
              const uploaded = await uploadFontFile(file);
              assetSrc = uploaded.src;
              assetPublicId = uploaded.publicId;
            } catch {
              // The font still works from its data; it just isn't hosted.
            }
          }

          await addCustomFont({ family, fileName: file.name, mimeType: file.type || 'font/ttf', dataUrl, assetSrc, assetPublicId });
          known.add(family.toLowerCase());
        } catch {
          failed += 1;
        }
      }
      return failed;
    },
    [customFonts, uploadFontFile, addCustomFont],
  );

  const handleImportPolotnoFile = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';

      if (!file) return;

      let json: unknown;
      try {
        json = JSON.parse(await file.text()) as unknown;
      } catch {
        toast.error('Failed to read or parse the Polotno JSON file.');
        return;
      }

      const toastId = toast.loading('Importing Polotno design…');
      try {
        // Downloads picture sizes (for crops), linked SVGs and the design's fonts.
        const result = await importPolotnoDesign(json);

        if ('error' in result) {
          toast.error(result.error, { id: toastId });
          return;
        }

        // Fonts first, so the text is laid out with them from the start.
        const fontsFailed = await addPolotnoFonts(result.fontFiles ?? []);

        // The design goes into the project that is open now. Its id and title
        // are left alone so auto-save keeps writing to the same project.
        const designSize = { width: result.width, height: result.height };
        const isBlankProject = pages.length === 1 && pages[0].objects.length === 0;

        if (isBlankProject) {
          // Nothing to keep yet: the imported pages take the empty page's place.
          const imported = result.pages.map((page) => ({ ...page, size: page.size ?? designSize }));
          loadProjectData(imported, imported[0].id, designSize);
        } else {
          // Keep the user's pages and add the imported ones after them.
          const imported = result.pages.map((page, index) => ({
            ...page,
            name: `Page ${pages.length + index + 1}`,
            size: page.size ?? designSize,
          }));
          insertPages(imported, pages[pages.length - 1].id);
          setActivePage(imported[0].id);
        }

        const totalObjects = result.pages.reduce((sum, p) => sum + p.objects.length, 0);
        toast.success(
          `Imported ${result.pages.length} page(s) with ${totalObjects} object(s) from Polotno design.`,
          { id: toastId },
        );

        const notes = [...result.notes];
        if (fontsFailed) notes.push(`${fontsFailed} font(s) couldn't be added to the project.`);
        if (notes.length) {
          toast.warning('Some parts look different from Polotno', {
            description: notes.join(' '),
            duration: 12000,
          });
        }
      } catch {
        toast.error('Failed to import the Polotno design.', { id: toastId });
      }
    },
    [pages, loadProjectData, insertPages, setActivePage, addPolotnoFonts],
  );

  const handleImportJsonFile = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file) return;

    try {
      const text = await file.text();
      const payload = JSON.parse(text) as unknown;
      const result = importActivePageJson(payload);

      if (!result.success) {
        toast.error(result.error ?? 'Unable to import JSON file.');
        return;
      }

      toast.success(`Imported ${result.importedCount ?? 0} object(s) to active page.`);
    } catch {
      toast.error('Invalid JSON file.');
    }
  }, [importActivePageJson]);

  const handleAddPrintArea = useCallback(() => {
    const cx = canvasSize.width / 2;
    const cy = canvasSize.height / 2;
    const w = Math.round(canvasSize.width * 0.6);
    const h = Math.round(canvasSize.height * 0.6);
    const printArea = createPrintAreaObject(
      { x: cx - w / 2, y: cy - h / 2 },
      { width: w, height: h }
    );
    addObject(printArea);
  }, [addObject, canvasSize]);

  // AppBar center: mode toggle + add print area , only shown when mockup feature is enabled
  const appBarCenterContent = isMockupEnabled && !customerMode ? (
    <div className="flex items-center gap-2">
      <div className="flex items-center rounded-full border border-border bg-muted p-0.5 text-sm">
        <button
          onClick={() => setEditorMode('mockup-design')}
          className={cn(
            'rounded-full px-3 py-1 transition-colors',
            editorMode === 'mockup-design'
              ? 'bg-background text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          Mockup Design
        </button>
        <button
          onClick={() => setEditorMode('customer')}
          className={cn(
            'rounded-full px-3 py-1 transition-colors',
            editorMode === 'customer'
              ? 'bg-background text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          User View
        </button>
      </div>
      {editorMode === 'mockup-design' && (
        <button
          onClick={handleAddPrintArea}
          title="Add Print Area"
          className="flex items-center gap-1.5 rounded-md border border-dashed border-border px-2.5 py-1 text-xs text-muted-foreground hover:border-foreground hover:text-foreground transition-colors"
        >
          <Frame className="h-3.5 w-3.5" />
          Print Area
        </button>
      )}
    </div>
  ) : undefined;

  // App bar actions
  const appBarActions: AppBarAction[] = [
    ...(hideDownload
      ? []
      : [{ id: 'download', icon: <Download className="h-4.5 w-4.5" />, label: downloadButton?.label || 'Download', onClick: () => setIsDownloadOpen(true) }]),
    // A customer designing a product can't take the mockup off
    ...(customerMode || hideMockupToggle
      ? []
      : [{ id: 'mockup-toggle', icon: <Printer className={cn('h-4.5 w-4.5', isMockupEnabled && 'text-primary')} />, label: isMockupEnabled ? 'Disable Mockup' : 'Enable Mockup', onClick: toggleMockupEnabled }]),
    ...(enableJsonDevTools
      ? [
        {
          id: 'export-json-dev',
          icon: <FileDown className="h-4.5 w-4.5" />,
          label: 'Export JSON (Dev)',
          onClick: handleExportJson,
        },
        {
          id: 'import-json-dev',
          icon: <FileUp className="h-4.5 w-4.5" />,
          label: 'Import JSON (Dev)',
          onClick: handleOpenImportPicker,
        },
        {
          id: 'import-polotno-json-dev',
          icon: <FileCode2 className="h-4.5 w-4.5" />,
          label: 'Import Polotno Design',
          onClick: handleOpenPolotnoImportPicker,
        },
      ]
      : []),
  ];

  return (
    <DesignAgentContext.Provider value={agent}>
    <div
      className={cn('flex flex-col h-dvh w-full overflow-hidden bg-background', className)}
      // Changes count from the user's first touch, click or key press (panels
      // in portals included); what the editor does while opening doesn't count
      onPointerDownCapture={noteInteraction}
      onKeyDownCapture={noteInteraction}
      onDropCapture={noteInteraction}
    >
      {/* App Bar */}
      <AppBar
        title={projectTitle}
        onTitleChange={setProjectTitle}
        onMenuToggle={customerMode || hideMenu ? undefined : toggleDrawer}
        onUndo={undo}
        onRedo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
        actions={appBarActions}
        saveAction={saveAction}
        saveActionContext={saveActionContext}
        downloadButton={downloadButton}
        centerContent={appBarCenterContent ?? appBarCenter}
        start={appBarStart}
        end={<><SidePanelButtons />{appBarEnd}</>}
        hideTitle={hideTitle}
        onThemeToggle={onThemeToggle}
      />

      {/* Main Content Area, with the host's own panel beside it (below it on phones) */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {/* Left Drawer (Desktop: persistent mini/expanded). Not while a
            customer designs a product: other projects don't belong there. */}
        {!customerMode && !hideMenu && <EditorDrawer
          isOpen={isDrawerOpen}
          onClose={toggleDrawer}
          side="left"
          logo={logo}
          title={drawerTitle}
          onOpenProject={handleOpenProject}
          onNewProject={handleNewProject}
          externalProjects={externalProjects}
          isLoadingProjects={isLoadingProjects}
          onDeleteProject={onDeleteProject}
          onRefreshProjects={onRefreshProjects}
          onSelectProject={onSelectProject}
        >
          {/* Additional drawer content can go here */}
        </EditorDrawer>}

        {/* Canvas Area with Overlay Toolbar */}
        <div className="relative flex-1 flex flex-col min-w-0 overflow-hidden">
          <div className="absolute top-0 left-0 right-0 z-50">
            <TopPropertiesBarWrapper />
          </div>
          <CanvasContainer
            zoom={zoom}
            onZoomChange={setZoom}
            showGrid={false}
            interactionMode={interactionMode}
            onInteractionModeChange={setInteractionMode}
            stageConfig={{
              designWidth: canvasSize.width,
              designHeight: canvasSize.height,
            }}
            onStageRefReady={handleStageRefReady}
          >
            {children}
          </CanvasContainer>

          {isOpeningTemplate && (
            <div className="absolute inset-0 z-40 flex items-center justify-center bg-background/60" role="status">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              <span className="sr-only">Opening template</span>
            </div>
          )}

          {/* Floating Desktop Toolbar */}
          <div className={cn(
            "absolute left-4 bottom-4 z-10 hidden md:flex transition-all duration-300 ease-in-out",
            hasSelection || interactionMode === 'draw' ? "top-[128px]" : "top-20"
          )}>
            <DesktopToolbar />
          </div>
        </div>

        {/* Right Property Panel */}
        <PropertyPanel
          isOpen={isPropertyPanelOpen}
          onClose={togglePropertyPanel}
          title="Properties"
        />

        {/* Right Effects Panel */}
        <EffectsPanel
          isOpen={isEffectsPanelOpen}
          onClose={toggleEffectsPanel}
        />
      </div>
        <SidePanels />
      </div>

      {/* Bottom Editor Toolbar (Mobile only). An open side panel takes its place */}
      {!openSidePanelId && <BottomToolbar panelHeight={mobileToolPanelHeight} />}

      <input
        ref={jsonImportInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleImportJsonFile}
      />
      <input
        ref={polotnoImportInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleImportPolotnoFile}
      />

      <TemplateLockedDialog open={lockedDialog.open} plan={lockedDialog.plan} onOpenChange={lockedDialog.onOpenChange} />

      {/* Download Dialog */}
      <DownloadDialog
        isOpen={isDownloadOpen}
        onClose={() => setIsDownloadOpen(false)}
        stageRef={stageRef.current}
      />
    </div>
    </DesignAgentContext.Provider>
  );
};

/** Uses the host's React Query client, or a private one when the host has none. */
const EditorQueryClient: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const hostClient = useContext(QueryClientContext);
  const [ownClient] = useState(() => (hostClient ? null : new QueryClient()));
  if (hostClient || !ownClient) return <>{children}</>;
  return <QueryClientProvider client={ownClient}>{children}</QueryClientProvider>;
};

export const EditorLayout: React.FC<EditorLayoutProps> = ({ config, ...props }) => {
  const ancestorConfig = useSabiCanvasConfig();
  // Use the prop-level config if provided, otherwise fall through to ancestor provider
  const resolvedConfig = config ?? ancestorConfig;

  return (
    <EditorQueryClient>
      <SabiCanvasProvider config={resolvedConfig}>
        <EditorProvider
          customerMode={props.customerMode}
          touchSelection={props.touchSelection}
          customTools={props.customTools}
          hideTools={props.hideTools}
          sidePanels={props.sidePanels}
          selectionTools={props.selectionTools}
        >
          <CanvasObjectsProvider>
            <CustomFontsProvider>
              <EditorLayoutContent {...props} />
            </CustomFontsProvider>
          </CanvasObjectsProvider>
        </EditorProvider>
      </SabiCanvasProvider>
    </EditorQueryClient>
  );
};

export default EditorLayout;

