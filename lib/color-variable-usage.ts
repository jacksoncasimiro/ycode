/**
 * Where a color variable is used, from what the builder has loaded.
 */

import type { Component, Layer, LayerStyle } from '@/types';

export interface ColorVariableUsage {
  pages: number;
  components: number;
  styles: number;
}

interface ColorVariableUsageSources {
  pages: Array<{ layers?: Layer[] | null } | null | undefined>;
  components: Component[];
  styles: LayerStyle[];
}

/** Layers and styles refer to a color variable as `var(--<id>)`, in classes and design values. */
export function getColorVariableUsage(
  variableId: string,
  { pages, components, styles }: ColorVariableUsageSources
): ColorVariableUsage {
  const needle = `var(--${variableId})`;
  const uses = (value: unknown) => (JSON.stringify(value) ?? '').includes(needle);

  return {
    pages: pages.filter((page) => uses(page?.layers)).length,
    components: components.filter((c) => uses([c.layers, c.variants])).length,
    styles: styles.filter(uses).length,
  };
}

/** "2 pages and 1 component", or null when unused */
export function describeColorVariableUsage({ pages, components, styles }: ColorVariableUsage): string | null {
  const parts = ([[pages, 'page'], [components, 'component'], [styles, 'layer style']] as const)
    .filter(([count]) => count > 0)
    .map(([count, noun]) => `${count} ${noun}${count === 1 ? '' : 's'}`);

  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}
