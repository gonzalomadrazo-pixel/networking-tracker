import { createTheme, type CSSVariablesResolver } from '@mantine/core';

const indigo: [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
] = [
  '#eef0ff',
  '#e0e4ff',
  '#c7cdff',
  '#a8b0fb',
  '#8b93f0',
  '#7078e4',
  '#5e6ad2',
  '#4c56b8',
  '#3d4696',
  '#2f3674',
];

export const theme = createTheme({
  primaryColor: 'indigo',
  primaryShade: { light: 6, dark: 5 },
  fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif',
  fontFamilyMonospace: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  headings: {
    fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
    fontWeight: '600',
    sizes: {
      h1: { fontSize: '1.5rem', lineHeight: '1.2' },
      h2: { fontSize: '1.25rem', lineHeight: '1.25' },
      h3: { fontSize: '1.05rem', lineHeight: '1.3' },
    },
  },
  defaultRadius: 'md',
  cursorType: 'pointer',
  colors: { indigo },
  components: {
    Button: {
      defaultProps: { radius: 'md' },
      styles: { root: { fontWeight: 550, letterSpacing: '-0.01em' } },
    },
    Modal: {
      defaultProps: { radius: 'lg', centered: true, overlayProps: { backgroundOpacity: 0.45, blur: 6 } },
    },
    TextInput: { defaultProps: { radius: 'md' } },
    PasswordInput: { defaultProps: { radius: 'md' } },
    Select: { defaultProps: { radius: 'md' } },
    Textarea: { defaultProps: { radius: 'md' } },
    Card: { defaultProps: { radius: 'md', withBorder: true, shadow: 'none' } },
    Badge: { defaultProps: { radius: 'sm', variant: 'light' } },
  },
});

export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {
    '--mantine-font-family':
      'Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif',
  },
  light: {
    '--mantine-color-body': '#f4f5f7',
    '--mantine-color-text': '#16171d',
    '--mantine-color-dimmed': '#6b6e7a',
    '--mantine-color-default-border': '#e4e5ea',
    '--mantine-color-default': '#ffffff',
    '--mantine-color-default-hover': '#f3f4f7',
  },
  dark: {
    '--mantine-color-body': '#0c0d10',
    '--mantine-color-text': '#f2f3f5',
    '--mantine-color-dimmed': '#9a9da8',
    '--mantine-color-default-border': '#2a2c33',
    '--mantine-color-default': '#16171c',
    '--mantine-color-default-hover': '#1d1e24',
  },
});
