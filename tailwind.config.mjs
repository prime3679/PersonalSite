/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{astro,html,js,jsx,md,mdx,svelte,ts,tsx,vue}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Schibsted Grotesk Variable', 'Schibsted Grotesk', 'system-ui', 'sans-serif'],
        mono: ['Geist Mono Variable', 'Geist Mono', 'ui-monospace', 'monospace'],
      },
      colors: {
        border: 'var(--line)',
        background: 'var(--paper)',
        // legacy text-foreground/NN utilities need an alpha-capable value,
        // so var(--ink) cannot be used directly. --ink-rgb tracks --ink in
        // src/styles/tokens.css for both light and dark mode.
        foreground: 'rgb(var(--ink-rgb) / <alpha-value>)',
        muted: {
          DEFAULT: 'var(--paper-raised)',
          foreground: 'var(--ink-soft)',
        },
      },
    },
  },
  plugins: [],
};
