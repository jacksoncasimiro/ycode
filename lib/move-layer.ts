/**
 * Move a layer one step: among its siblings, out of its parent, or into the
 * layer above. It keeps its ID, so interactions and styles stay connected.
 */

import {
  canDeleteLayer, canHaveChildren, canMoveLayer, findLayerById, findParentAndIndex, resetBindingsAfterMove,
} from '@/lib/layer-utils';
import { FIXED_PARENT_LAYER_NAMES } from '@/lib/wrap-layers';
import type { Layer } from '@/types';

/**
 * `up` / `down`: swap with the previous / next sibling (same as the arrow keys).
 * `out`: right after its parent. `in`: last inside the layer directly above it.
 */
export type MoveLayerDirection = 'up' | 'down' | 'out' | 'in';

/** Window event handled by the builder, so every control shares one implementation. */
export const MOVE_LAYER_EVENT = 'moveLayer';

export interface MoveLayerDetail {
  layerId: string;
  direction: MoveLayerDirection;
}

export function requestLayerMove(layerId: string, direction: MoveLayerDirection) {
  window.dispatchEvent(new CustomEvent<MoveLayerDetail>(MOVE_LAYER_EVENT, {
    detail: { layerId, direction },
  }));
}

/** Layers whose direct children are limited to their own parts. */
const FIXED_CHILDREN_LAYER_NAMES = new Set([
  'table', 'thead', 'tbody', 'tr', 'slider', 'slides', 'slideNavigationWrapper',
  'slidePaginationWrapper', 'slideBullets', 'slideFraction', 'lightbox', 'localeSelector',
]);

interface MoveTarget {
  layer: Layer;
  parent: Layer;
  /** The layer that will hold the moved one, or the sibling to swap with. */
  target: Layer;
  /** The closest layer containing the whole change. */
  container: Layer;
}

function getMoveTarget(layers: Layer[], layerId: string, direction: MoveLayerDirection): MoveTarget | null {
  const location = findParentAndIndex(layers, layerId);
  const parent = location?.parent;
  const layer = parent?.children?.[location!.index];
  if (!parent || !layer) return null;

  if (direction === 'up' || direction === 'down') {
    const sibling = parent.children?.[location!.index + (direction === 'up' ? -1 : 1)];
    return sibling ? { layer, parent, target: sibling, container: parent } : null;
  }

  if (FIXED_PARENT_LAYER_NAMES.has(layer.name) || !canDeleteLayer(layer)) return null;

  const target = direction === 'out'
    ? findParentAndIndex(layers, parent.id)?.parent
    : parent.children?.[location!.index - 1];
  if (!target || FIXED_CHILDREN_LAYER_NAMES.has(target.name)) return null;
  if (!canHaveChildren(target, layer.name)) return null;
  if (layer.name === 'section' && target.name !== 'body') return null;
  if (!canMoveLayer(layers, layerId, target.id)) return null;

  return { layer, parent, target, container: direction === 'out' ? target : parent };
}

export function canMoveLayerTo(layers: Layer[], layerId: string, direction: MoveLayerDirection): boolean {
  return getMoveTarget(layers, layerId, direction) !== null;
}

/** Returns the new tree and the layer containing the change, or null when the move isn't allowed. */
export function moveLayerTo(
  layers: Layer[],
  layerId: string,
  direction: MoveLayerDirection
): { layers: Layer[]; container: Layer } | null {
  const move = getMoveTarget(layers, layerId, direction);
  if (!move) return null;
  const { layer, parent, target, container } = move;

  const replaceContainer = (children: Layer[], tree = layers): Layer[] => tree.map(node => {
    if (node.id === container.id) return { ...container, children };
    return node.children?.length ? { ...node, children: replaceContainer(children, node.children) } : node;
  });

  if (direction === 'up' || direction === 'down') {
    const swapped = replaceContainer((parent.children || []).map(child => (
      child.id === layerId ? target : child.id === target.id ? layer : child
    )));
    return { layers: swapped, container: findLayerById(swapped, container.id)! };
  }

  const withoutLayer = (parent.children || []).filter(child => child.id !== layerId);
  const children = direction === 'out'
    ? (target.children || []).flatMap(child => (
      child.id === parent.id ? [{ ...parent, children: withoutLayer }, layer] : [child]
    ))
    : withoutLayer.map(child => (
      // Open the target, so the moved layer stays visible in the Layers panel
      child.id === target.id ? { ...target, open: true, children: [...(target.children || []), layer] } : child
    ));

  // CMS bindings that the new position can't resolve are reset, as when dragging
  const moved = resetBindingsAfterMove(replaceContainer(children), layerId);
  return { layers: moved, container: findLayerById(moved, container.id)! };
}
