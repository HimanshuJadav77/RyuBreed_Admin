import React from 'react';

export default function MetricCard({
  label,
  value,
  subtext,
  icon: Icon,
  tone = 'default',
  onClick,
  loading = false,
}) {
  const toneIconClass =
    tone === 'ok'
      ? 'text-ok bg-ok/10 border-ok/20'
      : tone === 'warn'
      ? 'text-warn bg-warn/10 border-warn/20'
      : tone === 'danger'
      ? 'text-danger bg-danger/10 border-danger/20'
      : tone === 'brand'
      ? 'text-brand bg-brand/10 border-brand/20'
      : 'text-ink-secondary bg-subtle border-line';

  const Tag = onClick ? 'button' : 'div';

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`panel p-4 sm:p-5 text-left w-full transition-colors duration-150 ${
        onClick ? 'hover:border-line-strong hover:bg-elevated/60 cursor-pointer' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-3 min-h-[32px]">
        <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
          {label}
        </span>
        {Icon && (
          <span
            className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${toneIconClass}`}
          >
            <Icon className="w-4 h-4" />
          </span>
        )}
      </div>

      <div className="mt-3">
        {loading ? (
          <div className="h-7 w-24 rounded-md bg-subtle animate-pulse" />
        ) : (
          <p className="text-2xl sm:text-[26px] font-display font-semibold tracking-tight text-ink tabular-nums leading-none">
            {value}
          </p>
        )}
      </div>

      {subtext && (
        <p className="mt-2.5 text-xs text-ink-secondary leading-snug truncate">
          {subtext}
        </p>
      )}
    </Tag>
  );
}
