/**
 * Duplicate Component Utilities
 *
 * Builds the payload for a copy of a component: every variant with fresh layer
 * ids, plus its variables and folder. Variable ids are kept, since the layers
 * and any overrides inside them refer to variables by id within the component.
 */

import { regenerateIdsWithInteractionRemapping } from '@/lib/layer-utils';
import { generateId } from '@/lib/utils';
import type { Component, ComponentVariant, Layer } from '@/types';

export type ComponentCopyPayload = Pick<Component, 'name' | 'layers' | 'variables' | 'folder'> & {
  variants: ComponentVariant[];
};

/** "Card" becomes "Card copy", then "Card copy 2", "Card copy 3"… */
export function getComponentCopyName(name: string, existingNames: string[]): string {
  const taken = new Set(existingNames);
  const base = `${name} copy`;
  let candidate = base;
  for (let n = 2; taken.has(candidate); n += 1) candidate = `${base} ${n}`;
  return candidate;
}

/**
 * @param getVariantLayers Latest layers for a variant, so unsaved edits are copied too
 */
export function buildComponentCopy(
  component: Component,
  existingNames: string[],
  getVariantLayers: (variant: ComponentVariant) => Layer[] = (variant) => variant.layers
): ComponentCopyPayload {
  const source: ComponentVariant[] = component.variants?.length
    ? component.variants
    : [{ id: '', name: 'Default', layers: component.layers ?? [] }];

  const variants = source.map((variant) => ({
    id: generateId('cmpvar'),
    name: variant.name,
    layers: structuredClone(getVariantLayers(variant) ?? []).map(regenerateIdsWithInteractionRemapping),
  }));

  return {
    name: getComponentCopyName(component.name, existingNames),
    layers: variants[0].layers,
    variants,
    variables: component.variables ? structuredClone(component.variables) : undefined,
    folder: component.folder ?? null,
  };
}
