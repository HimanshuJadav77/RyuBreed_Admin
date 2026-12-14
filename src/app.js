import express from 'express';
import session from 'express-session';
import cookieParser from 'cookie-parser';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import { PersistentSessionStore } from './middleware/persistent-session-store.js';

import { csrfProtection } from './middleware/csrf.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load environment configuration from admin-dashboard/.env reliably across working directories
const isProdNodeEnv = process.env.NODE_ENV === 'production';
const isTestEnvEarly =
  !isProdNodeEnv &&
  (process.env.NODE_ENV === 'test' ||
    Boolean(process.env.NODE_TEST_CONTEXT) ||
    Boolean(process.env.FIRESTORE_EMULATOR_HOST) ||
    Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST) ||
    process.env.LOCAL_ISOLATED_AUDIT === '1');
dotenv.config({ path: path.resolve(__dirname, '../.env'), override: !isTestEnvEarly });
dotenv.config();

const isProd = process.env.NODE_ENV === 'production';
if (isProd && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.trim().length < 16)) {
  throw new Error('SESSION_SECRET must be set (>= 16 chars) in production mode');
}
const sessionSecret = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const app = express();
const PORT = 3000;

app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'ejs');
// Trust upstream reverse proxies (Cloud Run, Nginx, Render, Railway, Cloudflare) for accurate protocol & IP resolution
app.set('trust proxy', true);

// Public health check (runs before session/CSRF so probes never block on session store)
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'ryubreed-admin-dashboard' });
});

// Static assets for React Vite build & legacy assets
app.use('/public', express.static(path.join(__dirname, 'public')));
app.use(express.static(path.join(__dirname, '../public/dist'), { index: false }));
app.use('/assets', express.static(path.join(__dirname, '../public/dist/assets')));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);
const sessionStore = new PersistentSessionStore({
  persistFile: !isTestEnv,
});

app.use(
  session({
    name: isProd ? '__Host-ryu_admin_sid' : 'ryu_admin_sid',
    secret: sessionSecret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? 'strict' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7-day persistent session across restarts
      // __Host- prefix requires Secure, Path=/, and no Domain attribute
      path: '/',
    },
  })
);

// Prevent session cookie modification in production (enforce strict sameSite)
app.use((req, res, next) => {
  if (isProd && req.session?.cookie) {
    req.session.cookie.sameSite = 'strict';
    req.session.cookie.secure = true;
    req.session.cookie.path = '/';
  }
  next();
});

app.use(csrfProtection);

// Expose public Firebase configuration for client-side Web Auth initialization
// FIREBASE_WEB_API_KEY is required - no hardcoded fallback for security
app.use((req, res, next) => {
  const projectId = process.env.FIREBASE_PROJECT_ID || 'ryubreedacedemia';
  const apiKey = process.env.FIREBASE_WEB_API_KEY;
  if (!apiKey) {
    console.error('[CONFIG] FIREBASE_WEB_API_KEY is not set in environment');
  }
  res.locals.firebaseConfig = {
    apiKey: apiKey || undefined, // Explicit undefined to surface missing config in client
    authDomain: process.env.FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
    projectId: projectId,
    appId: process.env.FIREBASE_WEB_APP_ID,
    authEmulatorHost:
      process.env.NODE_ENV === 'production'
        ? undefined
        : process.env.FIREBASE_AUTH_EMULATOR_HOST || undefined,
  };
  next();
});

// Client session check for React SPA
app.get('/api/session', (req, res) => {
  res.json({
    authenticated: Boolean(req.session?.adminUser),
    user: req.session?.adminUser || null,
    csrfToken: req.csrfToken ? req.csrfToken() : req.session?.csrfToken || '',
    firebaseConfig: res.locals.firebaseConfig,
  });
});

// API routes (mounted before SPA catch-all)
app.use('/api', adminRoutes);
app.use('/auth', authRoutes);

// React SPA catch-all middleware - must be LAST to avoid shadowing API routes
// Legacy EJS routes restricted to explicit /auth/login only (no shadowing of React SPA)
app.use((req, res, next) => {
  // Only serve SPA for GET requests
  if (req.method !== 'GET') {
    return next();
  }
  // Skip API routes, auth routes, static assets, and health check
  if (req.path.startsWith('/api/') || req.path.startsWith('/auth/') || req.path.startsWith('/public/') || req.path.startsWith('/assets/') || req.path === '/health') {
    return next();
  }
  // Serve React SPA
  res.sendFile(path.join(__dirname, '../public/dist/index.html'));
});

if (process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Admin Dashboard] Server running at http://0.0.0.0:${PORT}`);
  });
}

export default app;
