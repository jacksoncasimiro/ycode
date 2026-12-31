import { useMemo } from 'react';

import { useDesignPanelSource } from '@/lib/design-property-source-context';
import { getDesignPropertyStatus, type DesignPropertyStatus } from '@/lib/design-property-status';
import { useEditorStore } from '@/stores/useEditorStore';

/** Text color of a setting by where its value comes from; an unset one keeps its own */
export const DESIGN_ORIGIN_CLASSES: Record<DesignPropertyStatus['origin'], string> = {
  none: '',
  here: 'text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300',
  elsewhere: 'text-orange-600 hover:text-orange-500 dark:text-orange-400 dark:hover:text-orange-300',
};

const NOT_SET: DesignPropertyStatus = { origin: 'none', isOverride: false, propertiesSetHere: [] };

/** Where the value of a setting comes from, for the active breakpoint and state */
export function useDesignPropertyStatus(properties: readonly string[]): DesignPropertyStatus {
  const source = useDesignPanelSource();
  const breakpoint = useEditorStore((s) => s.activeBreakpoint);
  const uiState = useEditorStore((s) => s.activeUIState);
  const key = properties.join(' ');

  return useMemo(
    () => (source ? getDesignPropertyStatus(key.split(' '), source, breakpoint, uiState) : NOT_SET),
    [source, key, breakpoint, uiState],
  );
}
