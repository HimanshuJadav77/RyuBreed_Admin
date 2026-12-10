/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./client/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        canvas: "rgb(var(--bg-canvas) / <alpha-value>)",
        surface: "rgb(var(--bg-surface) / <alpha-value>)",
        elevated: "rgb(var(--bg-elevated) / <alpha-value>)",
        subtle: "rgb(var(--bg-subtle) / <alpha-value>)",
        hover: "rgb(var(--bg-hover) / <alpha-value>)",
        line: {
          DEFAULT: "rgb(var(--border-subtle) / <alpha-value>)",
          strong: "rgb(var(--border-strong) / <alpha-value>)",
        },
        ink: {
          DEFAULT: "rgb(var(--text-primary) / <alpha-value>)",
          secondary: "rgb(var(--text-secondary) / <alpha-value>)",
          muted: "rgb(var(--text-muted) / <alpha-value>)",
        },
        brand: {
          DEFAULT: "rgb(var(--brand-primary) / <alpha-value>)",
          hover: "rgb(var(--brand-hover) / <alpha-value>)",
          soft: "rgb(var(--brand-soft) / <alpha-value>)",
          fg: "rgb(var(--brand-fg) / <alpha-value>)",
        },
        ok: {
          DEFAULT: "rgb(var(--status-ok) / <alpha-value>)",
          soft: "rgb(var(--status-ok-soft) / <alpha-value>)",
        },
        warn: {
          DEFAULT: "rgb(var(--status-warn) / <alpha-value>)",
          soft: "rgb(var(--status-warn-soft) / <alpha-value>)",
        },
        danger: {
          DEFAULT: "rgb(var(--status-danger) / <alpha-value>)",
          soft: "rgb(var(--status-danger-soft) / <alpha-value>)",
        },
        info: {
          DEFAULT: "rgb(var(--status-info) / <alpha-value>)",
          soft: "rgb(var(--status-info-soft) / <alpha-value>)",
        },
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        sans: ['"DM Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        'panel': '0 1px 2px 0 rgb(0 0 0 / 0.04)',
        'popover': '0 12px 32px -8px rgb(0 0 0 / 0.28), 0 2px 6px -1px rgb(0 0 0 / 0.12)',
        'modal': '0 24px 56px -12px rgb(0 0 0 / 0.45), 0 4px 12px -2px rgb(0 0 0 / 0.2)',
      },
    },
  },
  plugins: [],
};
