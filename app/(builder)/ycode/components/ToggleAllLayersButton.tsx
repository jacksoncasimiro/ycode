'use client';

/**
 * Layers panel button that expands or collapses the whole tree.
 * Runs the same toggle as the Option + L shortcut (see LayersTree), which
 * collapses everything below the first level.
 */

import { useMemo } from 'react';
import { Button } from '@/components/ui/button';
import Icon from '@/components/ui/icon';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { Layer } from '@/types';

/** Visit every layer with children below the first level until one matches. */
function someNestedParent(layers: Layer[], matches: (layer: Layer) => boolean): boolean {
  return layers.some(layer => (layer.children || []).some(child =>
    !!child.children?.length && (matches(child) || someNestedParent([child], matches))
  ));
}

export default function ToggleAllLayersButton({ layers }: { layers: Layer[] }) {
  const canToggle = useMemo(() => someNestedParent(layers, () => true), [layers]);
  const isAnyExpanded = useMemo(() => someNestedParent(layers, layer => layer.open !== false), [layers]);
  const label = isAnyExpanded ? 'Collapse all layers' : 'Expand all layers';

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size="xs"
          variant="ghost"
          aria-label={label}
          disabled={!canToggle}
          onClick={() => window.dispatchEvent(new CustomEvent('toggleCollapseAllLayers'))}
        >
          <Icon name={isAnyExpanded ? 'collapse' : 'expand'} />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label} (⌥L)</TooltipContent>
    </Tooltip>
  );
}
