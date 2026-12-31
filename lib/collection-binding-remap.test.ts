import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanLayersForComponentCreation,
  regenerateIdsWithInteractionRemapping,
  resetInvalidBindings,
} from '@/lib/layer-utils';
import type { FieldVariable, Layer } from '@/types';

const field = (layerId: string, fieldId = 'f-1'): FieldVariable => ({
  type: 'field',
  data: { field_id: fieldId, field_type: 'text', relationships: [], source: 'collection', collection_layer_id: layerId },
});

const inline = (layerId: string) => `<ycode-inline-variable>${JSON.stringify(field(layerId))}</ycode-inline-variable>`;

const richText = (layerId: string) => ({
  type: 'dynamic_rich_text',
  data: {
    content: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'dynamicVariable', attrs: { variable: field(layerId) } }] }],
    },
  },
});

/** Card list with every kind of binding, plus a nested list using both its own and the card's fields. */
const cardList = (): Layer => ({
  id: 'list',
  name: 'div',
  classes: '',
  variables: { collection: { id: 'col-media' } },
  children: [
    {
      id: 'image',
      name: 'image',
      classes: '',
      variables: { image: { src: field('list'), alt: { type: 'dynamic_text', data: { content: inline('list') } } } },
    },
    { id: 'rich', name: 'text', classes: '', variables: { text: richText('list') } },
    { id: 'plain', name: 'text', classes: '', variables: { text: { type: 'dynamic_text', data: { content: `By ${inline('list')}` } } } },
    {
      id: 'link',
      name: 'div',
      classes: '',
      variables: {
        link: { type: 'url', url: { type: 'dynamic_text', data: { content: inline('list') } } },
        design: { backgroundColor: { type: 'color', mode: 'solid', field: field('list') } },
      },
    },
    { id: 'lightbox', name: 'lightbox', classes: '', settings: { lightbox: { filesField: field('list') } } },
    { id: 'instance', name: 'div', classes: '', componentId: 'pill', componentOverrides: { text: { label: richText('list') } } },
    {
      id: 'hosts',
      name: 'div',
      classes: '',
      variables: { collection: { id: 'col-hosts' } },
      children: [
        { id: 'host', name: 'text', classes: '', variables: { text: richText('hosts') } },
        { id: 'show', name: 'text', classes: '', variables: { text: richText('list') } },
      ],
    },
  ],
} as unknown as Layer);

const boundIds = (value: unknown): string[] =>
  [...JSON.stringify(value).matchAll(/\\*"collection_layer_id\\*":\\*"([^"\\]+)/g)].map(match => match[1]);

test('creating a component from a collection keeps every binding to it', () => {
  const source = cardList();
  const [component] = cleanLayersForComponentCreation([regenerateIdsWithInteractionRemapping(source)]);
  const hosts = component.children!.find(child => child.variables?.collection)!;

  assert.notEqual(component.id, 'list');
  const expected = boundIds(source).map(id => (id === 'list' ? component.id : hosts.id));
  assert.equal(expected.length, 10);
  assert.deepEqual(boundIds(component), expected);
  assert.deepEqual(source, cardList(), 'the source layer is not mutated');
});

test('bindings to a collection outside the component are still cleared', () => {
  const card = cardList().children!.slice(0, 4);
  const [component] = cleanLayersForComponentCreation([
    regenerateIdsWithInteractionRemapping({ id: 'card', name: 'div', classes: '', children: card } as Layer),
  ]);

  assert.deepEqual(boundIds(component), []);
});

test('a copied card stays bound to the collection it was copied inside', () => {
  const copy = regenerateIdsWithInteractionRemapping(cardList().children![0]);

  assert.deepEqual(boundIds(copy), ['list', 'list']);
});

test('a duplicated collection survives the binding check that runs when it is moved', () => {
  const copy = regenerateIdsWithInteractionRemapping(cardList());
  const [moved] = resetInvalidBindings([copy], [copy]);

  assert.deepEqual(boundIds(moved), boundIds(copy));
  assert.ok(!boundIds(moved).includes('list'));
});
