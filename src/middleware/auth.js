import { getFirestore } from '../config/firebase.js';
import { normalizeAdminRole, resolvePermissionsForRole } from './rbac.js';

function stripQuotes(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function parseEnvList(values, { lower = false } = {}) {
  const out = [];
  for (const raw of values) {
    if (!raw || typeof raw !== 'string') continue;
    const cleaned = stripQuotes(raw);
    for (const part of cleaned.split(',')) {
      const item = stripQuotes(part);
      if (item) {
        out.push(lower ? item.toLowerCase() : item);
      }
    }
  }
  return out;
}

/**
 * Validates whether a given Firebase UID is authorized as an active administrator.
 * Authorization mechanism:
 * 1. Designated Admin ID via ADMIN_ID / ADMIN_UID (or ADMIN_BOOTSTRAP_UID) environment variable.
 * 2. Designated Admin Email via ADMIN_EMAILS environment variable.
 * 3. Active administrator record in Cloud Firestore: admin_users/{uid} (or matching email) with valid role and active === true.
 *
 * @param {string} uid - Firebase user UID
 * @param {object|null} db - Optional Firestore instance (for testing/dependency injection)
 * @param {string|null} email - Optional verified Firebase user email
 * @returns {Promise<{ authorized: boolean, role?: string, method?: string, reason?: string, lookupFailed?: boolean }>}
 */
export async function verifyAdminAuthorization(uid, db = null, email = null) {
  if (!uid || typeof uid !== 'string') {
    return { authorized: false, reason: 'Invalid or missing user identity' };
  }

  // 1. Designated Admin ID from environment
  const configuredAdminIds = parseEnvList([
    process.env.ADMIN_ID,
    process.env.ADMIN_UID,
    process.env.ADMIN_BOOTSTRAP_UID,
  ]);

  if (configuredAdminIds.includes(uid.trim())) {
    return {
      authorized: true,
      role: 'admin',
      isSuperAdmin: true,
      permissions: resolvePermissionsForRole('super_admin', null, { isSuperAdmin: true }),
      method: 'admin_id',
    };
  }

  // 2. Designated Admin Emails from environment (comma-separated list)
  const configuredAdminEmails = parseEnvList([process.env.ADMIN_EMAILS], { lower: true });
  const normalizedEmail = email && typeof email === 'string' ? email.trim().toLowerCase() : '';

  if (normalizedEmail && configuredAdminEmails.includes(normalizedEmail)) {
    return {
      authorized: true,
      role: 'admin',
      isSuperAdmin: true,
      permissions: resolvePermissionsForRole('super_admin', null, { isSuperAdmin: true }),
      method: 'admin_email',
    };
  }

  // 3. Active administrator record in Cloud Firestore: admin_users/{uid} (with email fallback)
  try {
    const firestore = db || getFirestore();
    const adminCol = firestore.collection('admin_users');
    const adminDoc = await adminCol.doc(uid.trim()).get();
    let data = adminDoc.exists ? adminDoc.data() : null;

    if (!adminDoc.exists && normalizedEmail && typeof adminCol.where === 'function') {
      const emailSnap = await adminCol.where('email', '==', normalizedEmail).limit(1).get();
      if (emailSnap && !emailSnap.empty && emailSnap.docs?.[0]) {
        data = emailSnap.docs[0].data();
      }
    }

    // Require active Firestore admin record - no silent bootstrap bypass
    if (!data || data.active !== true) {
      return {
        authorized: false,
        reason: data?.active === false ? 'Administrator access has been revoked' : 'User is not an active administrator in Firestore',
      };
    }

    const normalizedRole = normalizeAdminRole(data.role);
    if (!normalizedRole) {
      return { authorized: false, reason: 'Administrator record has invalid or missing role' };
    }

    const isSuper = normalizedRole === 'super_admin';
    return {
      authorized: true,
      role: normalizedRole,
      isSuperAdmin: isSuper,
      permissions: resolvePermissionsForRole(normalizedRole, data.permissions, {
        isSuperAdmin: isSuper,
      }),
      method: 'firestore',
    };
  } catch (e) {
    console.error('Admin authorization lookup error:', e?.message || e);
    // No silent bootstrap bypass - fail closed when Firestore check fails
    return {
      authorized: false,
      lookupFailed: true,
      reason: 'Unable to verify administrator record in Firestore. Check Firestore connectivity and admin_users collection.',
    };
  }
}

export async function requireAdminSession(req, res, next) {
  if (!req.session || !req.session.adminUser) {
    if (req.xhr || req.headers?.accept?.includes('application/json') || req.baseUrl?.startsWith('/api') || req.path?.startsWith('/api')) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    return res.redirect('/auth/login');
  }

  const { uid, email } = req.session.adminUser;
  const authResult = await verifyAdminAuthorization(uid, req.db, email);

  if (authResult.lookupFailed) {
    console.warn('[AUTH] Admin authorization lookup failed', { uid, email, reason: authResult.reason });
  }

  if (authResult.revoked) {
    const renderDenied = () => {
      if (req.xhr || req.headers?.accept?.includes('application/json') || req.baseUrl?.startsWith('/api') || req.path?.startsWith('/api')) {
        return res.status(403).json({ error: 'Access denied: Your administrator access has been revoked.' });
      }
      res.status(403).render('login', {
        error: 'Access denied: Your administrator access has been revoked.',
      });
    };

    if (typeof req.session.destroy === 'function') {
      return req.session.destroy(renderDenied);
    }
    return renderDenied();
  }

  if (authResult.authorized) {
    req.session.adminUser = {
      ...req.session.adminUser,
      role: authResult.role,
      isSuperAdmin: authResult.isSuperAdmin === true,
      permissions: authResult.permissions || [],
    };
    return next();
  }

  // Not authorized and not revoked -> deny access with 403
  const renderAccessDenied = () => {
    if (
      req.xhr ||
      req.headers?.accept?.includes('application/json') ||
      req.baseUrl?.startsWith('/api') ||
      req.path?.startsWith('/api')
    ) {
      return res.status(403).json({ error: 'Access denied: Administrator authorization failed.' });
    }
    res.status(403).render('login', {
      error: 'Access denied: Administrator authorization failed.',
    });
  };

  if (typeof req.session.destroy === 'function') {
    return req.session.destroy(renderAccessDenied);
  }
  return renderAccessDenied();
}
