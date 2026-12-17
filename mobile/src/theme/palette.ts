// The two palettes from docs/DESIGN.md. Class names read them through CSS
// variables (tailwind.config.js); icons, gradients and the map read them here.

import { vars } from 'nativewind';

export type Scheme = 'dark' | 'light';

const dark = {
  bgDeep: '#121214',
  surface: '#1C1C21',
  surfaceHover: '#26262D',
  reaBlue: '#3B82F6',
  reaBlueDark: '#2563EB',
  reaOrange: '#F97316',
  reaOrangeDark: '#EA580C',
  accentText: '#F97316',
  ink: '#F4F4F5',
  quiet: '#A1A1AA',
  success: '#34D399',
  warning: '#FBBF24',
  danger: '#F87171',
  onOrange: '#121214',
  line: '#FFFFFF',
};

export type Palette = typeof dark & { cardGradient: readonly [string, string]; mapStyle: string; scheme: Scheme };

const light: typeof dark = {
  bgDeep: '#F4F4F5',
  surface: '#FFFFFF',
  surfaceHover: '#E4E4E7',
  reaBlue: '#2563EB',
  reaBlueDark: '#1D4ED8',
  reaOrange: '#F97316',
  reaOrangeDark: '#EA580C',
  accentText: '#C2410C',
  ink: '#18181B',
  quiet: '#52525B',
  success: '#047857',
  warning: '#B45309',
  danger: '#B91C1C',
  onOrange: '#121214',
  line: '#18181B',
};

export const MAP_STYLE_DARK = process.env.EXPO_PUBLIC_MAP_STYLE_DARK ?? 'https://tiles.openfreemap.org/styles/dark';
export const MAP_STYLE_LIGHT = process.env.EXPO_PUBLIC_MAP_STYLE_LIGHT ?? 'https://tiles.openfreemap.org/styles/positron';

// The transport card looks the same in both themes.
const cardGradient = ['#3B82F6', '#1D4ED8'] as const;

export const palettes: Record<Scheme, Palette> = {
  dark: { ...dark, cardGradient, mapStyle: MAP_STYLE_DARK, scheme: 'dark' },
  light: { ...light, cardGradient, mapStyle: MAP_STYLE_LIGHT, scheme: 'light' },
};

const triplet = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
const kebab = (name: string) => name.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

/** The CSS variables for one scheme, for the style of the root view. */
export const themeVars: Record<Scheme, ReturnType<typeof vars>> = {
  dark: vars(Object.fromEntries(Object.entries(dark).map(([k, v]) => [`--${kebab(k)}`, triplet(v)]))),
  light: vars(Object.fromEntries(Object.entries(light).map(([k, v]) => [`--${kebab(k)}`, triplet(v)]))),
};
