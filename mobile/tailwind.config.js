/** @type {import('tailwindcss').Config} */
// Colours from docs/DESIGN.md.
module.exports = {
  darkMode: 'class',
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      // Each colour is a CSS variable set in src/theme/palette.ts, so the same
      // class names work in the dark and light themes (docs/DESIGN.md).
      colors: {
        bgDeep: 'rgb(var(--bg-deep) / <alpha-value>)',
        surface: 'rgb(var(--surface) / <alpha-value>)',
        surfaceHover: 'rgb(var(--surface-hover) / <alpha-value>)',
        reaBlue: 'rgb(var(--rea-blue) / <alpha-value>)',
        reaBlueDark: 'rgb(var(--rea-blue-dark) / <alpha-value>)',
        reaOrange: 'rgb(var(--rea-orange) / <alpha-value>)',
        reaOrangeDark: 'rgb(var(--rea-orange-dark) / <alpha-value>)',
        accentText: 'rgb(var(--accent-text) / <alpha-value>)',
        ink: 'rgb(var(--ink) / <alpha-value>)',
        quiet: 'rgb(var(--quiet) / <alpha-value>)',
        success: 'rgb(var(--success) / <alpha-value>)',
        warning: 'rgb(var(--warning) / <alpha-value>)',
        danger: 'rgb(var(--danger) / <alpha-value>)',
        onOrange: 'rgb(var(--on-orange) / <alpha-value>)',
        line: 'rgb(var(--line) / <alpha-value>)',
        // Names the mapcn-rn components use.
        background: 'rgb(var(--bg-deep) / <alpha-value>)',
        card: 'rgb(var(--surface) / <alpha-value>)',
        muted: 'rgb(var(--surface-hover) / <alpha-value>)',
        foreground: 'rgb(var(--ink) / <alpha-value>)',
        border: 'rgb(var(--line) / 0.08)',
      },
      fontFamily: {
        sans: ['Inter_400Regular'],
        medium: ['Inter_500Medium'],
        semibold: ['Inter_600SemiBold'],
        bold: ['Inter_700Bold'],
        extrabold: ['Inter_800ExtraBold'],
      },
    },
  },
};
