import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getWrappableLayers, wrapLayersInBlock } from '@/lib/wrap-layers';
import type { Layer } from '@/types';

const layer = (id: string, props: Partial<Layer> = {}): Layer => ({ id, name: 'div', classes: '', ...props });

const page = (): Layer[] => [
  layer('body', {
    name: 'body',
    children: [
      layer('a', { name: 'text', interactions: [] }),
      layer('b', { children: [layer('b1'), layer('b2')] }),
      layer('c', { design: { sizing: { isActive: true, width: '100%' } } }),
      layer('table', { name: 'table', children: [layer('row', { name: 'tr' })] }),
      layer('slider', { name: 'slider', children: [layer('slides', { name: 'slides', restrictions: { delete: false } })] }),
    ],
  }),
];

const childIds = (parent: Layer | null | undefined) => parent?.children?.map(child => child.id);

test('wraps one layer in place and keeps it untouched', () => {
  const layers = page();
  const result = wrapLayersInBlock(layers, ['b'])!;

  assert.deepEqual(childIds(result.layers[0]), ['a', result.wrapper.id, 'c', 'table', 'slider']);
  assert.equal(result.wrapper.name, 'div');
  assert.deepEqual(result.wrapper.children, [layers[0].children![1]]);
  assert.equal(result.parent, result.layers[0]);
  assert.deepEqual(layers, page(), 'the original tree is not mutated');
});

test('wraps siblings together in tree order, whatever order they were selected in', () => {
  const result = wrapLayersInBlock(page(), ['c', 'a'])!;

  assert.deepEqual(childIds(result.wrapper), ['a', 'c']);
  assert.deepEqual(childIds(result.layers[0]), [result.wrapper.id, 'b', 'table', 'slider']);
});

test('children selected along with their parent stay inside it', () => {
  const result = wrapLayersInBlock(page(), ['b2', 'b', 'c'])!;

  assert.deepEqual(childIds(result.wrapper), ['b', 'c']);
  assert.deepEqual(childIds(result.wrapper.children![0]), ['b1', 'b2']);
});

test('the block is full width only around full-width layers', () => {
  assert.equal(wrapLayersInBlock(page(), ['c'])!.wrapper.design?.sizing?.width, '100%');
  assert.equal(wrapLayersInBlock(page(), ['b'])!.wrapper.design?.sizing, undefined);
});

test('wraps the root layer of a component', () => {
  const result = wrapLayersInBlock([layer('root')], ['root'])!;

  assert.equal(result.parent, null);
  assert.deepEqual(result.layers, [result.wrapper]);
  assert.deepEqual(childIds(result.wrapper), ['root']);
});

test('refuses body, layers with a fixed parent, and layers in different parents', () => {
  for (const ids of [['body'], ['row'], ['slides'], ['a', 'b1'], ['missing'], []]) {
    assert.deepEqual(getWrappableLayers(page(), ids), [], ids.join());
    assert.equal(wrapLayersInBlock(page(), ids), null);
  }
});
