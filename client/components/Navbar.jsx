import React from 'react';
import {
  Menu,
  Search,
  Sun,
  Moon,
  ChevronRight,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ALL_NAV_ITEMS } from './Sidebar';

export default function Navbar({
  activeTab,
  onOpenMobileNav,
  onOpenCommandPalette,
  theme,
  onToggleTheme,
  workerStatus,
  onRefreshWorker,
}) {
  const currentItem = ALL_NAV_ITEMS.find((item) => item.id === activeTab);
  const groupLabel = currentItem?.group || 'Workspace';
  const sectionLabel = currentItem?.label || 'Overview';

  const workerConnected =
    workerStatus?.connected === true ||
    workerStatus?.status === 'online' ||
    workerStatus?.status === 'healthy';
  const workerKnown = workerStatus != null;

  return (
    <header className="sticky top-0 z-30 h-14 bg-canvas/85 backdrop-blur-md border-b border-line px-4 sm:px-6 flex items-center justify-between gap-3">
      {/* Left: Mobile Menu + Contextual Breadcrumb */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="lg:hidden p-1.5 -ml-1.5 rounded-lg text-ink-secondary hover:text-ink hover:bg-hover transition-colors"
        >
          <Menu className="w-5 h-5" />
        </button>

        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs sm:text-sm min-w-0">
          <span className="hidden sm:inline text-ink-muted font-medium truncate">
            {groupLabel}
          </span>
          <ChevronRight className="hidden sm:inline w-3.5 h-3.5 text-ink-muted shrink-0" />
          <span className="font-display font-semibold text-ink truncate">
            {sectionLabel}
          </span>
        </nav>
      </div>

      {/* Right: Command Palette Trigger, Worker State, Theme Switch */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="inline-flex items-center gap-2.5 h-8 px-2.5 sm:px-3 rounded-lg bg-surface border border-line hover:border-line-strong text-xs text-ink-muted hover:text-ink transition-colors"
          aria-label="Open command palette"
        >
          <Search className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden md:inline">Jump to view...</span>
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-medium bg-subtle border border-line rounded text-ink-muted">
            ⌘K
          </kbd>
        </button>

        {workerKnown && (
          <button
            type="button"
            onClick={onRefreshWorker}
            className="hidden md:inline-flex items-center gap-1.5 px-2.5 h-8 text-xs font-medium text-ink-secondary rounded-lg hover:bg-subtle transition-colors cursor-pointer"
            title={
              workerConnected
                ? `Worker API connected${workerStatus?.latencyMs ? ` (${workerStatus.latencyMs}ms)` : ''} — click to refresh`
                : `${workerStatus?.error || 'Worker API unreachable'} — click to retry`
            }
          >
            {workerConnected ? (
              <Wifi className="w-3.5 h-3.5 text-ok shrink-0" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-danger shrink-0" />
            )}
            <span className={workerConnected ? 'text-ink-secondary' : 'text-danger'}>
              {workerConnected ? 'Worker online' : 'Worker offline'}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-surface border border-line hover:border-line-strong text-ink-secondary hover:text-ink transition-colors"
        >
          {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
}
