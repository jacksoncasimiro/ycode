import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getLayerStylePreview } from './layer-style-preview';
import { describeLayerStyleUsage, getLayerStyleUsage } from './layer-style-usage';
import type { ColorVariable, Layer } from '@/types';

const layer = (id: string, props: Partial<Layer>): Layer => ({ id, name: 'div', classes: '', ...props });

test('finds styles in stacks, older single styles, nested layers and rich text elements', () => {
  const usage = getLayerStyleUsage([
    {
      type: 'page', id: 'p', name: 'Home', trees: [{ layers: [
        layer('a', { styleIds: ['x', 'y'], children: [layer('b', { styleId: 'x' })] }),
        layer('c', { textStyles: { h1: { styleId: 'z' }, h2: { styleId: 'z' } } }),
      ] }],
    },
    {
      type: 'component', id: 'c', name: 'Card', trees: [
        { variantId: 'v1', layers: [layer('d', {})] },
        { variantId: 'v2', layers: [layer('e', { styleIds: ['x'] })] },
      ],
    },
  ]);
  assert.deepEqual(usage.get('x'), [
    { type: 'page', id: 'p', name: 'Home', count: 2, layerId: 'a', variantId: undefined },
    { type: 'component', id: 'c', name: 'Card', count: 1, layerId: 'e', variantId: 'v2' },
  ]);
  assert.equal(usage.get('y')?.[0].count, 1);
  assert.equal(usage.get('z')?.[0].count, 1);
  assert.equal(usage.has('unused'), false);
  assert.equal(describeLayerStyleUsage(usage.get('x')!), '1 page and 1 component');
  assert.equal(describeLayerStyleUsage([]), null);
});

test('does not count the layers inside a component instance', () => {
  const instance = layer('i', { componentId: 'c', children: [layer('b', { styleIds: ['x'] })] });
  const usage = getLayerStyleUsage([{ type: 'page', id: 'p', name: 'Home', trees: [{ layers: [instance] }] }]);
  assert.equal(usage.size, 0);
});

const variables = [{ id: 'abc', name: 'Brand', value: '#ffffff' }] as ColorVariable[];

test('previews colors, including variables and opacity, on a readable backdrop', () => {
  const white = getLayerStylePreview({ classes: '', design: { typography: { color: 'var(--abc)', fontSize: '24px', fontWeight: '700' } } }, variables);
  assert.equal(white.sample.color, '#ffffff');
  assert.equal(white.backdrop, '#18181b');
  assert.equal(white.summary, '24px · 700 · Brand');

  const faded = getLayerStylePreview({ classes: '', design: { backgrounds: { backgroundColor: '#ff0000/50' } } }, []);
  assert.equal(faded.sample.backgroundColor, '#ff000080');
});

test('falls back to the classes of a style saved without design values', () => {
  const preview = getLayerStylePreview({ classes: 'bg-[#112233] rounded-[8px] max-md:rounded-[2px]' }, []);
  assert.equal(preview.sample.backgroundColor, '#112233');
  assert.equal(preview.sample.borderRadius, '8px');
});
