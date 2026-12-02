import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export default function DetailsDialog({
  isOpen,
  onClose,
  title,
  subtitle,
  footer = null,
  children,
}) {
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center p-4">
      <div onClick={onClose} className="fixed inset-0 bg-black/75 backdrop-blur-sm animate-in" />

      <div
        role="dialog"
        aria-modal="true"
        className="relative w-full max-w-3xl bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl my-auto max-h-[90vh] flex flex-col z-10 animate-in"
      >
        <div className="flex items-start justify-between px-6 py-4 border-b border-zinc-800">
          <div>
            <h3 className="text-base font-semibold text-zinc-100 tracking-tight">{title}</h3>
            {subtitle && (
              <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50"
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-6 py-4 overflow-y-auto flex-1 text-xs scroll-smooth">{children}</div>

        {footer && (
          <div className="px-6 py-3 border-t border-zinc-800 flex items-center justify-end gap-2 bg-zinc-950/40">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}