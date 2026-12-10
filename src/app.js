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
const isTestEnvEarly = process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);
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
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7-day persistent session across restarts
    },
  })
);

// Allow session cookies inside cross-site HTTPS iframes (e.g. embedded preview)
app.use((req, res, next) => {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const isHttps = req.secure || forwardedProto === 'https';
  if (isHttps && req.session?.cookie) {
    req.session.cookie.secure = true;
    req.session.cookie.sameSite = 'none';
    req.session.cookie.partitioned = true;
  }
  next();
});

app.use(csrfProtection);

// Expose public Firebase configuration for client-side Web Auth initialization
app.use((req, res, next) => {
  const projectId = process.env.FIREBASE_PROJECT_ID || 'ryubreedacedemia';
  res.locals.firebaseConfig = {
    apiKey: process.env.FIREBASE_WEB_API_KEY || 'AIzaSyBsG0VS71b_KGFVyIT7opiG0mDryMB2J3s',
    authDomain: process.env.FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
    projectId: projectId,
    appId: process.env.FIREBASE_WEB_APP_ID || '1:146486700881:web:96cece96029fa995464170',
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

// React SPA routes
app.get(['/console', '/console/*', '/app', '/app/*'], (req, res) => {
  res.sendFile(path.join(__dirname, '../public/dist/index.html'));
});

app.use('/api', adminRoutes);
app.use('/auth', authRoutes);
app.use('/', adminRoutes);

if (process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Admin Dashboard] Server running at http://0.0.0.0:${PORT}`);
  });
}

export default app;
