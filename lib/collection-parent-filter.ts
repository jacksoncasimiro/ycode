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
  /** "Media → Hosts": the collection holding the reference field comes first */
  label: string;
}

/** Every way the items of a collection can be linked to a parent item. */
export function getCollectionParentLinks(
  collectionId: string,
  fieldsByCollectionId: Record<string, CollectionField[]>,
  collections: Collection[]
): CollectionParentLink[] {
  const listName = collections.find((c) => c.id === collectionId)?.name ?? '';

  const fromParent = getInverseReferenceFields(collectionId, fieldsByCollectionId, collections)
    .map(({ field, collection }) => ({
      fieldId: field.id,
      type: field.type as 'reference' | 'multi_reference',
      fieldName: field.name,
      label: `${collection.name} → ${listName}`,
    }));

  const fromList = (fieldsByCollectionId[collectionId] ?? []).flatMap((field) => {
    if (field.type !== 'reference' && field.type !== 'multi_reference') return [];
    const parent = collections.find((c) => c.id === field.reference_collection_id);
    return parent
      ? [{
        fieldId: field.id,
        type: 'inverse_reference' as const,
        fieldName: field.name,
        label: `${listName} → ${parent.name}`,
      }]
      : [];
  });

  const links = [...fromParent, ...fromList];

  // Several fields can connect the same two collections: tell those apart by field name
  return links.map(({ fieldName, label, ...link }) => ({
    ...link,
    label: links.filter((other) => other.label === label).length > 1 ? `${label} (${fieldName})` : label,
  }));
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
