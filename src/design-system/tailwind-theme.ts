// Ready for a future Tailwind-based frontend. Tokens remain the source of truth.
export const kupuNightTheme = {
  colors: {
    background: {
      0: 'var(--bg-0)',
      1: 'var(--bg-1)',
      2: 'var(--bg-2)',
      3: 'var(--bg-3)',
    },
    border: {
      subtle: 'var(--border-subtle)',
      strong: 'var(--border-strong)',
    },
    foreground: {
      primary: 'var(--text-primary)',
      secondary: 'var(--text-secondary)',
      muted: 'var(--text-muted)',
      inverse: 'var(--text-inverse)',
    },
    accent: {
      DEFAULT: 'var(--accent)',
      hover: 'var(--accent-hover)',
      muted: 'var(--accent-muted)',
    },
    secondary: 'var(--secondary)',
    success: 'var(--success)',
    warning: 'var(--warning)',
    danger: 'var(--danger)',
    info: 'var(--info)',
  },
  borderRadius: {
    sm: 'var(--radius-sm)',
    md: 'var(--radius-md)',
    lg: 'var(--radius-lg)',
    xl: 'var(--radius-xl)',
    full: 'var(--radius-pill)',
  },
  transitionDuration: {
    fast: 'var(--fast)',
    normal: 'var(--normal)',
    slow: 'var(--slow)',
  },
} as const;
