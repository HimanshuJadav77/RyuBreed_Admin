import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { shortId } from '../utils/format';

export function CopyButton({ value, label = 'Copy ID', className = '' }) {
  const [copied, setCopied] = useState(false);
  if (!value) return null;

  const handleCopy = async (event) => {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(String(value));
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? 'Copied' : label}
      aria-label={copied ? 'Copied' : label}
      className={`inline-flex items-center justify-center p-1 rounded text-ink-muted hover:text-ink hover:bg-hover transition-colors ${className}`}
    >
      {copied ? <Check className="w-3 h-3 text-ok" /> : <Copy className="w-3 h-3" />}
    </button>
  );
}

export function CopyId({ id, prefix, maxLength = 12 }) {
  if (!id) return <span className="text-ink-muted font-mono text-xs">—</span>;
  const full = String(id);
  const display = full.length > maxLength ? shortId(full, maxLength) : full;

  return (
    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-ink-secondary tabular-nums max-w-full">
      {prefix && <span className="text-ink-muted">{prefix}</span>}
      <span title={full} className="truncate">
        {display}
      </span>
      <CopyButton value={full} label={`Copy ${full}`} />
    </span>
  );
}

export default function EntityCell({
  name,
  subtitle,
  id,
  onClick,
  meta,
}) {
  const titleText = name || subtitle || id || '—';

  return (
    <div className="min-w-0 flex flex-col gap-0.5">
      <div className="flex items-center gap-2 min-w-0">
        {onClick ? (
          <button
            type="button"
            onClick={onClick}
            className="text-sm font-medium text-ink hover:text-brand transition-colors truncate text-left"
          >
            {titleText}
          </button>
        ) : (
          <span className="text-sm font-medium text-ink truncate">{titleText}</span>
        )}
        {meta}
      </div>
      {subtitle && subtitle !== titleText && (
        <span className="text-xs text-ink-secondary truncate">{subtitle}</span>
      )}
      {id && (
        <div className="flex items-center">
          <CopyId id={id} maxLength={16} />
        </div>
      )}
    </div>
  );
}
