import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Menu,
  Undo2,
  Redo2,
  User,
  ChevronDown,
  Sun,
  Moon,
  MoreHorizontal,
  FileBox,
  PenLine,
  Loader2,
  Download
} from 'lucide-react';
import type { AppBarProps, SaveActionContext } from '@sabi-canvas/types/editor';
import { Button } from '@sabi-canvas/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@sabi-canvas/ui/tooltip';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel
} from '@sabi-canvas/ui/dropdown-menu';
import { cn } from '@sabi-canvas/lib/utils';
import { useIsMobile } from '@sabi-canvas/hooks/useMediaQuery';
import { useTheme } from '@sabi-canvas/providers/theme-provider';

/** For an AppBar used on its own, outside EditorLayout, which has no design to hand over. */
const NO_SAVE_ACTION_CONTEXT: SaveActionContext = {
  snapshot: () => Promise.reject(new Error('A snapshot is only available inside EditorLayout')),
  exportPages: () => Promise.reject(new Error('Pages can only be exported inside EditorLayout')),
};

export const AppBar: React.FC<AppBarProps> = ({
  start,
  logo,
  title = 'Untitled',
  onTitleChange,
  onMenuToggle,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  actions = [],
  saveAction,
  saveActionContext,
  downloadButton,
  centerContent,
  end,
  className,
  hideTitle = false,
  onThemeToggle,
}) => {
  const isMobile = useIsMobile();

  // While the host's save action works (it returned a promise), show a spinner and ignore further clicks
  const [saveBusy, setSaveBusy] = useState(false);
  const runSaveAction = async () => {
    if (!saveAction || saveBusy) return;
    const result = saveAction.onClick(saveActionContext ?? NO_SAVE_ACTION_CONTEXT);
    if (!(result instanceof Promise)) return;
    setSaveBusy(true);
    try {
      await result;
    } catch {
      // The host reports its own errors
    } finally {
      setSaveBusy(false);
    }
  };
  const { theme, setTheme } = useTheme();

  // DOM-based theme detection , reactive to host app theme changes (e.g. next-themes)
  const [domTheme, setDomTheme] = useState<'dark' | 'light'>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  );
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setDomTheme(document.documentElement.classList.contains('dark') ? 'dark' : 'light');
    });
    observer.observe(document.documentElement, { attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  const handleThemeToggle = onThemeToggle
    ? onThemeToggle
    : () => setTheme(theme === 'dark' ? 'light' : 'dark');

  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editValue, setEditValue] = useState(title);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isEditingTitle) {
      setEditValue(title);
    }
  }, [title, isEditingTitle]);

  const handleTitleClick = () => {
    setEditValue(title);
    setIsEditingTitle(true);
    // Focus happens via autoFocus on the input
  };

  const commitTitle = () => {
    const trimmed = editValue.trim() || 'Untitled';
    setIsEditingTitle(false);
    onTitleChange?.(trimmed);
  };

  const handleTitleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      commitTitle();
    } else if (e.key === 'Escape') {
      setIsEditingTitle(false);
      setEditValue(title);
    }
  };

  // Helper to find specific actions
  const downloadAction = actions.find(a => a.id === 'download');
  // Only one filled button: when the host's own action is the main one, Download steps back
  const downloadVariant = downloadButton?.variant
    ?? (saveAction && (saveAction.variant ?? 'outline') === 'default' ? 'outline' : 'default');
  const downloadOnPhoneBar = downloadButton?.phone === 'bar';
  const devActions = actions.filter(a => a.id.includes('json-dev'));
  const otherActions = actions.filter(a =>
    a.id !== 'download' &&
    a.id !== 'share' &&
    !a.id.includes('json-dev')
  );

  return (
    <motion.header
      initial={{ y: -60 }}
      animate={{ y: 0 }}
      className={cn(
        'sticky top-0 z-50 h-14 px-3 md:px-4',
        'flex items-center justify-between gap-2',
        'bg-card border-b border-panel-border',
        'shadow-editor-sm',
        className
      )}
    >
      {/* Left Section: Menu + Logo. Gives way first on narrow screens: the
          title shortens, the actions on the right always fit */}
      <div className="flex items-center gap-2 min-w-0 shrink">
        {/* The way out first, as full-screen dialogs have it */}
        {start}

        {onMenuToggle && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onMenuToggle}
            aria-label="Menu"
            className="h-9 w-9 text-muted-foreground hover:text-foreground hover:bg-toolbar-hover"
          >
            <Menu className="h-5 w-5" />
          </Button>
        )}

        {logo || (<></>)}

        {/* Title - editable inline */}
        {!hideTitle && (
          isEditingTitle ? (
            <input
              ref={inputRef}
              autoFocus
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={handleTitleKeyDown}
              className="font-medium text-sm px-2 py-1 rounded-md border border-input outline-hidden focus:ring-1 focus:ring-ring min-w-0 w-[120px] md:w-[200px] text-foreground bg-transparent"
              maxLength={80}
            />
          ) : (
            <button
              onClick={handleTitleClick}
              className="flex items-center gap-1 px-2 py-1 rounded-md hover:bg-toolbar-hover cursor-pointer transition-colors min-w-0"
            >
              <span className="font-medium text-sm truncate max-w-[120px] md:max-w-[200px] min-w-0">
                {title}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            </button>
          )
        )}
      </div>

      {/* Center Section: Optional content (e.g. mode toggle) */}
      {centerContent && (
        <div className="flex items-center justify-center shrink-0">
          {centerContent}
        </div>
      )}

      {/* Right Section: Actions */}
      <div className="flex items-center gap-1 shrink-0">
        {/* Undo/Redo - Always visible */}
        <div className="flex items-center">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={onUndo}
                disabled={!canUndo}
                className="h-9 w-9 text-muted-foreground hover:text-foreground hover:bg-toolbar-hover disabled:opacity-40"
              >
                <Undo2 className="h-4.5 w-4.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Undo (⌘Z)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={onRedo}
                disabled={!canRedo}
                className="h-9 w-9 text-muted-foreground hover:text-foreground hover:bg-toolbar-hover disabled:opacity-40"
              >
                <Redo2 className="h-4.5 w-4.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Redo (⌘⇧Z)</TooltipContent>
          </Tooltip>
        </div>

        {/* The host's own buttons, e.g. its assistant */}
        {end}

        {/* Action Rendering Logic */}
        {!isMobile ? (
          /* DESKTOP VIEW */
          <>
            {/* Save / Publish primary action */}
            {saveAction && (
              <Button
                variant={saveAction.variant ?? 'outline'}
                size="sm"
                onClick={runSaveAction}
                disabled={saveAction.disabled || saveBusy}
                aria-busy={saveBusy || undefined}
                className={cn('h-8 gap-1.5 px-3 text-xs font-medium', saveAction.className)}
              >
                {saveBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : saveAction.icon}
                <span>{saveAction.label}</span>
              </Button>
            )}

            {/* Standard Desktop Actions */}
            {downloadAction && (
              <Button
                variant={downloadVariant}
                size="sm"
                onClick={downloadAction.onClick}
                disabled={downloadAction.disabled}
                className="h-8 gap-1.5 px-3 text-xs font-medium"
              >
                {downloadAction.icon}
                <span>{downloadAction.label}</span>
              </Button>
            )}

            {/* Combined JSON Dev Actions */}
            {devActions.length > 0 && (
              <DropdownMenu>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9 text-muted-foreground hover:text-foreground hover:bg-toolbar-hover data-[state=open]:bg-toolbar-hover"
                      >
                        <FileBox className="h-4.5 w-4.5" />
                      </Button>
                    </DropdownMenuTrigger>
                  </TooltipTrigger>
                  <TooltipContent>JSON Dev Tools</TooltipContent>
                </Tooltip>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel>Developer Tools</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {devActions.map((action) => (
                    <DropdownMenuItem
                      key={action.id}
                      onClick={action.onClick}
                      disabled={action.disabled}
                      className="gap-2"
                    >
                      <span className="opacity-70">{action.icon}</span>
                      {action.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {/* Any other miscellaneous actions */}
            {otherActions.map((action) => (
              <Tooltip key={action.id}>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={action.onClick}
                    disabled={action.disabled}
                    className="h-9 w-9 text-muted-foreground hover:text-foreground hover:bg-toolbar-hover"
                  >
                    {action.icon}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{action.label}</TooltipContent>
              </Tooltip>
            ))}

          </>
        ) : (
          /* MOBILE VIEW */
          <>
            {/* Save / Publish primary action */}
            {saveAction && (
              <Button
                variant={saveAction.variant ?? 'outline'}
                size="sm"
                onClick={runSaveAction}
                disabled={saveAction.disabled || saveBusy}
                aria-busy={saveBusy || undefined}
                aria-label={saveAction.label}
                className={cn('h-8 gap-1.5 px-3 text-xs font-medium', saveAction.className)}
              >
                {saveBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : saveAction.icon || <PenLine className="h-4 w-4" />}
                <span className={saveAction.labelOnPhones ? undefined : 'hidden md:inline'}>{saveAction.label}</span>
              </Button>
            )}

            {/* Download in the bar, when the host asks for it */}
            {downloadAction && downloadOnPhoneBar && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={downloadAction.label}
                onClick={downloadAction.onClick}
                disabled={downloadAction.disabled}
                className="h-9 w-9 text-muted-foreground hover:text-foreground hover:bg-toolbar-hover"
              >
                {downloadAction.icon}
              </Button>
            )}

            {/* Mobile "More" Menu: Download (by default) and the other actions
                live here, so the bar keeps room for the main action */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="More"
                  className="h-9 w-9 text-muted-foreground hover:text-foreground hover:bg-toolbar-hover"
                >
                  <MoreHorizontal className="h-5 w-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {downloadAction && !downloadOnPhoneBar && (
                  <DropdownMenuItem
                    onClick={downloadAction.onClick}
                    disabled={downloadAction.disabled}
                    className="gap-2"
                  >
                    <Download className="h-4 w-4" />
                    {downloadAction.label}
                  </DropdownMenuItem>
                )}
                {otherActions.map((action) => (
                  <DropdownMenuItem
                    key={action.id}
                    onClick={action.onClick}
                    disabled={action.disabled}
                    className="gap-2 [&_svg]:h-4 [&_svg]:w-4"
                  >
                    {action.icon}
                    {action.label}
                  </DropdownMenuItem>
                ))}
                {((downloadAction && !downloadOnPhoneBar) || otherActions.length > 0) && <DropdownMenuSeparator />}

                {devActions.length > 0 && (
                  <>
                    <DropdownMenuLabel>JSON Dev Tools</DropdownMenuLabel>
                    {devActions.map((action) => (
                      <DropdownMenuItem
                        key={action.id}
                        onClick={action.onClick}
                        disabled={action.disabled}
                        className="gap-2"
                      >
                        <span className="opacity-70">{action.icon}</span>
                        {action.label}
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator />
                  </>
                )}

                {/* Theme Toggle (Mobile) */}
                <DropdownMenuItem
                  onClick={handleThemeToggle}
                  className="gap-2"
                >
                  {domTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  Toggle Theme
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}

        {/* Theme Toggle (Desktop Only as a standalone button) */}
        {!isMobile && (
          <Button
            variant="ghost"
            size="icon"
            onClick={handleThemeToggle}
            className="h-9 w-9 text-muted-foreground hover:text-foreground hover:bg-toolbar-hover"
          >
            {domTheme === 'dark'
              ? <Sun className="h-4.5 w-4.5" />
              : <Moon className="h-4.5 w-4.5" />
            }
            <span className="sr-only">Toggle theme</span>
          </Button>
        )}

        {/* User Avatar - Desktop Only */}
        {!isMobile && (
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 ml-1 rounded-full bg-primary text-white hover:opacity-90"
          >
            <User className="h-4 w-4" />
          </Button>
        )}
      </div>
    </motion.header>
  );
};

export default AppBar;

