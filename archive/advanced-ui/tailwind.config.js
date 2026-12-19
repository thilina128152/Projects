/** Colours are CSS variables so the dark and light themes swap in one place (see index.css). */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        bg: v('bg'), panel: v('panel'), sunken: v('sunken'), line: v('line'),
        ink: v('ink'), muted: v('muted'),
        accent: v('accent'), 'accent-ink': v('accent-ink'),
        brass: v('brass'), danger: v('danger'), ok: v('ok'),
      },
      fontFamily: {
        display: ['"Bricolage Grotesque"', 'system-ui', 'sans-serif'],
        sans: ['"Hanken Grotesk"', 'system-ui', 'sans-serif'],
      },
      borderRadius: { xl: '14px' },
    },
  },
  plugins: [],
};
