import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@sabi-canvas/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@sabi-canvas/ui/tooltip';
import { cn } from '@sabi-canvas/lib/utils';
import { useEditor } from '@sabi-canvas/contexts/EditorContext';
import type { EditorSidePanel } from '@sabi-canvas/types/editor';

const DEFAULT_WIDTH = 380;
const DEFAULT_PHONE_HEIGHT = '58dvh';

/**
 * The host's own panels, docked: beside the canvas, or below it on phones.
 * The canvas shrinks to make room, so a design can be watched while an
 * assistant works on it. One shows at a time; those opened before stay
 * mounted, so what they were doing carries on.
 */
export const SidePanels: React.FC = () => {
  const { sidePanels, openSidePanelId, setOpenSidePanel } = useEditor();
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    if (openSidePanelId) setOpened((before) => (before.has(openSidePanelId) ? before : new Set(before).add(openSidePanelId)));
  }, [openSidePanelId]);

  return (
    <>
      {sidePanels.filter((panel) => panel.id === openSidePanelId || opened.has(panel.id)).map((panel) => (
        <DockedPanel key={panel.id} panel={panel} isOpen={panel.id === openSidePanelId} onClose={() => setOpenSidePanel(null)} />
      ))}
    </>
  );
};

const DockedPanel: React.FC<{ panel: EditorSidePanel; isOpen: boolean; onClose: () => void }> = ({ panel, isOpen, onClose }) => {
  const { panel: Content, title, label, width = DEFAULT_WIDTH, phoneHeight = DEFAULT_PHONE_HEIGHT } = panel;
  return (
    <aside
      hidden={!isOpen}
      aria-label={label}
      // Typing and pressing keys here is about the panel, never the selected items
      data-disable-shortcuts="true"
      style={{ '--side-panel-width': `${width}px`, '--side-panel-height': phoneHeight } as React.CSSProperties}
      className={cn(
        'relative z-10 w-full shrink-0 flex-col overflow-hidden bg-card text-card-foreground',
        'h-(--side-panel-height) border-t border-panel-border',
        'md:h-full md:w-(--side-panel-width) md:max-w-[55%] md:border-l md:border-t-0',
        isOpen ? 'flex' : 'hidden',
      )}
    >
      {title !== null && (
        <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-panel-border px-4">
          <h3 className="min-w-0 truncate text-sm font-semibold">{title ?? label}</h3>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close" className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col">
        <Content onClose={onClose} />
      </div>
    </aside>
  );
};

/** The top-bar buttons that open the host's side panels. */
export const SidePanelButtons: React.FC = () => {
  const { sidePanels, openSidePanelId, setOpenSidePanel } = useEditor();

  return (
    <>
      {sidePanels.map((panel) => {
        const isOpen = panel.id === openSidePanelId;
        const toggle = () => setOpenSidePanel(isOpen ? null : panel.id);
        if (panel.renderButton) return <React.Fragment key={panel.id}>{panel.renderButton({ isOpen, toggle })}</React.Fragment>;
        if (panel.button === false) return null;
        const { variant = 'outline', labelOnPhones = false, className } = panel.button ?? {};
        return (
          <Tooltip key={panel.id}>
            <TooltipTrigger asChild>
              <Button
                variant={variant}
                size="sm"
                onClick={toggle}
                aria-pressed={isOpen}
                aria-label={panel.label}
                className={cn('h-8 gap-1.5 px-3 text-xs font-medium', isOpen && variant !== 'default' && 'bg-toolbar-hover', className)}
              >
                {panel.icon}
                <span className={panel.icon && !labelOnPhones ? 'hidden md:inline' : undefined}>{panel.label}</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>{isOpen ? `Close ${panel.label}` : panel.label}</TooltipContent>
          </Tooltip>
        );
      })}
    </>
  );
};
