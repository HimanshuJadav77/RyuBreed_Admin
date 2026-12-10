import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Sun, Moon, LogOut, CornerDownLeft } from 'lucide-react';
import { ALL_NAV_ITEMS } from './Sidebar';
import { hasPermission } from '../utils/rbac';

export default function CommandPalette({
  isOpen,
  onClose,
  user,
  onSelectTab,
  theme,
  onToggleTheme,
  onLogout,
}) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);

  const items = useMemo(() => {
    const navEntries = ALL_NAV_ITEMS.filter((item) => hasPermission(user, item.permission)).map(
      (item) => ({
        id: `nav-${item.id}`,
        label: item.label,
        group: item.group,
        icon: item.icon,
        keywords: `${item.label} ${item.group} ${item.id}`.toLowerCase(),
        run: () => onSelectTab(item.id),
      })
    );

    const utilityEntries = [
      {
        id: 'action-theme',
        label: theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode',
        group: 'Preferences',
        icon: theme === 'light' ? Moon : Sun,
        keywords: 'theme dark light appearance mode',
        run: () => onToggleTheme(),
      },
      {
        id: 'action-logout',
        label: 'Sign Out of Console',
        group: 'Session',
        icon: LogOut,
        keywords: 'logout sign out exit session',
        run: () => onLogout(),
      },
    ];

    const all = [...navEntries, ...utilityEntries];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((entry) => entry.keywords.includes(q));
  }, [user, query, theme, onSelectTab, onToggleTheme, onLogout]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [isOpen]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSelectedIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSelectedIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
      } else if (event.key === 'Enter' && items[selectedIndex]) {
        event.preventDefault();
        items[selectedIndex].run();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, items, selectedIndex, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center pt-[12vh] px-4 console-fade"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-lg bg-surface border border-line rounded-xl shadow-modal overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-line">
          <Search className="w-4 h-4 text-ink-muted shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to section or run an action..."
            className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
          />
          <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-subtle border border-line rounded text-ink-muted">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-1.5">
          {items.length === 0 ? (
            <div className="py-10 text-center text-xs text-ink-muted">
              No matching sections or commands.
            </div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    item.run();
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-left transition-colors ${
                    active ? 'bg-brand/12 text-brand' : 'text-ink hover:bg-hover'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${active ? 'text-brand' : 'text-ink-muted'}`}
                    />
                    <span className="text-sm font-medium truncate">{item.label}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-ink-muted">{item.group}</span>
                    {active && <CornerDownLeft className="w-3.5 h-3.5 text-brand" />}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
