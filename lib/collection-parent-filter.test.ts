import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getCollectionParentLinks, setCollectionParentLink } from './collection-parent-filter';
import type { Collection, CollectionField, CollectionVariable } from '@/types';

const collections = [
  { id: 'media', name: 'Media' },
  { id: 'hosts', name: 'Hosts' },
  { id: 'cities', name: 'Cities' },
] as Collection[];

const field = (id: string, collectionId: string, type: string, target: string | null = null) =>
  ({ id, name: id, collection_id: collectionId, type, reference_collection_id: target }) as CollectionField;

const fields = {
  media: [field('title', 'media', 'text'), field('hosted', 'media', 'multi_reference', 'hosts')],
  hosts: [field('name', 'hosts', 'text'), field('city', 'hosts', 'reference', 'cities')],
  cities: [],
};

test('finds links held by the parent and by the list items', () => {
  assert.deepEqual(getCollectionParentLinks('hosts', fields, collections), [
    { fieldId: 'hosted', type: 'multi_reference', label: 'Media: hosted' },
    { fieldId: 'city', type: 'inverse_reference', label: 'Cities (via city)' },
  ]);
  assert.deepEqual(getCollectionParentLinks('media', fields, collections), [
    { fieldId: 'hosted', type: 'inverse_reference', label: 'Hosts (via hosted)' },
  ]);
});

test('ignores references to collections that no longer exist', () => {
  assert.deepEqual(getCollectionParentLinks('hosts', { hosts: fields.hosts }, [collections[1]]), []);
});

test('turning the filter on and off keeps sort, limit and filters', () => {
  const list: CollectionVariable = { id: 'hosts', sort_by: 'name', limit: 3, filters: { groups: [] } };
  const [link] = getCollectionParentLinks('hosts', fields, collections);
  const on = setCollectionParentLink({ ...list, pagination: { enabled: true, mode: 'pages', items_per_page: 5 } }, link);
  assert.equal(on.source_field_id, 'hosted');
  assert.equal(on.source_field_type, 'multi_reference');
  assert.equal(on.pagination, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(setCollectionParentLink(on, null))), list);
});
