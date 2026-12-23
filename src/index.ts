/**
 * Sabi Canvas , Public API
 *
 * A powerful, open-source canvas design editor framework
 * built with React and Konva.
 *
 * @packageDocumentation
 */

import './styles.css';

// ─── Main Entry Component ─────────────────────────────────────────────────────
export { EditorLayout } from './components/EditorLayout';

// ─── Config Provider ──────────────────────────────────────────────────────────
export { SabiCanvasProvider, useSabiCanvasConfig, getSabiCanvasConfig } from './contexts/SabiCanvasConfigContext';
export type {
  SabiCanvasConfig,
  SabiCanvasAIConfig,
  SabiCanvasAIProviderConfig,
  SabiCanvasProviderProps,
  SabiCanvasUploadedImage,
  SabiCanvasThumbnailConfig,
} from './contexts/SabiCanvasConfigContext';

// ─── Top-level Editor Components ──────────────────────────────────────────────
export { AppBar } from './components/AppBar';
export { BottomToolbar } from './components/BottomToolbar';
export { DesktopToolbar } from './components/DesktopToolbar';
export { EditorDrawer } from './components/EditorDrawer';
export { Toolbar, defaultTools } from './components/Toolbar';
export { PropertyPanel } from './components/PropertyPanel';
export { EffectsPanel } from './components/EffectsPanel';
export { CanvasContainer } from './components/CanvasContainer';
export { EditorDialog } from './components/EditorDialog';
export { DownloadDialog } from './components/DownloadDialog';
export { RemoveBgDialog } from './components/RemoveBgDialog';

// ─── Panels ───────────────────────────────────────────────────────────────────
export {
  BackgroundPanel,
  ElementsPanel,
  LayersPanel,
  MyFontsPanel,
  PhotosPanel,
  ProjectsPanel,
  ResizePanel,
  TemplatesPanel,
  sizePresets,
} from './components/panels';
export type { SizePreset } from './components/panels';

// ─── Canvas Components ────────────────────────────────────────────────────────
export {
  EditorCanvas,
  SafeArea,
  SafeAreaOverlay,
  CanvasShape,
  CanvasImage,
  CanvasTransformer,
  CanvasObjects,
  CursorModeToggle,
  ContextualToolbar,
} from './components/canvas';

// ─── Contexts & Providers ─────────────────────────────────────────────────────
export { EditorProvider, useEditor } from './contexts/EditorContext';
export { CanvasObjectsProvider, useCanvasObjects } from './contexts/CanvasObjectsContext';
export { CustomFontsProvider, useCustomFonts } from './contexts/CustomFontsContext';

// ─── Your own AI assistant ────────────────────────────────────────────────────
export { useDesignAgent } from './agent/DesignAgentContext';
export { PromptField } from './components/PromptField';
export type { PromptFieldProps } from './components/PromptField';
export { designTools } from './agent/tools';
export type {
  DesignAgent,
  DesignCheckpoint,
  DesignToolDefinition,
  DesignToolName,
  DesignToolResult,
  ChangeDesignInput,
  DesignItem,
  DesignItemInput,
} from './agent/types';

// ─── Hooks ────────────────────────────────────────────────────────────────────
export { useCanvasActions } from './hooks/useCanvasActions';
export { useCanvasExport, renderStageArea } from './hooks/useCanvasExport';
export type { RenderStageAreaOptions } from './hooks/useCanvasExport';
export { loadAllProjects, getProject, saveProject, deleteProject, getLastProjectId, setLastProjectId } from './hooks/useProjectManager';
export { useAutoSave } from './hooks/useAutoSave';
export type { UseAutoSaveResult } from './hooks/useAutoSave';
export { useSelectedObject } from './hooks/useSelectedObject';
export { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
export { useSmartAlignment } from './hooks/useSmartAlignment';
export { usePanZoom } from './hooks/usePanZoom';
export { useStageResize } from './hooks/useStageResize';
export { useDragDropImages } from './hooks/useDragDropImages';
export { useImageUpload } from './hooks/useImageUpload';
export { useBackgroundRemoval } from './hooks/useBackgroundRemoval';
export { useAIWrite } from './hooks/useAIWrite';
export { usePixabayGraphics } from './hooks/usePixabayGraphics';
export { usePhotosQuery } from './hooks/usePhotosQuery';
export { useIconsQuery } from './hooks/useIconsQuery';
export { useRecentUploads } from './hooks/useRecentUploads';
export { useMediaQuery, useBreakpoint, useIsMobile, useIsTablet, useIsDesktop } from './hooks/useMediaQuery';
export { useDebounce } from './hooks/use-debounce';
export { useTemplateSource, useTemplateList, useTemplateFilters, useTemplateDesignLoader, templateQueryKeys } from './hooks/useTemplates';
export { useApplyTemplate } from './hooks/useApplyTemplate';
export type { ApplyTemplateResult, ApplyTemplateOptions } from './hooks/useApplyTemplate';

// ─── Types ────────────────────────────────────────────────────────────────────
export type {
  // Editor state
  EditorState,
  EditorContextValue,
  EditorTheme,
  EditorMode,
  SidebarPanelId,
  InteractionMode as EditorInteractionMode,
  AppBarProps,
  AppBarAction,
  AppBarSaveAction,
  DownloadButtonOptions,
  SaveActionContext,
  EditorApi,
  EditorSaveState,
  ExportPagesOptions,
  ExportedPage,
  TouchSelectionOptions,
  EditorCustomTool,
  EditorSelectionTool,
  EditorSidePanel,
  ToolbarProps,
  ToolItem,
  EditorDrawerProps,
  PropertyPanelProps,
  CanvasContainerProps,
  EditorDialogProps,
  BREAKPOINTS,
  LAYOUT_RULES,
} from './types/editor';

export type {
  // Canvas objects
  CanvasObject,
  BaseCanvasObject,
  PrintAreaObject,
  TextObject,
  ImageObject,
  GroupObject,
  TableObject,
  TextSpan,
  TableCell,
} from './types/canvas-objects';

export type {
  // Canvas config
  StageConfig,
  ViewportDimensions,
  PanZoomState,
  TouchState,
  InteractionMode,
  EditorCanvasProps,
  SafeAreaProps,
} from './types/canvas';

export { DEFAULT_STAGE_CONFIG, ZOOM_CONFIG, PRINT_PRESETS } from './types/canvas';

export type { CanvasPage, CanvasBackground } from './types/pages';
export type { Project, ProjectPage } from './types/project';
export type { CustomFont } from './types/custom-fonts';
export type {
  // Templates
  SabiCanvasTemplatesConfig,
  TemplateSource,
  TemplateSummary,
  TemplateCategoryRef,
  TemplateDesign,
  TemplateContent,
  TemplatePageContent,
  TemplateFilters,
  TemplateFilterGroup,
  TemplateFilterOption,
  TemplateFilterState,
  TemplateSorting,
  TemplateSortOption,
  TemplateListQuery,
  TemplateListResult,
  TemplateRequestContext,
  TemplatesPanelProps,
} from './types/design-templates';

// ─── Templates ────────────────────────────────────────────────────────────────
export {
  createSabiCanvasTemplateSource,
  getDefaultTemplateSource,
  SABI_CANVAS_TEMPLATES_URL,
  SabiCanvasApiError,
} from './lib/templates/sabiCanvasTemplateSource';
export type { SabiCanvasTemplateSourceOptions } from './lib/templates/sabiCanvasTemplateSource';

// ─── Print on demand ──────────────────────────────────────────────────────────
export {
  createMockupProject,
  replaceMockupPicture,
  analyzePrintDesign,
  customerObjects,
  printAreaOf,
  printPixels,
  withMockup,
  placeDesignOnProduct,
  isBlankBackground,
  pageBackgroundItem,
  fitPageInArea,
  coverCrop,
  loadPictureSize,
  INCHES_PER,
  MOCKUP_PICTURE_NAME,
} from './lib/printOnDemand';
export type {
  MockupSide,
  MockupProjectOptions,
  PrintAreaFractions,
  PrintSpec,
  PrintIssue,
  PrintIssueKind,
  AnalyzePrintOptions,
  MockupChange,
  DesignPageSource,
} from './lib/printOnDemand';
export {
  composeRealisticMockup,
  readMockupLight,
  readPictureLight,
  readPlacedPictureLight,
  mockupLightOverlays,
  loadReadablePicture,
  resolveMockupRealism,
  changesShape,
  DEFAULT_MOCKUP_REALISM,
} from './lib/mockupRealism';
export type { MockupRealism, MockupLightMap, ComposeMockupOptions } from './lib/mockupRealism';

// ─── Utilities ────────────────────────────────────────────────────────────────
export { cn } from './lib/utils';
export { convertPolotnoDesign, importPolotnoDesign } from './lib/polotnoConverter';
export type {
  PolotnoImportResult,
  PolotnoImportError,
  PolotnoImportOptions,
  PolotnoFontSource,
  PolotnoFontFile,
} from './lib/polotnoConverter';
export { loadFontFamily, getFontFallbackStack, isFontLoaded, preloadFonts } from './lib/fontLoader';
export { getGoogleFontCatalog, getFontDefinition, GOOGLE_FONT_CATALOG } from './lib/fontCatalog';
export { spansToHtml, spansToPlainText } from './lib/richText';
export { extractSvgPalette, applySvgColorReplacements } from './lib/svgColorUtils';

// ─── Config ───────────────────────────────────────────────────────────────────
export { shapeCategories, getAllShapes, getShapeById } from './config/shapesConfig';
