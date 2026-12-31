/**
 * Parent filter for collection lists inside components
 *
 * A list in a component can show only the items linked to the CMS item the
 * component is placed in, e.g. a Hosts list in a card showing that show's hosts.
 * It is saved the same way as a list nested directly in another list, through
 * the collection variable's `source_field_*` properties.
 */

import { getInverseReferenceFields } from '@/lib/collection-utils';
import type { Collection, CollectionField, CollectionVariable } from '@/types';

/** A reference field connecting the list's collection to a possible parent */
export interface CollectionParentLink {
  fieldId: string;
  type: 'reference' | 'multi_reference' | 'inverse_reference';
  /** e.g. "Media: Hosts", or "Media (via Show)" when the list's own items hold the reference */
  label: string;
}

/** Every way the items of a collection can be linked to a parent item. */
export function getCollectionParentLinks(
  collectionId: string,
  fieldsByCollectionId: Record<string, CollectionField[]>,
  collections: Collection[]
): CollectionParentLink[] {
  const fromParent = getInverseReferenceFields(collectionId, fieldsByCollectionId, collections)
    .map(({ field, collection }): CollectionParentLink => ({
      fieldId: field.id,
      type: field.type as 'reference' | 'multi_reference',
      label: `${collection.name}: ${field.name}`,
    }));

  const fromList = (fieldsByCollectionId[collectionId] ?? []).flatMap((field): CollectionParentLink[] => {
    if (field.type !== 'reference' && field.type !== 'multi_reference') return [];
    const parent = collections.find((c) => c.id === field.reference_collection_id);
    return parent
      ? [{ fieldId: field.id, type: 'inverse_reference', label: `${parent.name} (via ${field.name})` }]
      : [];
  });

  return [...fromParent, ...fromList];
}

/** Turn the parent filter on with a link, or off with null. Sort, limit and filters are kept. */
export function setCollectionParentLink(
  collectionVariable: CollectionVariable,
  link: CollectionParentLink | null
): CollectionVariable {
  return {
    ...collectionVariable,
    source_field_id: link?.fieldId,
    source_field_type: link?.type,
    source_field_source: undefined,
    // Lists that depend on a parent item can't be paginated
    pagination: link ? undefined : collectionVariable.pagination,
  };
}
