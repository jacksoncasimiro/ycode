import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildComponentCopy, getComponentCopyName } from './component-duplicate';
import type { Component, Layer } from '@/types';

const layer = (id: string, extra: Partial<Layer> = {}): Layer => ({ id, name: 'div', classes: '', ...extra });

const component = {
  id: 'c1',
  name: 'Card',
  folder: 'Cards',
  layers: [layer('a')],
  variants: [
    { id: 'v1', name: 'Default', layers: [layer('a', { children: [layer('b')] })] },
    { id: 'v2', name: 'Wide', layers: [layer('c')] },
  ],
  variables: [{ id: 'var1', name: 'Title', type: 'text' }],
} as unknown as Component;

test('copy names skip the ones already taken', () => {
  assert.equal(getComponentCopyName('Card', ['Card']), 'Card copy');
  assert.equal(getComponentCopyName('Card', ['Card', 'Card copy', 'Card copy 2']), 'Card copy 3');
});

test('copies every variant, the variables and the folder', () => {
  const copy = buildComponentCopy(component, ['Card']);
  assert.deepEqual(copy.variants.map((v) => v.name), ['Default', 'Wide']);
  assert.deepEqual(copy.variables, component.variables);
  assert.equal(copy.folder, 'Cards');
  assert.equal(copy.layers, copy.variants[0].layers);
});

test('uses new variant and layer ids and leaves the original alone', () => {
  const before = JSON.stringify(component);
  const copy = buildComponentCopy(component, []);
  assert.notEqual(copy.variants[0].id, 'v1');
  assert.notEqual(copy.variants[0].layers[0].id, 'a');
  assert.notEqual(copy.variants[0].layers[0].children?.[0].id, 'b');
  assert.equal(JSON.stringify(component), before);
});

test('copies unsaved layers when given', () => {
  const copy = buildComponentCopy(component, [], (v) => (v.id === 'v2' ? [layer('d', { customName: 'Edited' })] : v.layers));
  assert.equal(copy.variants[1].layers[0].customName, 'Edited');
});

test('a component without variants gets a default one', () => {
  const copy = buildComponentCopy({ ...component, variants: undefined }, []);
  assert.equal(copy.variants.length, 1);
  assert.equal(copy.variants[0].name, 'Default');
});
