/**
 * Design property status.
 *
 * Tells whether the value of a setting is set right here (on this element, at
 * the active breakpoint and state) or comes from somewhere else, and removes
 * the values that are set here. Builds on the source chains that setting
 * tooltips show.
 */

import { resolveDesignPropertyChain, type DesignPanelSource, type DesignSourceStep } from '@/lib/design-property-source';
import { buildDesign } from '@/lib/import/design';
import { getStyleIds, resolveLayerClasses } from '@/lib/layer-style-resolve';
import { buildBgImgVarName, extractBgImgVarName, parseFullClass, setBreakpointClass } from '@/lib/tailwind-class-mapper';
import { DEFAULT_TEXT_STYLES, getTextStyle } from '@/lib/text-format-utils';
import type { Breakpoint, Layer, LayerStyle, UIState } from '@/types';

export interface DesignPropertyStatus {
  /** Where the value that renders comes from */
  origin: 'none' | 'here' | 'elsewhere';
  /** Set here, on top of a value from somewhere else */
  isOverride: boolean;
  /** The properties that are set here, which a reset removes */
  propertiesSetHere: string[];
}

interface Slot {
  breakpoint: Breakpoint;
  uiState: UIState;
}

const SPACING_SIDE_RE = /^(margin|padding)(Top|Right|Bottom|Left)$/;
const SPACING_SHORTHAND_RE = /^(-?)([mp])([xy]?)-(.+)$/;
const SPACING_SHORTHAND_SIDES: Record<string, string[]> = { '': ['t', 'r', 'b', 'l'], x: ['r', 'l'], y: ['t', 'b'] };

/** Properties of one setting that set the same CSS value, so one can override another */
const PROPERTY_FAMILIES = [
  ['gap', 'columnGap', 'rowGap'],
  ['borderRadius', 'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'],
  ['borderWidth', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth'],
];

const BACKGROUND_IMAGE_PROPERTIES = ['backgroundImage', 'backgroundSize', 'backgroundPosition', 'backgroundRepeat'];

function splitClasses(classes: string | string[] | undefined): string[] {
  if (!classes) return [];
  return (Array.isArray(classes) ? classes.join(' ') : classes).split(/\s+/).filter(Boolean);
}

/** Write spacing shorthands (p-*, mx-*) as the sides they still control, so each side has its own class */
export function expandSpacingShorthands(classes: string[], slot?: Slot): string[] {
  const parsed = classes.map((cls) => {
    const { baseClass, breakpoint, uiState } = parseFullClass(cls);
    const isInSlot = !slot || (breakpoint === slot.breakpoint && uiState === slot.uiState);
    const [, sign = '', box = '', axis = '', value = ''] = (isInSlot && baseClass.match(SPACING_SHORTHAND_RE)) || [];
    return { cls, sign, box, axis, value, prefix: cls.slice(0, cls.length - baseClass.length) };
  });
  const has = (prefix: string, start: string) => (
    classes.some((cls) => cls.startsWith(`${prefix}${start}-`) || cls.startsWith(`${prefix}-${start}-`))
  );

  return parsed.flatMap(({ cls, sign, box, axis, value, prefix }) => {
    if (!box) return [cls];
    return SPACING_SHORTHAND_SIDES[axis]
      .filter((side) => {
        const sideAxis = side === 't' || side === 'b' ? 'y' : 'x';
        return !has(prefix, box + side) && (axis !== '' || !has(prefix, box + sideAxis));
      })
      .map((side) => `${prefix}${sign}${box}${side}-${value}`);
  });
}

/**
 * The chain of classes behind a property, as the setting for it shows them:
 * spacing sides include shorthands, and background gradients, which share a
 * class with background images, count as the background color.
 */
export function resolveSettingChain(
  property: string,
  source: DesignPanelSource,
  breakpoint: Breakpoint,
  uiState: UIState,
): DesignSourceStep[] {
  if (SPACING_SIDE_RE.test(property)) {
    const sources = source.sources.map((item) => ({
      ...item,
      classes: expandSpacingShorthands(item.classes),
      sharedClasses: item.sharedClasses && expandSpacingShorthands(item.sharedClasses),
    }));
    return resolveDesignPropertyChain(property, { ...source, sources }, breakpoint, uiState);
  }

  const steps = resolveDesignPropertyChain(property, source, breakpoint, uiState);
  const { bgGradientVars, bgImageVars } = source.backgrounds ?? {};
  if (!bgGradientVars) return steps;

  const isGradient = ({ className }: DesignSourceStep) => {
    const name = extractBgImgVarName(parseFullClass(className).baseClass);
    return !!name && !!bgGradientVars[name];
  };
  if (property === 'backgroundColor') {
    return [...steps, ...resolveDesignPropertyChain('backgroundImage', source, breakpoint, uiState).filter(isGradient)];
  }
  if (property === 'backgroundImage') {
    return steps.filter((step) => !isGradient(step) || !!bgImageVars?.[extractBgImgVarName(parseFullClass(step.className).baseClass)!]);
  }
  return steps;
}

/** Whether a step is this element's own value at the active breakpoint and state */
function isSetHere(step: DesignSourceStep, steps: DesignSourceStep[], source: DesignPanelSource, slot: Slot): boolean {
  if (step.breakpoint !== slot.breakpoint || step.uiState !== slot.uiState) return false;
  switch (step.kind) {
    case 'element':
      return true;
    case 'layerStyle':
      return step.isCustomized;
    case 'textStyle':
      return step.isCustomized || !source.sources.some((item) => item.kind === 'textStyle' && item.sharedClasses);
    case 'elementStyle': {
      // Holds a copy of every class of the layer styles, so only a difference counts
      const shared = steps.findLast((other) => (
        other.kind === 'layerStyle' && other.breakpoint === slot.breakpoint && other.uiState === slot.uiState
      ));
      return shared?.className !== step.className;
    }
    default:
      return false;
  }
}

/** Status of a setting that controls one or more properties. A value set here wins over the rest. */
export function getDesignPropertyStatus(
  properties: readonly string[],
  source: DesignPanelSource,
  breakpoint: Breakpoint,
  uiState: UIState,
): DesignPropertyStatus {
  const slot = { breakpoint, uiState };
  const chains = properties
    .map((property) => {
      const steps = resolveSettingChain(property, source, breakpoint, uiState);
      const winner = steps.at(-1);
      return {
        property,
        isHere: !!winner && isSetHere(winner, steps, source, slot),
        hasOther: steps.some((step) => !isSetHere(step, steps, source, slot)),
        isSet: steps.length > 0,
      };
    })
    .filter((chain) => chain.isSet);

  const here = chains.filter((chain) => chain.isHere);
  if (here.length === 0) {
    return { origin: chains.length > 0 ? 'elsewhere' : 'none', isOverride: false, propertiesSetHere: [] };
  }

  return {
    origin: 'here',
    isOverride: here.some(({ property, hasOther }) => {
      const family = PROPERTY_FAMILIES.find((names) => names.includes(property));
      return hasOther || (!!family && chains.some((chain) => chain.hasOther && family.includes(chain.property)));
    }),
    propertiesSetHere: here.map((chain) => chain.property),
  };
}

/** Swap a property's classes at one breakpoint and state for the shared ones, or remove them */
function resetClasses(classes: string[], shared: string[], property: string, slot: Slot): string[] {
  const { breakpoint, uiState } = slot;
  const isSpacing = SPACING_SIDE_RE.test(property);
  const own = isSpacing ? expandSpacingShorthands(classes, slot) : classes;
  const base = isSpacing ? expandSpacingShorthands(shared, slot) : shared;
  const remaining = setBreakpointClass(own, property, null, breakpoint, uiState);
  const restored = base.filter((cls) => setBreakpointClass([cls], property, null, breakpoint, uiState).length === 0);
  return [...remaining, ...restored.filter((cls) => !remaining.includes(cls))];
}

function hasSameClasses(a: string[], b: string[]): boolean {
  const normalize = (classes: string[]) => [...new Set(expandSpacingShorthands(classes))].sort().join(' ');
  return normalize(a) === normalize(b);
}

/** Copy of a design without the given properties */
function omitDesignProperties(design: Layer['design'], properties: string[]): Layer['design'] {
  if (!design) return design;
  return Object.fromEntries(Object.entries(design).map(([category, values]) => [
    category,
    values && typeof values === 'object'
      ? Object.fromEntries(Object.entries(values).filter(([key]) => !properties.includes(key)))
      : values,
  ])) as Layer['design'];
}

/** Background image and gradient values after a reset; a layer style's own value comes back */
function resetBackgroundVars(
  layer: Layer,
  properties: string[],
  { breakpoint, uiState }: Slot,
  styles: LayerStyle[],
) {
  const name = buildBgImgVarName(breakpoint, uiState);
  const reset = (key: 'bgImageVars' | 'bgGradientVars', isReset: boolean) => {
    const vars = { ...layer.design?.backgrounds?.[key] };
    if (isReset) {
      delete vars[name];
      const shared = styles.findLast((style) => style.design?.backgrounds?.[key]?.[name]);
      if (shared) vars[name] = shared.design!.backgrounds![key]![name];
    }
    return Object.keys(vars).length > 0 ? vars : undefined;
  };
  return {
    bgImageVars: reset('bgImageVars', properties.includes('backgroundImage')),
    bgGradientVars: reset('bgGradientVars', properties.includes('backgroundColor')),
  };
}

/**
 * The layer update that removes the values set here for the given properties,
 * or null when there are none. Layer styles, other breakpoints and states, and
 * parents keep their values, so the setting falls back to those.
 */
export function getDesignResetUpdate(
  layer: Layer,
  properties: readonly string[],
  source: DesignPanelSource,
  options: Slot & { stylesById: Map<string, LayerStyle>; textStyleKey?: string | null },
): Partial<Layer> | null {
  const { breakpoint, uiState, stylesById, textStyleKey } = options;
  const slot = { breakpoint, uiState };
  const toReset = getDesignPropertyStatus(properties, source, breakpoint, uiState).propertiesSetHere;
  if (toReset.length === 0) return null;

  if (textStyleKey) {
    const textStyles = layer.textStyles ?? { ...DEFAULT_TEXT_STYLES };
    const textStyle = getTextStyle(textStyles, textStyleKey) ?? {};
    const shared = source.sources.find((item) => item.kind === 'textStyle')?.sharedClasses ?? [];
    const classes = toReset.reduce((all, property) => resetClasses(all, shared, property, slot), splitClasses(textStyle.classes));
    const design = shared.length > 0
      ? buildDesign(classes.join(' '))
      : omitDesignProperties(textStyle.design, toReset);
    const next = { ...textStyle, classes: classes.join(' '), design };
    if (textStyle.styleId) {
      next.styleOverrides = hasSameClasses(classes, shared) ? undefined : { classes: next.classes, design };
    }
    return { textStyles: { ...textStyles, [textStyleKey]: next } };
  }

  // A text filled with an image or gradient clips its background, so that goes with the color
  const isClipped = toReset.includes('color') && source.sources.some((item) => (
    item.classes.length !== setBreakpointClass(item.classes, 'backgroundClip', null, breakpoint, uiState).length
  ));
  if (isClipped) toReset.push('backgroundClip', ...BACKGROUND_IMAGE_PROPERTIES.filter((name) => !toReset.includes(name)));

  const styleIds = getStyleIds(layer).filter((id) => stylesById.has(id));
  const styles = styleIds.map((id) => stylesById.get(id)!);
  const vars = resetBackgroundVars(layer, toReset, slot, styles);
  const varName = buildBgImgVarName(breakpoint, uiState);

  // An image and a gradient share one class, which stays while either is left
  const classProperties = toReset.filter((property) => property !== 'backgroundImage');
  if (
    (toReset.includes('backgroundImage') || toReset.includes('backgroundColor'))
    && !vars.bgImageVars?.[varName]
    && !vars.bgGradientVars?.[varName]
    && (toReset.includes('backgroundImage') || !!layer.design?.backgrounds?.bgGradientVars?.[varName])
  ) {
    classProperties.push('backgroundImage');
  }
  const reset = (classes: string[], shared: string[]) => (
    classProperties.reduce((all, property) => resetClasses(all, shared, property, slot), classes)
  );

  const update: Partial<Layer> = {};
  let classes: string;
  let design: Layer['design'];

  if (styleIds.length === 0) {
    classes = reset(splitClasses(layer.classes), []).join(' ');
    design = omitDesignProperties(layer.design, classProperties);
  } else {
    const overrides: NonNullable<Layer['styleOverridesByStyle']> = {};
    for (const [id, override] of Object.entries(layer.styleOverridesByStyle ?? {})) {
      const shared = splitClasses(stylesById.get(id)?.classes);
      const next = reset(splitClasses(override.classes), shared);
      if (stylesById.has(id) && hasSameClasses(next, shared)) continue;
      overrides[id] = { classes: next.join(' '), design: buildDesign(next.join(' ')) };
    }
    update.styleOverridesByStyle = Object.keys(overrides).length > 0 ? overrides : undefined;

    const stack = { styleIds, styleOverridesByStyle: update.styleOverridesByStyle };
    if (layer.styleOverrides?.classes) {
      const shared = splitClasses(resolveLayerClasses(stack, stylesById));
      const next = reset(splitClasses(layer.styleOverrides.classes), shared);
      update.styleOverrides = hasSameClasses(next, shared)
        ? undefined
        : { classes: next.join(' '), design: buildDesign(next.join(' ')) };
    }
    classes = resolveLayerClasses({ ...stack, styleOverrides: update.styleOverrides }, stylesById);
    design = buildDesign(classes);
  }

  // Classes only name the image and gradient, so their values are carried over
  if (design?.backgrounds || vars.bgImageVars || vars.bgGradientVars) {
    design = { ...design, backgrounds: { ...design?.backgrounds, ...vars } };
  }

  // The image itself is stored once for all breakpoints, so it goes when none shows it
  if (toReset.includes('backgroundImage') && layer.variables?.backgroundImage) {
    const isUsed = splitClasses(classes).some((cls) => extractBgImgVarName(parseFullClass(cls).baseClass));
    if (!isUsed) update.variables = { ...layer.variables, backgroundImage: undefined };
  }

  return { ...update, classes, design };
}
