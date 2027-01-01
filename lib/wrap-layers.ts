/**
 * Wrap layers in a new Block, keeping the layers themselves (IDs, styles,
 * CMS bindings and interactions) untouched.
 */

import { canDeleteLayer, findLayerById, findParentAndIndex } from '@/lib/layer-utils';
import { getLayerFromTemplate } from '@/lib/templates/blocks';
import type { Layer } from '@/types';

/** Layers that only work as a direct child of a specific parent. */
export const FIXED_PARENT_LAYER_NAMES = new Set([
  'body', 'thead', 'tbody', 'tr', 'th', 'td', 'option', 'slides', 'slide', 'slideBullet',
]);

export interface WrapLayersResult {
  /** The full tree with the wrapper in place. */
  layers: Layer[];
  wrapper: Layer;
  /** The updated parent of the wrapper, or null when it sits at the root. */
  parent: Layer | null;
}

/**
 * Resolve which layers a wrap applies to, in tree order. Layers nested inside
 * another selected layer move along with it, so they are dropped.
 * Returns an empty array when the layers can't be wrapped together.
 */
export function getWrappableLayers(layers: Layer[], layerIds: string[]): Layer[] {
  const selected = layerIds
    .map(id => findLayerById(layers, id))
    .filter((layer): layer is Layer => !!layer);
  const outermost = selected.filter(
    layer => !selected.some(other => other.id !== layer.id && findLayerById(other.children || [], layer.id))
  );
  if (outermost.length === 0) return [];
  if (outermost.some(layer => FIXED_PARENT_LAYER_NAMES.has(layer.name) || !canDeleteLayer(layer))) return [];

  const ids = new Set(outermost.map(layer => layer.id));
  const location = findParentAndIndex(layers, outermost[0].id);
  const siblings = (location?.parent ? location.parent.children : layers) || [];
  const wrappable = siblings.filter(layer => ids.has(layer.id));

  return wrappable.length === ids.size ? wrappable : [];
}

/** Wrap sibling layers in a new Block at the position of the first one. */
export function wrapLayersInBlock(layers: Layer[], layerIds: string[]): WrapLayersResult | null {
  const wrapped = getWrappableLayers(layers, layerIds);
  if (wrapped.length === 0) return null;

  const block = getLayerFromTemplate('div', { children: wrapped });
  if (!block) return null;

  // A full-width layer would otherwise shrink to its content inside the block
  const isFullWidth = wrapped.some(layer => layer.design?.sizing?.width === '100%');
  const wrapper: Layer = isFullWidth
    ? {
      ...block,
      classes: [...(Array.isArray(block.classes) ? block.classes : [block.classes]), 'w-[100%]'],
      design: { ...block.design, sizing: { isActive: true, width: '100%' } },
    }
    : block;

  const ids = new Set(wrapped.map(layer => layer.id));
  const wrapSiblings = (siblings: Layer[]): Layer[] =>
    siblings.flatMap(layer => {
      if (layer.id === wrapped[0].id) return [wrapper];
      return ids.has(layer.id) ? [] : [layer];
    });

  const location = findParentAndIndex(layers, wrapped[0].id);
  if (!location?.parent) {
    return { layers: wrapSiblings(layers), wrapper, parent: null };
  }

  const parent: Layer = { ...location.parent, children: wrapSiblings(location.parent.children || []) };
  const replaceParent = (tree: Layer[]): Layer[] =>
    tree.map(layer => {
      if (layer.id === parent.id) return parent;
      return layer.children?.length ? { ...layer, children: replaceParent(layer.children) } : layer;
    });

  return { layers: replaceParent(layers), wrapper, parent };
}
