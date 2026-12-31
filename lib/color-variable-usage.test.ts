import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeColorVariableUsage, getColorVariableUsage } from './color-variable-usage';
import type { Component, Layer, LayerStyle } from '@/types';

const layer = (classes: string, children?: Layer[]): Layer => ({ id: 'l', name: 'div', classes, children });
const using = layer('flex', [layer('text-[color:var(--abc)]')]);

test('counts pages, component variants and styles that use the variable', () => {
  const usage = getColorVariableUsage('abc', {
    pages: [{ layers: [using] }, { layers: [layer('bg-[color:var(--abcd)]')] }, null],
    components: [
      { layers: [], variants: [{ id: 'v', name: 'Default', layers: [using] }] },
      { layers: [] },
    ] as unknown as Component[],
    styles: [{ classes: 'bg-[linear-gradient(90deg,var(--abc)_0%,#fff_100%)]' }] as unknown as LayerStyle[],
  });
  assert.deepEqual(usage, { pages: 1, components: 1, styles: 1 });
});

test('describes usage in words', () => {
  assert.equal(describeColorVariableUsage({ pages: 0, components: 0, styles: 0 }), null);
  assert.equal(describeColorVariableUsage({ pages: 2, components: 0, styles: 0 }), '2 pages');
  assert.equal(
    describeColorVariableUsage({ pages: 2, components: 1, styles: 3 }),
    '2 pages, 1 component and 3 layer styles'
  );
});
