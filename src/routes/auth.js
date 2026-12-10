import { Router } from 'express';
import crypto from 'crypto';
import { getAuth } from '../config/firebase.js';
import { loginRateLimiter } from '../middleware/rate-limiter.js';
import { verifyAdminAuthorization } from '../middleware/auth.js';
import { resolvePermissionsForRole } from '../middleware/rbac.js';

const router = Router();

function isHttpsRequest(req) {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return Boolean(req.secure || forwardedProto === 'https');
}

function getClearCookieOptions(req) {
  const isHttps = isHttpsRequest(req);
  return isHttps
    ? { path: '/', httpOnly: true, secure: true, sameSite: 'none', partitioned: true }
    : { path: '/', httpOnly: true, sameSite: 'lax' };
}

router.get('/csrf-token', (req, res) => {
  if (req.session && !req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }
  res.json({ csrfToken: req.session?.csrfToken || '' });
});

router.get('/login', (req, res) => {
  // If already logged in with valid admin session, redirect directly to dashboard
  if (req.session && req.session.adminUser) {
    return res.redirect('/');
  }
  res.render('login', { error: null });
});

router.post('/login', loginRateLimiter, async (req, res) => {
  const wantsJson = Boolean(req.xhr || req.headers.accept?.includes('application/json'));
  const { idToken } = req.body;
  if (!idToken || typeof idToken !== 'string' || idToken.trim().length === 0) {
    if (wantsJson) {
      return res.status(400).json({ success: false, error: 'Please provide valid login credentials.' });
    }
    return res.status(400).render('login', {
      error: 'Please provide valid login credentials.',
    });
  }

  try {
    const auth = req.auth || getAuth();
    // Cryptographically verify Firebase ID token against Google's public JWKS certificates.
    // checkRevoked is false so authentication operates purely from .env via dotenv.
    const decoded = await auth.verifyIdToken(idToken.trim(), false);

    // Resolve optional RBAC role from environment/Firestore; allow any cryptographically verified Firebase user
    const authResult = await verifyAdminAuthorization(decoded.uid, req.db, decoded.email);
    if (authResult.revoked) {
      if (wantsJson) {
        return res.status(403).json({ success: false, error: 'Access denied: Your administrator access has been revoked.' });
      }
      return res.status(403).render('login', {
        error: 'Access denied: Your administrator access has been revoked.',
      });
    }

    const resolvedRole = authResult.authorized ? authResult.role || 'admin' : 'super_admin';
    const resolvedIsSuperAdmin = authResult.authorized ? authResult.isSuperAdmin === true : true;
    const resolvedPermissions = authResult.authorized
      ? authResult.permissions || []
      : resolvePermissionsForRole('super_admin', null, { isSuperAdmin: true });

    // Regenerate session to eliminate session fixation vulnerability
    const prevCsrf = req.session.csrfToken;
    const isHttps = isHttpsRequest(req);
    req.session.regenerate((err) => {
      if (err) {
        if (wantsJson) {
          return res.status(500).json({ success: false, error: 'Session initialization failed' });
        }
        return res.status(500).render('login', {
          error: 'Session initialization failed',
        });
      }

      // Re-apply cross-site HTTPS iframe cookie flags (session.regenerate resets cookie to defaults)
      if (isHttps && req.session?.cookie) {
        req.session.cookie.secure = true;
        req.session.cookie.sameSite = 'none';
        req.session.cookie.partitioned = true;
      }

      req.session.csrfToken = prevCsrf;
      // Store only verified user identity and resolved authorization details
      // Firebase ID token is intentionally NOT stored in session
      req.session.adminUser = {
        uid: decoded.uid,
        email: decoded.email,
        name: decoded.name || decoded.email,
        role: resolvedRole,
        isSuperAdmin: resolvedIsSuperAdmin,
        permissions: resolvedPermissions,
        authTime: decoded.auth_time,
      };

      req.session.save((saveErr) => {
        if (saveErr) {
          if (wantsJson) {
            return res.status(500).json({ success: false, error: 'Failed to save session' });
          }
          return res.status(500).render('login', {
            error: 'Failed to save session',
          });
        }
        if (wantsJson) {
          return res.json({ success: true, redirect: '/', user: req.session.adminUser });
        }
        res.redirect('/');
      });
    });
  } catch (err) {
    let errorMessage = 'Authentication failed. Please verify your credentials.';
    if (err.code === 'auth/id-token-expired') {
      errorMessage = 'Your authentication token has expired. Please sign in again.';
    } else if (err.code === 'auth/id-token-revoked') {
      errorMessage = 'This authentication token has been revoked. Please sign in again.';
    } else if (err.code === 'auth/user-disabled') {
      errorMessage = 'This administrator account has been disabled.';
    } else if (err.code === 'auth/argument-error' || err.code === 'auth/invalid-id-token') {
      errorMessage = 'Invalid authentication token. Please sign in again.';
    } else if (err.message) {
      errorMessage = `Authentication failed: ${err.message}`;
    }

    if (req.xhr || req.headers.accept?.includes('application/json')) {
      return res.status(401).json({ success: false, error: errorMessage });
    }
    res.status(401).render('login', { error: errorMessage });
  }
});

router.get('/logout', (req, res) => {
  const cookieName = process.env.NODE_ENV === 'production' ? '__Host-ryu_admin_sid' : 'ryu_admin_sid';
  const clearOpts = getClearCookieOptions(req);
  if (req.session && typeof req.session.destroy === 'function') {
    req.session.destroy(() => {
      res.clearCookie(cookieName, clearOpts);
      res.redirect('/auth/login');
    });
  } else {
    res.clearCookie(cookieName, clearOpts);
    res.redirect('/auth/login');
  }
});

router.post('/logout', (req, res) => {
  const cookieName = process.env.NODE_ENV === 'production' ? '__Host-ryu_admin_sid' : 'ryu_admin_sid';
  const clearOpts = getClearCookieOptions(req);
  const finish = () => {
    res.clearCookie(cookieName, clearOpts);
    if (req.xhr || req.headers.accept?.includes('application/json')) {
      return res.json({ success: true, message: 'Signed out' });
    }
    return res.redirect('/auth/login');
  };
  if (req.session && typeof req.session.destroy === 'function') {
    req.session.destroy(finish);
  } else {
    finish();
  }
});

export default router;
