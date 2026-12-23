import { createContext, useContext } from 'react';
import type { DesignAgent } from './types';

export const DesignAgentContext = createContext<DesignAgent | null>(null);

/**
 * What an assistant can do with the open design. Use it inside the editor: in
 * a side panel (`sidePanels`), a custom tool or the editor's children.
 * Outside, use `editorRef.current.agent`.
 */
export function useDesignAgent(): DesignAgent {
  const agent = useContext(DesignAgentContext);
  if (!agent) throw new Error('useDesignAgent must be used inside EditorLayout, e.g. in a side panel');
  return agent;
}
