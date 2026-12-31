import assert from 'node:assert/strict';
import { test } from 'node:test';

import { getDesignPanelSource } from './design-property-source';
import { getDesignPropertyStatus, getDesignResetUpdate } from './design-property-status';
import type { Breakpoint, Layer, LayerStyle, UIState } from '../types';

const style = (id: string, classes: string, design?: Layer['design']) => (
  { id, name: id, classes, design, is_published: false }
) as LayerStyle;

/** A layer with its styles, as the design panel sees it at one breakpoint and state */
function panel(
  layer: Partial<Layer>,
  { styles = [], ancestors, textStyleKey }: { styles?: LayerStyle[]; ancestors?: Layer[]; textStyleKey?: string } = {},
) {
  const full = { id: 'l1', name: 'div', classes: '', ...layer } as Layer;
  const stylesById = new Map(styles.map((item) => [item.id, item]));
  const source = getDesignPanelSource(full, { stylesById, ancestors, textStyleKey });
  return {
    status: (properties: string[], breakpoint: Breakpoint = 'desktop', uiState: UIState = 'neutral') => {
      const { origin, isOverride } = getDesignPropertyStatus(properties, source, breakpoint, uiState);
      return isOverride ? `${origin}+dot` : origin;
    },
    reset: (properties: string[], breakpoint: Breakpoint = 'desktop', uiState: UIState = 'neutral') => (
      getDesignResetUpdate(full, properties, source, { breakpoint, uiState, stylesById, textStyleKey })
    ),
    after: (update: Partial<Layer> | null) => panel({ ...full, ...update }, { styles, ancestors, textStyleKey }),
  };
}

test('colors a value by breakpoint, and resets it to the larger one', () => {
  const heading = panel({ classes: 'text-[64px] max-md:text-[36px] text-[#ff0000]' });

  assert.equal(heading.status(['fontSize']), 'here');
  assert.equal(heading.status(['fontSize'], 'tablet'), 'elsewhere');
  assert.equal(heading.status(['fontSize'], 'mobile'), 'here+dot');
  assert.equal(heading.status(['fontWeight']), 'none');

  const update = heading.reset(['fontSize'], 'mobile');
  assert.equal(update?.classes, 'text-[64px] text-[#ff0000]');
  assert.equal(heading.after(update).status(['fontSize'], 'mobile'), 'elsewhere');
  assert.equal(heading.reset(['fontSize'], 'tablet'), null);
});

test('keeps states apart', () => {
  const button = panel({ classes: 'bg-[#000000] hover:bg-[#ffffff]' });

  assert.equal(button.status(['backgroundColor']), 'here');
  assert.equal(button.status(['backgroundColor'], 'desktop', 'hover'), 'here+dot');
  assert.equal(button.status(['backgroundColor'], 'desktop', 'focus'), 'elsewhere');
  assert.equal(button.reset(['backgroundColor'], 'desktop', 'hover')?.classes, 'bg-[#000000]');
});

test('counts an inherited parent value as elsewhere', () => {
  const ancestors = [{ id: 'p', name: 'section', classes: 'text-[#111111] w-[100px]' } as Layer];

  assert.equal(panel({}, { ancestors }).status(['color']), 'elsewhere');
  assert.equal(panel({}, { ancestors }).status(['width']), 'none');
  assert.equal(panel({ classes: 'text-[#222222]' }, { ancestors }).status(['color']), 'here+dot');
});

test('resets a customized layer style to the shared value, without touching other changes', () => {
  const styles = [style('button', 'bg-[#0000ff] p-[8px]')];
  const button = panel({
    styleIds: ['button'],
    classes: 'bg-[#ff0000] p-[8px] w-[50px]',
    styleOverridesByStyle: { button: { classes: 'bg-[#ff0000] p-[8px] w-[50px]' } },
  }, { styles });

  assert.equal(button.status(['backgroundColor']), 'here+dot');
  assert.equal(button.status(['width']), 'here');
  assert.equal(button.status(['paddingTop']), 'elsewhere');

  const update = button.reset(['backgroundColor']);
  assert.deepEqual(String(update?.classes).split(' ').sort(), ['bg-[#0000ff]', 'p-[8px]', 'w-[50px]']);
  const next = button.after(update);
  assert.equal(next.status(['backgroundColor']), 'elsewhere');
  assert.equal(next.status(['width']), 'here');

  // Nothing customized is left, so the layer follows the style again
  assert.equal(next.reset(['width'])?.styleOverridesByStyle, undefined);
});

test('treats a legacy override as set here only where it differs from the style', () => {
  const styles = [style('button', 'bg-[#0000ff] w-[10px]')];
  const button = panel({
    styleId: 'button',
    classes: 'bg-[#ff0000] w-[10px]',
    styleOverrides: { classes: 'bg-[#ff0000] w-[10px]' },
  }, { styles });

  assert.equal(button.status(['backgroundColor']), 'here+dot');
  assert.equal(button.status(['width']), 'elsewhere');

  const update = button.reset(['backgroundColor']);
  assert.equal(update?.styleOverrides, undefined);
  assert.deepEqual(String(update?.classes).split(' ').sort(), ['bg-[#0000ff]', 'w-[10px]']);
});

test('colors and resets one side of a spacing shorthand', () => {
  const box = panel({ classes: 'p-[20px] max-md:px-[8px] max-md:pt-[4px]' });

  assert.equal(box.status(['paddingTop']), 'here');
  assert.equal(box.status(['paddingLeft'], 'mobile'), 'here+dot');
  assert.equal(box.status(['paddingBottom'], 'mobile'), 'elsewhere');
  assert.equal(box.status(['marginTop']), 'none');

  const update = box.reset(['paddingLeft'], 'mobile');
  assert.deepEqual(
    String(update?.classes).split(' ').sort(),
    ['max-md:pr-[8px]', 'max-md:pt-[4px]', 'p-[20px]'].sort(),
  );
});

test('resets every value set here behind a grouped label', () => {
  const box = panel({ classes: 'w-[100px] min-w-[50px] rounded-[8px] max-md:w-[80px] max-md:rounded-tl-[2px]' });
  const size = ['width', 'minWidth', 'maxWidth'];

  assert.equal(box.status(size, 'mobile'), 'here+dot');
  assert.equal(box.status(['borderRadius', 'borderTopLeftRadius'], 'mobile'), 'here+dot');
  assert.equal(
    box.reset(size, 'mobile')?.classes,
    'w-[100px] min-w-[50px] rounded-[8px] max-md:rounded-tl-[2px]',
  );
  assert.equal(
    box.reset(size)?.classes,
    'rounded-[8px] max-md:w-[80px] max-md:rounded-tl-[2px]',
  );
});

test('keeps a background image and gradient apart', () => {
  const layer = {
    classes: 'bg-[image:var(--bg-img)] bg-cover',
    design: { backgrounds: { bgImageVars: { '--bg-img': 'url(a.png)' }, bgGradientVars: { '--bg-img': 'linear-gradient(red,blue)' } } },
  };
  const both = panel(layer);
  assert.equal(both.status(['backgroundColor']), 'here');
  assert.equal(both.status(['backgroundImage']), 'here');

  const withoutGradient = both.reset(['backgroundColor']);
  assert.equal(withoutGradient?.classes, 'bg-cover bg-[image:var(--bg-img)]'.split(' ').reverse().join(' '));
  assert.equal(withoutGradient?.design?.backgrounds?.bgGradientVars, undefined);
  assert.deepEqual(withoutGradient?.design?.backgrounds?.bgImageVars, { '--bg-img': 'url(a.png)' });
  assert.equal(both.after(withoutGradient).status(['backgroundColor']), 'none');

  const cleared = both.after(withoutGradient).reset(['backgroundImage', 'backgroundSize']);
  assert.equal(cleared?.classes, '');
  assert.equal(cleared?.design?.backgrounds?.bgImageVars, undefined);
});

test('resets a text style to its default', () => {
  const text = panel(
    { textStyles: { bold: { classes: 'font-[900] text-[#ff0000]' } } },
    { textStyleKey: 'bold' },
  );
  assert.equal(text.status(['fontWeight']), 'here+dot');
  assert.equal(text.status(['color']), 'here');
  assert.equal(panel({}, { textStyleKey: 'bold' }).status(['fontWeight']), 'elsewhere');

  const next = text.after(text.reset(['fontWeight']));
  assert.equal(next.status(['fontWeight']), 'elsewhere');
  assert.equal(next.status(['color']), 'here');
});
