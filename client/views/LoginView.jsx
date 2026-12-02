import React, { useState } from 'react';
import { AlertCircle, ArrowRight, Lock, Mail, Sun, Moon } from 'lucide-react';
import useTheme from '../hooks/useTheme.js';

export default function LoginView({ onLogin, error: propError, loading: propLoading }) {
  const [theme, toggleTheme] = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError(null);
    if (!email || !password) {
      setLocalError('Please enter both administrator email and password.');
      return;
    }
    setSubmitting(true);
    try {
      await onLogin({ email, password });
    } catch (err) {
      setLocalError(err.message || 'Authentication failed. Please verify credentials.');
      setSubmitting(false);
    }
  };

  const currentError = propError || localError;
  const themeLabel = theme === 'light' ? 'Switch to true black theme' : 'Switch to light theme';

  return (
    <div className="relative min-h-screen bg-zinc-950 flex flex-col justify-center items-center px-4 py-12">
      <button
        onClick={toggleTheme}
        aria-label={themeLabel}
        title={themeLabel}
        className="absolute top-4 right-4 p-2 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
      >
        {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
      </button>

      <div className="w-full max-w-sm">
        {/* Brand Header */}
        <div className="text-center mb-8">
          <img src="/public/images/app_logo.png" alt="RyuBreed Academia" className="inline-block w-12 h-12 object-contain mb-3" />
          <h1 className="text-lg font-semibold text-zinc-100 tracking-tight">RyuBreed Academia</h1>
          <p className="text-xs text-zinc-500 font-mono mt-0.5">Admin console</p>
        </div>

        {/* Login Card */}
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-6 shadow-xl space-y-5">
          <div className="border-b border-zinc-800/60 pb-3">
            <h2 className="text-sm font-semibold text-zinc-200">Sign in</h2>
          </div>

          {currentError && (
            <div className="p-3 rounded-lg border border-red-800/50 bg-red-950/40 text-red-300 text-xs flex items-start gap-2">
              <AlertCircle size={14} className="mt-0.5 shrink-0" />
              <span>{currentError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">Administrator email</label>
              <div className="relative">
                <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input
                  type="email"
                  required
                  autoFocus
                  placeholder="admin@ryubreed.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg pl-9 pr-3 py-2 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-indigo-500 transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">Password</label>
              <div className="relative">
                <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input
                  type="password"
                  required
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg pl-9 pr-3 py-2 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-indigo-500 transition-colors"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || propLoading}
              className="w-full mt-2 flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white transition-colors disabled:opacity-50"
            >
              <span>{submitting || propLoading ? 'Signing in...' : 'Sign in'}</span>
              <ArrowRight size={14} />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

