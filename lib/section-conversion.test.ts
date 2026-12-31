import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canConvertSection, getSectionConversion } from '@/lib/section-conversion';
import { getLayerHtmlTag } from '@/lib/layer-utils';
import type { Layer } from '@/types';

const layer = (id: string, props: Partial<Layer> = {}): Layer => ({ id, name: 'div', classes: '', ...props });
const convert = (source: Layer): Layer => ({ ...source, ...getSectionConversion(source) });

test('changes only the type, and converting back restores the layer', () => {
  const block = layer('a', {
    classes: ['flex', 'pt-[10px]'],
    customName: 'Hero',
    settings: { id: 'hero' },
    variables: { collection: { id: 'col' } },
    children: [layer('b')],
  });
  const section = convert(block);

  assert.deepEqual(section, { ...block, name: 'section' });
  assert.deepEqual(convert(section), block);
});

test('the HTML tag follows the type unless another tag was picked', () => {
  const tagAfter = (name: string, tag?: string) => getLayerHtmlTag(convert(layer('a', { name, settings: { tag } })));

  assert.equal(tagAfter('div'), 'section');
  assert.equal(tagAfter('div', 'div'), 'section');
  assert.equal(tagAfter('section', 'section'), 'div');
  assert.equal(tagAfter('div', 'header'), 'header');
  assert.equal(tagAfter('section', 'nav'), 'nav');
});

test('drops automatic labels only', () => {
  assert.equal(convert(layer('a', { customName: 'Block' })).customName, undefined);
  assert.equal(convert(layer('a', { customName: 'Hero' })).customName, 'Hero');
});

test('sections are only allowed in Body or as a component root, and never nested', () => {
  const page = [
    layer('body', {
      name: 'body',
      children: [
        layer('top', { children: [layer('inner')] }),
        layer('wrapper', { children: [layer('nested', { children: [layer('deep', { name: 'section' })] })] }),
        layer('text', { name: 'text' }),
        layer('instance', { componentId: 'c' }),
      ],
    }),
  ];

  assert.equal(canConvertSection(page, 'top'), true);
  assert.equal(canConvertSection(page, 'deep'), true);
  for (const id of ['body', 'inner', 'wrapper', 'text', 'instance', 'missing']) {
    assert.equal(canConvertSection(page, id), false, id);
  }
  assert.equal(canConvertSection([layer('root')], 'root'), true);
});
