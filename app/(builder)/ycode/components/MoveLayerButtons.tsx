'use client';

/** Layers panel buttons that move the selected layer one step. */

import { Button } from '@/components/ui/button';
import Icon from '@/components/ui/icon';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { canMoveLayerTo, requestLayerMove } from '@/lib/move-layer';
import { useEditorStore } from '@/stores/useEditorStore';
import type { Layer } from '@/types';

const MOVES = [
  { direction: 'up', label: 'Move up', icon: 'arrow-up', shortcut: '↑' },
  { direction: 'down', label: 'Move down', icon: 'arrow-down', shortcut: '↓' },
  { direction: 'out', label: 'Move out one level', icon: 'arrow-left', shortcut: '⌘←' },
  { direction: 'in', label: 'Move into the layer above', icon: 'arrow-right', shortcut: '⌘→' },
] as const;

export default function MoveLayerButtons({ layers }: { layers: Layer[] }) {
  const layerId = useEditorStore((state) => state.selectedLayerIds.length > 1 ? null : state.selectedLayerId);

  return MOVES.map(({ direction, label, icon, shortcut }) => (
    <Tooltip key={direction}>
      <TooltipTrigger asChild>
        <Button
          size="xs"
          variant="ghost"
          aria-label={label}
          disabled={!layerId || !canMoveLayerTo(layers, layerId, direction)}
          onClick={() => layerId && requestLayerMove(layerId, direction)}
        >
          <Icon name={icon} />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label} ({shortcut})</TooltipContent>
    </Tooltip>
  ));
}
