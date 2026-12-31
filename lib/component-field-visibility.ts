/**
 * Conditional visibility by CMS field inside components
 *
 * A component doesn't know which collection it will be placed in, so its layers
 * can pick a field from any collection. The rule is checked against the CMS item
 * the component is placed in.
 */

import { findAllParentCollectionLayers, getCollectionVariable } from '@/lib/layer-utils';
import type { FieldGroup } from '@/lib/collection-field-utils';
import type { Collection, CollectionField, Layer, VisibilityConditionGroup } from '@/types';

/**
 * Add a group per collection to the fields a component's layer can use.
 * Collection lists and the layers inside them are checked against the list's own
 * items instead, so their fields are left as they are.
 */
export function addComponentFieldGroups(
  fieldGroups: FieldGroup[] | undefined,
  layer: Layer | null,
  componentLayers: Layer[],
  collections: Collection[],
  fieldsByCollectionId: Record<string, CollectionField[]>
): FieldGroup[] | undefined {
  if (!layer || getCollectionVariable(layer) || findAllParentCollectionLayers(componentLayers, layer.id).length > 0) {
    return fieldGroups;
  }

  const collectionGroups = collections
    .map((collection): FieldGroup => ({
      fields: fieldsByCollectionId[collection.id] ?? [],
      label: collection.name,
      source: 'collection',
    }))
    .filter((group) => group.fields.length > 0);

  return [...collectionGroups, ...(fieldGroups ?? [])];
}

/**
 * Leave out the rules that need a CMS item, for a component being edited on its
 * own: without an item its layers would disappear from the canvas.
 */
export function withoutItemFieldRules(
  groups: VisibilityConditionGroup[],
  globalsData: Record<string, string> | undefined
): VisibilityConditionGroup[] {
  return groups.filter((group) => !group.conditions?.some(
    (c) => c.source === 'collection_field' && !!c.fieldId && !(globalsData && c.fieldId in globalsData)
  ));
}
