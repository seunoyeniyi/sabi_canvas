import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Loader2, Square } from 'lucide-react';
import { Button } from '@sabi-canvas/ui/button';
import { cn } from '@sabi-canvas/lib/utils';

export interface PromptFieldProps {
  /** The person sent what they typed. The field empties itself. */
  onSend: (text: string) => void;
  /** In the empty field. Default `Describe the change…`. */
  placeholder?: string;
  /** The field's name for screen readers. Default: the placeholder. */
  label?: string;
  /** Your AI is working: sending waits, and the button stops it when `onStop` is given. */
  busy?: boolean;
  onStop?: () => void;
  /** Shown with a spinner while busy, e.g. `Changing the colours`. */
  status?: React.ReactNode;
  /** Ready-made requests under the empty field. A click puts one in the field, to adjust and send. */
  suggestions?: (string | { label: string; text: string })[];
  /** Sends a clicked suggestion at once instead. Default `false`. */
  sendSuggestions?: boolean;
  /** At the bottom left of the field, e.g. a model menu. */
  toolbar?: React.ReactNode;
  /** Above the field, e.g. what your AI answered, with an Undo. */
  children?: React.ReactNode;
  /** Puts the cursor in the field when it opens. Never on touch screens, where the keyboard would cover the design. Default `true`. */
  autoFocus?: boolean;
  className?: string;
}

/**
 * A small prompt to type a request in: for a `selectionTools` panel, or
 * anywhere else your AI is asked for something. It only collects the words;
 * what happens with them is yours (see `useDesignAgent`).
 */
export const PromptField: React.FC<PromptFieldProps> = ({
  onSend,
  placeholder = 'Describe the change…',
  label = placeholder,
  busy = false,
  onStop,
  status,
  suggestions = [],
  sendSuggestions = false,
  toolbar,
  children,
  autoFocus = true,
  className,
}) => {
  const [value, setValue] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (autoFocus && !window.matchMedia('(hover: none), (pointer: coarse)').matches) field.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  // As tall as its words, up to a few lines
  useEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 140)}px`;
  }, [value]);

  const send = (text: string) => {
    if (!text.trim() || busy) return;
    onSend(text.trim());
    setValue('');
  };

  const pick = (text: string) => {
    if (sendSuggestions) return send(text);
    setValue(text);
    const element = field.current;
    // The keyboard would cover the design on touch screens: there the person taps the field, or just sends
    if (!element || window.matchMedia('(hover: none), (pointer: coarse)').matches) return;
    requestAnimationFrame(() => {
      element.focus({ preventScroll: true });
      element.setSelectionRange(element.value.length, element.value.length);
    });
  };

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {children}
      {busy && (
        <div role="status" className="flex min-w-0 items-center gap-2 px-1 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
          <span className="min-w-0 truncate">{status ?? 'Working…'}</span>
        </div>
      )}
      <form
        className="rounded-lg border border-input bg-background transition-colors focus-within:border-foreground/40"
        onSubmit={(event) => {
          event.preventDefault();
          send(value);
        }}
      >
        <textarea
          ref={field}
          rows={1}
          value={value}
          aria-label={label}
          placeholder={placeholder}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              send(value);
            }
          }}
          // 16px on phones: anything smaller makes them zoom in
          className="block w-full resize-none bg-transparent px-3 pt-2.5 pb-1 text-base text-foreground outline-hidden placeholder:text-muted-foreground md:text-sm"
        />
        <div className="flex items-center gap-1 p-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1">{toolbar}</div>
          {busy && onStop ? (
            <Button type="button" size="icon" variant="secondary" aria-label="Stop" className="h-8 w-8 shrink-0" onClick={onStop}>
              <Square className="h-3.5 w-3.5 fill-current" />
            </Button>
          ) : (
            <Button type="submit" size="icon" aria-label="Send" disabled={!value.trim() || busy} className="h-8 w-8 shrink-0">
              <ArrowUp className="h-4 w-4" />
            </Button>
          )}
        </div>
      </form>
      {!busy && !value && suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {suggestions.map((suggestion) => {
            const { label: name, text } = typeof suggestion === 'string' ? { label: suggestion, text: suggestion } : suggestion;
            return (
              <Button key={name} type="button" variant="outline" size="sm" className="h-8 px-2.5 text-xs font-normal" onClick={() => pick(text)}>
                {name}
              </Button>
            );
          })}
        </div>
      )}
    </div>
  );
};
