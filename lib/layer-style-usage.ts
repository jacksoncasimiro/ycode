/**
 * Where layer styles are used, from what the builder has loaded.
 */

import { getStyleIds } from '@/lib/layer-style-resolve';
import type { Layer } from '@/types';

/** A page or component to look through. Components pass one layer tree per variant. */
export interface LayerStyleUsageSource {
  type: 'page' | 'component';
  id: string;
  name: string;
  trees: Array<{ variantId?: string; layers: Layer[] }>;
}

export interface LayerStyleUsagePlace {
  type: 'page' | 'component';
  id: string;
  name: string;
  /** Number of layers using the style */
  count: number;
  /** The first of those layers, so it can be opened */
  layerId: string;
  variantId?: string;
}

/** Styles in a layer's stack, plus the ones on its rich text elements */
function getUsedStyleIds(layer: Layer): Set<string> {
  const ids = new Set(getStyleIds(layer));
  for (const textStyle of Object.values(layer.textStyles ?? {})) {
    if (textStyle.styleId) ids.add(textStyle.styleId);
  }
  return ids;
}

/** Every style's places of use by style id. Unused styles are left out. */
export function getLayerStyleUsage(sources: LayerStyleUsageSource[]): Map<string, LayerStyleUsagePlace[]> {
  const usage = new Map<string, LayerStyleUsagePlace[]>();

  for (const { type, id, name, trees } of sources) {
    const places = new Map<string, LayerStyleUsagePlace>();

    const visit = (layers: Layer[], variantId?: string) => {
      for (const layer of layers) {
        for (const styleId of getUsedStyleIds(layer)) {
          const place = places.get(styleId);
          if (place) place.count += 1;
          else places.set(styleId, { type, id, name, count: 1, layerId: layer.id, variantId });
        }
        // A component's own layers are counted under the component
        if (layer.children && !layer.componentId) visit(layer.children, variantId);
      }
    };
    for (const { layers, variantId } of trees) visit(layers, variantId);

    for (const [styleId, place] of places) {
      usage.set(styleId, [...(usage.get(styleId) ?? []), place]);
    }
  }

  return usage;
}

/** "2 pages and 1 component", or null when unused */
export function describeLayerStyleUsage(places: LayerStyleUsagePlace[]): string | null {
  const parts = (['page', 'component'] as const)
    .map((type) => [places.filter((place) => place.type === type).length, type] as const)
    .filter(([count]) => count > 0)
    .map(([count, noun]) => `${count} ${noun}${count === 1 ? '' : 's'}`);
  return parts.length > 0 ? parts.join(' and ') : null;
}
