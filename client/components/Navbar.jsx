import React from 'react';
import { LogOut, Menu, X, Sun, Moon } from 'lucide-react';
import { formatRoleLabel } from '../utils/rbac.js';
import useTheme from '../hooks/useTheme.js';

export default function Navbar({ user, onLogout, workerHealthy, mobileMenuOpen, setMobileMenuOpen }) {
  const [theme, toggleTheme] = useTheme();
  const themeLabel = theme === 'light' ? 'Switch to true black theme' : 'Switch to light theme';

  return (
    <header className="h-14 border-b border-zinc-800 bg-zinc-950/90 backdrop-blur sticky top-0 z-40 px-4 md:px-6 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <button
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="md:hidden p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50"
          aria-label="Toggle Navigation"
        >
          {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>

        <div className="flex items-center gap-2.5">
          <img src="/public/images/app_logo.png" alt="RyuBreed Academia" className="w-8 h-8 rounded-lg object-contain" />
          <span className="font-semibold text-zinc-100 text-sm tracking-tight">RyuBreed Academia</span>
        </div>
      </div>

      <div className="flex items-center gap-3">
        {/* Theme Toggle */}
        <button
          onClick={toggleTheme}
          aria-label={themeLabel}
          title={themeLabel}
          className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 active:scale-95 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50"
        >
          {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
        </button>

        {/* Worker & Cloud Status */}
        <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-zinc-800 bg-zinc-900/60 text-xs">
          {workerHealthy ? (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.7)] animate-pulse" />
              <span className="text-zinc-400">Worker Live</span>
            </>
          ) : (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              <span className="text-zinc-400">Worker Standby</span>
            </>
          )}
        </div>

        {/* User Info & Logout */}
        {user && (
          <div className="flex items-center gap-3 pl-3 border-l border-zinc-800">
            <div className="text-right hidden sm:block">
              <div className="text-xs font-medium text-zinc-200">{user.email || 'Admin'}</div>
              <div className="text-[10px] text-zinc-500 font-mono">{formatRoleLabel(user)}</div>
            </div>
            <button
              onClick={onLogout}
              title="Sign Out"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-950/20 active:scale-95 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/50"
            >
              <LogOut size={16} />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

