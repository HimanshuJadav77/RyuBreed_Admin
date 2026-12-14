import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, Sun, Moon, ShieldCheck, AlertCircle, Loader2 } from 'lucide-react';

export default function LoginView({
  csrfToken,
  firebaseConfig,
  theme,
  onToggleTheme,
  onLoginSuccess,
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Enter both your administrator email and password.');
      return;
    }
    if (!firebaseConfig?.apiKey) {
      setError('Firebase Web API configuration is missing. Check server environment variables.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      // Authenticate against Firebase Identity Toolkit REST endpoint (or Auth Emulator when configured)
      const identityToolkitBase = firebaseConfig?.authEmulatorHost
        ? `http://${String(firebaseConfig.authEmulatorHost).replace(/^https?:\/\//, '')}/identitytoolkit.googleapis.com`
        : 'https://identitytoolkit.googleapis.com';
      const fbRes = await fetch(
        `${identityToolkitBase}/v1/accounts:signInWithPassword?key=${encodeURIComponent(
          firebaseConfig.apiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: trimmedEmail,
            password,
            returnSecureToken: true,
          }),
        }
      );

      const fbData = await fbRes.json();
      if (!fbRes.ok || !fbData.idToken) {
        const code = fbData?.error?.message || '';
        if (code.includes('INVALID_LOGIN_CREDENTIALS') || code.includes('INVALID_PASSWORD') || code.includes('EMAIL_NOT_FOUND')) {
          throw new Error('Invalid administrator email or password.');
        }
        if (code.includes('TOO_MANY_ATTEMPTS')) {
          throw new Error('Too many failed attempts. Please wait before trying again.');
        }
        if (code.includes('USER_DISABLED')) {
          throw new Error('This administrator account has been disabled.');
        }
        throw new Error(code || 'Authentication failed.');
      }

      // Exchange Firebase ID token for hardened server session cookie
      const tokenRes = await fetch('/auth/csrf-token', { credentials: 'same-origin' });
      const tokenJson = tokenRes.ok ? await tokenRes.json() : {};
      const activeCsrf = tokenJson.csrfToken || csrfToken || '';

      const loginRes = await fetch('/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-csrf-token': activeCsrf,
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          idToken: fbData.idToken,
          _csrf: activeCsrf,
        }),
      });

      const contentType = loginRes.headers.get('content-type') || '';
      const loginData = contentType.includes('application/json')
        ? await loginRes.json()
        : {
            success: false,
            error:
              loginRes.status === 429
                ? 'Too many login attempts. Please wait a minute and try again.'
                : `Unexpected server response (${loginRes.status}).`,
          };

      if (!loginRes.ok || loginData.success === false) {
        throw new Error(loginData.error || 'Access denied. Administrator role required.');
      }

      const verifyRes = await fetch('/api/session', { credentials: 'same-origin' });
      const verifyData = verifyRes.ok ? await verifyRes.json() : { authenticated: false };
      if (!verifyData.authenticated) {
        throw new Error(
          'Sign-in succeeded, but your browser blocked the session cookie inside this embedded preview. Please open the app in a new tab or allow cookies.'
        );
      }

      await onLoginSuccess?.();
    } catch (err) {
      setError(err.message || 'Unable to sign in. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Top Bar */}
      <header className="h-16 px-5 sm:px-8 flex items-center justify-between border-b border-line/60">
        <div className="flex items-center gap-2.5">
          <img
            src="/public/images/app_icon.png"
            alt="RyuBreed Academia"
            className="w-8 h-8 rounded-lg border border-line object-cover"
          />
          <div>
            <p className="text-sm font-display font-bold tracking-tight text-ink leading-none">
              RyuBreed Academia
            </p>
            <p className="text-[11px] text-ink-muted mt-0.5 leading-none">
              Operations Console
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          className="h-9 w-9 inline-flex items-center justify-center rounded-lg bg-surface border border-line hover:border-line-strong text-ink-secondary hover:text-ink transition-colors"
        >
          {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center p-5 sm:p-8">
        <div className="w-full max-w-[420px] space-y-6 console-page">
          <div className="space-y-2">
            <h1 className="text-2xl font-display font-semibold tracking-tight text-ink">
              Sign in to Admin Console
            </h1>
            <p className="text-sm text-ink-secondary leading-relaxed">
              Authenticate with your authorized RyuBreed administrator credentials to manage institutes, subscriptions, and platform controls.
            </p>
          </div>

          <div className="panel p-6 sm:p-7">
            {error && (
              <div
                role="alert"
                className="mb-5 p-3 rounded-lg bg-danger/10 border border-danger/25 text-xs text-danger flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="admin-email" className="field-label">
                  Administrator Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="admin-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@ryubreed.com"
                    className="field-input pl-9"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="admin-password" className="field-label">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="field-input pl-9 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn btn-md btn-primary w-full h-10 mt-2"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying credentials...</span>
                  </>
                ) : (
                  <span>Sign In as Administrator</span>
                )}
              </button>
            </form>
          </div>

          <div className="flex items-center justify-center gap-2 text-xs text-ink-muted">
            <ShieldCheck className="w-3.5 h-3.5 text-ink-muted shrink-0" />
            <span>Protected by Firebase Admin verification &amp; RBAC sessions</span>
          </div>
        </div>
      </main>
    </div>
  );
}
