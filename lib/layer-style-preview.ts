/**
 * Small preview and one-line summary of a layer style.
 *
 * The canvas styles don't exist in the editor's own interface, so the preview
 * is made from the style's default (desktop) design values.
 */

import type { CSSProperties } from 'react';
import { buildDesign } from '@/lib/import/design';
import type { ColorVariable, LayerStyle } from '@/types';

const LIGHT_BACKDROP = '#f4f4f5';
const DARK_BACKDROP = '#18181b';
const VARIABLE_REFERENCE = /^(?:color:)?var\(--([^)]+)\)$/;
const HEX_COLOR = /^#([0-9a-f]{3,8})(?:\/(\d+(?:\.\d+)?))?$/i;

/** Values such as "16" are saved without a unit */
const withUnit = (value: string) => (/^-?\d+(\.\d+)?$/.test(value) ? `${value}px` : value);

const findVariable = (value: string, variables: ColorVariable[]) => {
  const id = value.match(VARIABLE_REFERENCE)?.[1];
  return id ? variables.find((v) => v.id === id) : undefined;
};

/** A design color as CSS: variables are looked up, and "#ff0000/50" becomes "#ff000080" */
function toCssColor(value: string | undefined, variables: ColorVariable[]): string | undefined {
  if (!value) return undefined;
  const color = findVariable(value, variables)?.value ?? value;
  const [, hex, opacity] = color.match(HEX_COLOR) ?? [];
  if (!hex || opacity === undefined) return color;
  const full = hex.length === 3 ? hex.replace(/./g, '$&$&') : hex.slice(0, 6);
  return `#${full}${Math.round((Number(opacity) * 255) / 100).toString(16).padStart(2, '0')}`;
}

function isLight(cssColor: string | undefined): boolean {
  const hex = cssColor?.match(HEX_COLOR)?.[1];
  if (!hex) return false;
  const full = hex.length === 3 ? hex.replace(/./g, '$&$&') : hex;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 150;
}

export interface LayerStylePreview {
  /** Behind the sample, picked so the text color stays readable */
  backdrop: string;
  sample: CSSProperties;
  /** e.g. "Inter · 24px · 700" */
  summary: string;
}

export function getLayerStylePreview(
  style: Pick<LayerStyle, 'classes' | 'design'>,
  variables: ColorVariable[]
): LayerStylePreview {
  const hasDesign = !!style.design && Object.keys(style.design).length > 0;
  const { typography = {}, backgrounds = {}, borders = {}, spacing = {}, sizing = {}, layout = {} } =
    (hasDesign ? style.design : buildDesign(style.classes)) ?? {};

  const color = toCssColor(typography.color, variables);
  const gradient = backgrounds.bgGradientVars?.['--bg-img'];
  const borderWidth = borders.borderWidth && withUnit(borders.borderWidth);
  const colorName = (value: string | undefined) => value && (findVariable(value, variables)?.name ?? value);
  const labelled = (label: string, value: string | undefined) => value && `${label} ${withUnit(value)}`;

  return {
    backdrop: isLight(color) ? DARK_BACKDROP : LIGHT_BACKDROP,
    sample: {
      color: color ?? (isLight(toCssColor(backgrounds.backgroundColor, variables)) || !backgrounds.backgroundColor
        ? DARK_BACKDROP
        : LIGHT_BACKDROP),
      fontFamily: typography.fontFamily,
      fontWeight: typography.fontWeight,
      fontStyle: typography.fontStyle,
      textTransform: typography.textTransform as CSSProperties['textTransform'],
      textDecoration: typography.textDecoration,
      backgroundColor: toCssColor(backgrounds.backgroundColor, variables),
      backgroundImage: gradient,
      borderRadius: borders.borderRadius && withUnit(borders.borderRadius),
      ...(borderWidth && {
        borderWidth,
        borderStyle: borders.borderStyle ?? 'solid',
        borderColor: toCssColor(borders.borderColor, variables),
      }),
    },
    summary: [
      typography.fontFamily,
      typography.fontSize && withUnit(typography.fontSize),
      typography.fontWeight,
      colorName(typography.color),
      labelled('Background', colorName(backgrounds.backgroundColor)),
      gradient && 'Gradient',
      labelled('Radius', borders.borderRadius),
      labelled('Border', borders.borderWidth),
      labelled('Padding', spacing.padding),
      labelled('Gap', layout.gap),
      labelled('Width', sizing.width),
      labelled('Height', sizing.height),
    ].filter(Boolean).join(' · '),
  };
}
