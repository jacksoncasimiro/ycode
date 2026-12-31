import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addComponentFieldGroups, withoutItemFieldRules } from './component-field-visibility';
import { evaluateVisibility } from './layer-utils';
import type { Collection, CollectionField, Layer, VisibilityConditionGroup } from '@/types';

const collections = [
  { id: 'media', name: 'Media' },
  { id: 'hosts', name: 'Hosts' },
  { id: 'empty', name: 'Empty' },
] as Collection[];
const field = (id: string, collectionId: string, type: string) =>
  ({ id, name: id, collection_id: collectionId, type }) as CollectionField;
const fields = {
  media: [field('title', 'media', 'text'), field('website', 'media', 'link')],
  hosts: [field('name', 'hosts', 'text')],
};
const globals = [{ label: 'Global variables', fields: [field('project', '__globals__', 'text')] }];

const inList = { id: 'in-list', name: 'text' } as Layer;
const list = { id: 'list', name: 'div', variables: { collection: { id: 'hosts' } }, children: [inList] } as unknown as Layer;
const button = { id: 'button', name: 'div' } as Layer;
const layers = [{ id: 'root', name: 'div', children: [button, list] } as unknown as Layer];

const rule = (fieldId: string, fieldType: string): VisibilityConditionGroup[] => [{
  id: 'g',
  conditions: [{ id: 'c', source: 'collection_field', fieldId, fieldType, operator: 'is_present' }],
} as VisibilityConditionGroup];

test('offers the fields of every collection, before the global variables', () => {
  assert.deepEqual(
    addComponentFieldGroups(globals, button, layers, collections, fields)?.map((g) => g.label),
    ['Media', 'Hosts', 'Global variables']
  );
  assert.equal(addComponentFieldGroups(undefined, button, layers, collections, fields)?.length, 2);
});

test('leaves lists and the layers inside them as they are', () => {
  assert.equal(addComponentFieldGroups(globals, list, layers, collections, fields), globals);
  assert.equal(addComponentFieldGroups(globals, inList, layers, collections, fields), globals);
});

test('leaves out rules that need an item, but keeps global variable rules', () => {
  const groups = [...rule('website', 'link'), ...rule('project', 'text')];
  assert.deepEqual(withoutItemFieldRules(groups, { project: 'x' }), [groups[1]]);
  assert.deepEqual(withoutItemFieldRules(groups, undefined), []);
});

test('a link field is present only when it links somewhere', () => {
  const shows = (website?: string) => evaluateVisibility(
    { groups: rule('website', 'link') },
    { collectionLayerData: website === undefined ? {} : { website } }
  );
  assert.equal(shows('{"type":"url","url":"https://example.com"}'), true);
  assert.equal(shows('https://example.com'), true);
  assert.equal(shows('{"type":"page","page":{"id":"p"}}'), true);
  assert.equal(shows('{"type":"asset","asset":{"id":"a"}}'), true);
  assert.equal(shows('{"type":"url","url":""}'), false);
  assert.equal(shows('{"type":"page","page":{"id":"","collection_item_id":null}}'), false);
  assert.equal(shows('{"type":"asset","asset":{"id":null}}'), false);
  assert.equal(shows(''), false);
  assert.equal(shows(), false);
});
