import React from 'react';
import { ArrowLeft } from 'lucide-react';

export default function PageHeader({
  title,
  description,
  backLabel,
  onBack,
  meta,
  actions,
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-line">
      <div className="min-w-0 space-y-1">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink transition-colors mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{backLabel || 'Back'}</span>
          </button>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl sm:text-2xl font-display font-semibold tracking-tight text-ink">
            {title}
          </h1>
          {meta}
        </div>
        {description && (
          <p className="text-sm text-ink-secondary max-w-2xl leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {actions}
        </div>
      )}
    </div>
  );
}
