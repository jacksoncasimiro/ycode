/**
 * Convert a Block into a Section and back. Only the element type changes:
 * children, styles, CMS bindings and interactions stay as they are.
 */

import { findLayerById, findParentAndIndex } from '@/lib/layer-utils';
import type { Layer } from '@/types';

/** Labels the element library assigns by itself; they'd be wrong after converting. */
const AUTO_CONTAINER_LABELS = new Set(['Block', 'Section', 'Container', 'Columns', 'Rows', 'Grid']);

/** Tags that only repeat the element type, as opposed to one picked on purpose (header, nav…). */
const DEFAULT_CONTAINER_TAGS = new Set(['div', 'section']);

/**
 * Props that turn a Block into a Section or the reverse, or null for other layers.
 * A default tag is dropped so the HTML tag follows the new type; any other tag is kept.
 */
export function getSectionConversion(
  layer: Layer | null | undefined
): Partial<Pick<Layer, 'name' | 'settings' | 'customName'>> | null {
  if (!layer || layer.componentId || (layer.name !== 'div' && layer.name !== 'section')) return null;

  const { tag, ...otherSettings } = layer.settings || {};

  return {
    name: layer.name === 'div' ? 'section' : 'div',
    ...(tag && DEFAULT_CONTAINER_TAGS.has(tag) ? { settings: otherSettings } : {}),
    ...(layer.customName && AUTO_CONTAINER_LABELS.has(layer.customName) ? { customName: undefined } : {}),
  };
}

/**
 * Whether the conversion keeps the tree valid. Sections only live directly in
 * Body (or as the root of a component) and never contain another Section.
 */
export function canConvertSection(layers: Layer[], layerId: string): boolean {
  const layer = findLayerById(layers, layerId);
  if (!layer || !getSectionConversion(layer)) return false;
  if (layer.name === 'section') return true;

  const parent = findParentAndIndex(layers, layerId)?.parent;
  if (parent && parent.id !== 'body' && parent.name !== 'body') return false;

  const containsSection = (children: Layer[] = []): boolean =>
    children.some(child => child.name === 'section' || containsSection(child.children));
  return !containsSection(layer.children);
}
