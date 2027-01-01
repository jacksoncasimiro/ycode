import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findLayerById } from '@/lib/layer-utils';
import { canMoveLayerTo, moveLayerTo } from '@/lib/move-layer';
import type { Layer } from '@/types';

const layer = (id: string, props: Partial<Layer> = {}): Layer => ({ id, name: 'div', classes: '', ...props });
const link = { variables: { link: { type: 'url', url: { type: 'dynamic_text', data: { content: '/x' } } } } } as Partial<Layer>;

const page = (): Layer[] => [
  layer('body', {
    name: 'body',
    children: [
      layer('s1', {
        name: 'section',
        children: [
          layer('a', { children: [layer('a1'), layer('a2', { interactions: [] }), layer('a3')] }),
          layer('b'),
          layer('text', { name: 'text' }),
          layer('c'),
          layer('instance', { componentId: 'x' }),
          layer('d'),
          layer('linked', link),
          layer('button', link),
          layer('closed', { open: false }),
          layer('e'),
        ],
      }),
      layer('s2', { name: 'section' }),
      layer('table', { name: 'table', children: [layer('row', { name: 'tr', children: [layer('cell', { name: 'td', children: [layer('x')] })] })] }),
    ],
  }),
];

const childIds = (layers: Layer[], id: string) => findLayerById(layers, id)?.children?.map(child => child.id);

test('moves a layer out, right after its parent', () => {
  const layers = page();
  const result = moveLayerTo(layers, 'a2', 'out')!;
  assert.deepEqual(childIds(result.layers, 'a'), ['a1', 'a3']);
  assert.deepEqual(childIds(result.layers, 's1')!.slice(0, 3), ['a', 'a2', 'b']);
  assert.equal(findLayerById(result.layers, 'a2'), findLayerById(layers, 'a2'));
  assert.equal(result.container, findLayerById(result.layers, 's1'));
  assert.deepEqual(layers, page());
});

test('moves a layer in, last inside the layer above', () => {
  const result = moveLayerTo(page(), 'b', 'in')!;
  assert.deepEqual(childIds(result.layers, 'a'), ['a1', 'a2', 'a3', 'b']);
  assert.equal(childIds(result.layers, 's1')![1], 'text');
  assert.equal(result.container.id, 's1');
});

test('out undoes in for a last child', () => {
  const moved = moveLayerTo(page(), 'b', 'in')!.layers;
  assert.deepEqual(childIds(moveLayerTo(moved, 'b', 'out')!.layers, 's1'), childIds(page(), 's1'));
});

test('moves a layer up and down among its siblings', () => {
  assert.deepEqual(childIds(moveLayerTo(page(), 'a2', 'up')!.layers, 'a'), ['a2', 'a1', 'a3']);
  assert.deepEqual(childIds(moveLayerTo(page(), 'a2', 'down')!.layers, 'a'), ['a1', 'a3', 'a2']);
  assert.equal(moveLayerTo(page(), 'a1', 'up'), null);
  assert.equal(moveLayerTo(page(), 'a3', 'down'), null);
  assert.equal(moveLayerTo(page(), 'body', 'down'), null);
});

test('opens a collapsed target', () => {
  assert.equal(findLayerById(moveLayerTo(page(), 'e', 'in')!.layers, 'closed')!.open, true);
});

test('refuses moves that are not allowed', () => {
  const refused: Array<[string, 'in' | 'out', string]> = [
    ['body', 'out', 'root'], ['body', 'in', 'root'], ['s1', 'out', 'child of the root'],
    ['a', 'in', 'nothing above'], ['c', 'in', 'text above'], ['d', 'in', 'component above'],
    ['s2', 'in', 'section in section'], ['button', 'in', 'link in link'],
    ['row', 'out', 'table part'], ['cell', 'out', 'table part'], ['x', 'out', 'block directly in a row'],
    ['missing', 'in', 'unknown layer'],
  ];
  for (const [id, direction, why] of refused) {
    assert.equal(canMoveLayerTo(page(), id, direction), false, why);
    assert.equal(moveLayerTo(page(), id, direction), null, why);
  }
  assert.equal(canMoveLayerTo(page(), 'table', 'in'), true);
});

test('clears a CMS binding only when the layer leaves its collection list', () => {
  const field = { type: 'field', data: { source: 'collection', field_id: 'f', collection_layer_id: 'list', relationships: [] } };
  const bound = layer('bound', { name: 'image', variables: { image: { src: field } } as unknown as Layer['variables'] });
  const tree = (): Layer[] => [layer('body', { name: 'body', children: [
    layer('list', { variables: { collection: { id: 'col' } } as Layer['variables'], children: [layer('inner', { children: [bound] })] }),
  ] })];
  const once = moveLayerTo(tree(), 'bound', 'out')!.layers;
  assert.deepEqual(findLayerById(once, 'bound'), bound);
  const twice = moveLayerTo(once, 'bound', 'out')!.layers;
  assert.notDeepEqual(findLayerById(twice, 'bound'), bound);
});
