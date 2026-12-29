/** @type {import('tailwindcss').Config} */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        app: v('bg'),
        card: v('surface'),
        elev: v('surface-2'),
        line: v('border'),
        ink: v('text'),
        muted: v('muted'),
        faint: v('faint'),
        accent: { DEFAULT: v('accent'), fg: v('accent-fg'), ink: v('accent-ink') },
        high: v('p-high'),
        med: v('p-med'),
        low: v('p-low'),
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      borderRadius: { card: '14px' },
    },
  },
  plugins: [],
};
