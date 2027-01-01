import type { Config } from 'tailwindcss';
import plugin from 'tailwindcss/plugin';

/** RGB channel variable: supports opacity modifiers (`bg-primary/15`). */
const rgb = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

/** Apple text styles; sizes come from CSS variables (iOS sizes on phones, denser macOS-like sizes from `md`). */
const textStyle = (name: string, lineHeight: string, letterSpacing = '0', fontWeight?: string) =>
  [`var(--fs-${name})`, { lineHeight, letterSpacing, ...(fontWeight ? { fontWeight } : {}) }] as [
    string,
    { lineHeight: string; letterSpacing: string; fontWeight?: string },
  ];

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        background: rgb('background'),
        foreground: rgb('foreground'),
        card: { DEFAULT: rgb('card'), foreground: rgb('foreground') },
        elevated: rgb('elevated'),
        sidebar: rgb('sidebar'),
        primary: { DEFAULT: rgb('primary'), foreground: rgb('primary-foreground') },
        secondary: { DEFAULT: rgb('secondary'), foreground: rgb('foreground') },
        muted: { DEFAULT: rgb('muted'), foreground: rgb('muted-foreground') },
        accent: { DEFAULT: rgb('accent'), foreground: rgb('foreground') },
        tertiary: rgb('tertiary-foreground'),
        positive: rgb('positive'),
        negative: rgb('negative'),
        warning: rgb('warning'),
        destructive: { DEFAULT: rgb('negative'), foreground: '#ffffff' },
        border: 'var(--separator)',
        separator: { DEFAULT: 'var(--separator)', strong: 'var(--separator-strong)' },
        input: 'var(--separator-strong)',
        ring: rgb('primary'),
        fill: {
          DEFAULT: 'var(--fill)',
          secondary: 'var(--fill-secondary)',
          tertiary: 'var(--fill-tertiary)',
          quaternary: 'var(--fill-quaternary)',
        },
        chart: {
          net: rgb('chart-net'),
          ev: rgb('chart-ev'),
          showdown: rgb('chart-showdown'),
          'non-showdown': rgb('chart-non-showdown'),
        },
      },
      fontSize: {
        'large-title': textStyle('large-title', '1.15', '-0.022em', '700'),
        'title-1': textStyle('title-1', '1.2', '-0.018em', '700'),
        'title-2': textStyle('title-2', '1.25', '-0.012em', '600'),
        'title-3': textStyle('title-3', '1.3', '-0.008em', '600'),
        headline: textStyle('headline', '1.3', '-0.006em', '600'),
        body: textStyle('body', '1.4', '-0.006em'),
        callout: textStyle('callout', '1.35', '-0.004em'),
        subheadline: textStyle('subheadline', '1.35', '-0.003em'),
        footnote: textStyle('footnote', '1.35'),
        caption: textStyle('caption', '1.3', '0.004em'),
        'caption-2': textStyle('caption-2', '1.25', '0.01em'),
      },
      borderRadius: {
        '2xl': '0.625rem',
        xl: '0.5rem',
        lg: '0.4375rem',
        md: '0.375rem',
        sm: '0.25rem',
      },
      boxShadow: {
        card: 'none',
        raised: '0 4px 16px rgb(0 0 0 / 0.08), 0 1px 3px rgb(0 0 0 / 0.06)',
        thumb: '0 1px 2px rgb(0 0 0 / 0.2), 0 0 0 1px var(--separator)',
      },
      transitionTimingFunction: {
        spring: 'cubic-bezier(0.32, 0.72, 0, 1)',
      },
      keyframes: {
        deal: {
          '0%': { opacity: '0', transform: 'translateY(-18px) scale(0.8)' },
          '100%': { opacity: '1', transform: 'none' },
        },
        'pop-in': {
          '0%': { opacity: '0', transform: 'scale(0.96) translateY(-4px)' },
          '100%': { opacity: '1', transform: 'none' },
        },
        'sheet-up': {
          '0%': { transform: 'translateY(100%)' },
          '100%': { transform: 'none' },
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'slide-in': {
          '0%': { opacity: '0', transform: 'translateX(2rem)' },
          '100%': { opacity: '1', transform: 'none' },
        },
        'zoom-in': {
          '0%': { opacity: '0', transform: 'scale(0.97)' },
          '100%': { opacity: '1', transform: 'none' },
        },
      },
      animation: {
        deal: 'deal 0.35s ease-out both',
        'pop-in': 'pop-in 0.18s cubic-bezier(0.32, 0.72, 0, 1) backwards',
        'sheet-up': 'sheet-up 0.38s cubic-bezier(0.32, 0.72, 0, 1) backwards',
        'fade-in': 'fade-in 0.2s ease-out backwards',
        'slide-in': 'slide-in 0.28s cubic-bezier(0.32, 0.72, 0, 1) backwards',
        'zoom-in': 'zoom-in 0.22s cubic-bezier(0.32, 0.72, 0, 1) backwards',
      },
    },
  },
  plugins: [
    plugin(({ addVariant }) => {
      // Electron on macOS: the window has no title bar (traffic lights over the sidebar).
      addVariant('mac', '.mac-titlebar &');
    }),
  ],
};

export default config;
