import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

export function CopyId({ value, className = '' }) {
  const [copied, setCopied] = useState(false);
  if (!value) return null;

  const handleCopy = (e) => {
    e.stopPropagation();
    if (navigator.clipboard) navigator.clipboard.writeText(String(value));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <span
      className={`inline-flex items-center gap-1 font-mono text-[10px] text-zinc-500 max-w-[11rem] ${className}`}
    >
      <span className="truncate" title={String(value)}>
        {value}
      </span>
      <button
        type="button"
        onClick={handleCopy}
        title="Copy ID"
        aria-label={`Copy ${value}`}
        className="shrink-0 text-zinc-600 hover:text-zinc-300 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-indigo-500/60 rounded"
      >
        {copied ? <Check size={10} className="text-emerald-400" /> : <Copy size={10} />}
      </button>
    </span>
  );
}

/**
 * Name-first table cell: human label as the primary line, contact detail as
 * secondary text, and raw identifiers kept as subtle copyable subtext.
 */
export default function EntityCell({ title, subtitle, id, ids = [], titleMono = false }) {
  const idList = [...(id ? [id] : []), ...ids].filter(Boolean);
  const uniqueIds = idList.filter((v, i) => idList.indexOf(v) === i);

  return (
    <div className="min-w-0 max-w-[20rem]">
      <div
        className={`font-medium text-zinc-200 truncate ${titleMono ? 'font-mono text-[11px] text-zinc-300' : ''}`}
      >
        {title || '—'}
      </div>
      {subtitle && <div className="text-[11px] text-zinc-400 truncate">{subtitle}</div>}
      {uniqueIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
          {uniqueIds.map((value) => (
            <CopyId key={String(value)} value={value} />
          ))}
        </div>
      )}
    </div>
  );
}
