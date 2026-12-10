import React from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';

const TONE_MAP = {
  success: {
    icon: CheckCircle2,
    iconClass: 'text-ok',
    borderClass: 'border-ok/30',
  },
  error: {
    icon: AlertCircle,
    iconClass: 'text-danger',
    borderClass: 'border-danger/30',
  },
  warning: {
    icon: AlertTriangle,
    iconClass: 'text-warn',
    borderClass: 'border-warn/30',
  },
  info: {
    icon: Info,
    iconClass: 'text-info',
    borderClass: 'border-info/30',
  },
};

export default function ToastContainer({ toasts = [], onDismiss }) {
  if (!toasts.length) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const tone = TONE_MAP[toast.type] || TONE_MAP.info;
        const Icon = tone.icon;
        return (
          <div
            key={toast.id}
            role={toast.type === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto console-fade flex items-start gap-3 px-4 py-3 rounded-xl bg-surface border ${tone.borderClass} shadow-popover`}
          >
            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${tone.iconClass}`} />
            <div className="min-w-0 flex-1">
              {toast.title && (
                <p className="text-xs font-semibold text-ink leading-snug">{toast.title}</p>
              )}
              <p className="text-xs text-ink-secondary leading-relaxed break-words">
                {toast.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="p-0.5 rounded text-ink-muted hover:text-ink transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
