import { fsGetDoc, randomHex, signToken, verifyToken } from './crypto.js';

export const SESSION_COOKIE = 'rb_admin_session';

export const PERMISSIONS = {
  VIEW_DASHBOARD: 'viewDashboard',
  VIEW_INSTITUTES: 'viewInstitutes',
  VIEW_SUBSCRIPTIONS: 'viewSubscriptions',
  VIEW_PLANS: 'viewPlans',
  VIEW_AUDIT: 'viewAudit',
  GRANT_TRIAL: 'grantTrial',
  ACTIVATE_PLAN: 'activatePlan',
  EXTEND_SUBSCRIPTION: 'extendSubscription',
  REVOKE_SUBSCRIPTION: 'revokeSubscription',
  MANAGE_PLANS: 'managePlans',
  DELETE_PLANS: 'deletePlans',
  MANAGE_FEATURES: 'manageFeatures',
  MANAGE_INSTITUTE_RESTRICTIONS: 'manageInstituteRestrictions',
  MANAGE_INSTITUTES: 'manageInstitutes',
  DELETE_INSTITUTES: 'deleteInstitutes',
  MANAGE_ADMINS: 'manageAdmins',
  IMPORT_DATA: 'importData',
  EXPORT_DATA: 'exportData',
  VIEW_SUPPORT: 'viewSupport',
  MANAGE_SUPPORT_NOTES: 'manageSupportNotes',
  MANAGE_BACKUPS: 'manageBackups',
  MANAGE_ANNOUNCEMENTS: 'manageAnnouncements',
  MANAGE_APP_CONFIG: 'manageAppConfig',
};

const ALL_PERMISSIONS = Object.values(PERMISSIONS);

export const ROLE_PERMISSIONS = {
  super_admin: ALL_PERMISSIONS,
  admin: [
    PERMISSIONS.VIEW_DASHBOARD,
    PERMISSIONS.VIEW_INSTITUTES,
    PERMISSIONS.VIEW_SUBSCRIPTIONS,
    PERMISSIONS.VIEW_PLANS,
    PERMISSIONS.VIEW_AUDIT,
    PERMISSIONS.GRANT_TRIAL,
    PERMISSIONS.ACTIVATE_PLAN,
    PERMISSIONS.EXTEND_SUBSCRIPTION,
    PERMISSIONS.MANAGE_INSTITUTES,
    PERMISSIONS.IMPORT_DATA,
    PERMISSIONS.EXPORT_DATA,
    PERMISSIONS.VIEW_SUPPORT,
    PERMISSIONS.MANAGE_SUPPORT_NOTES,
    PERMISSIONS.MANAGE_BACKUPS,
  ],
  billing_admin: [
    PERMISSIONS.VIEW_DASHBOARD,
    PERMISSIONS.VIEW_INSTITUTES,
    PERMISSIONS.VIEW_SUBSCRIPTIONS,
    PERMISSIONS.VIEW_PLANS,
    PERMISSIONS.VIEW_AUDIT,
    PERMISSIONS.GRANT_TRIAL,
    PERMISSIONS.ACTIVATE_PLAN,
    PERMISSIONS.EXTEND_SUBSCRIPTION,
    PERMISSIONS.MANAGE_PLANS,
    PERMISSIONS.MANAGE_FEATURES,
    PERMISSIONS.VIEW_SUPPORT,
  ],
  support: [
    PERMISSIONS.VIEW_DASHBOARD,
    PERMISSIONS.VIEW_INSTITUTES,
    PERMISSIONS.VIEW_SUBSCRIPTIONS,
    PERMISSIONS.VIEW_PLANS,
    PERMISSIONS.VIEW_AUDIT,
    PERMISSIONS.GRANT_TRIAL,
    PERMISSIONS.EXTEND_SUBSCRIPTION,
    PERMISSIONS.VIEW_SUPPORT,
    PERMISSIONS.MANAGE_SUPPORT_NOTES,
  ],
  read_only: [
    PERMISSIONS.VIEW_DASHBOARD,
    PERMISSIONS.VIEW_INSTITUTES,
    PERMISSIONS.VIEW_SUBSCRIPTIONS,
    PERMISSIONS.VIEW_PLANS,
    PERMISSIONS.VIEW_AUDIT,
    PERMISSIONS.VIEW_SUPPORT,
  ],
};

export function getSessionSecret(env) {
  return env.SESSION_SECRET || env.ADMIN_API_KEY || 'ryubreed-fallback-session-secret';
}

export function getFirebaseWebConfig(env) {
  return {
    apiKey: env.FIREBASE_WEB_API_KEY || '',
    authDomain: env.FIREBASE_AUTH_DOMAIN || `${env.FIREBASE_PROJECT_ID || 'ryubreedacedemia'}.firebaseapp.com`,
    projectId: env.FIREBASE_PROJECT_ID || 'ryubreedacedemia',
    appId: env.FIREBASE_WEB_APP_ID || '',
  };
}

export function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export async function readSession(request, env) {
  const cookies = parseCookies(request.headers.get('cookie') || '');
  const raw = cookies[SESSION_COOKIE];
  if (!raw) return null;
  const payload = await verifyToken(raw, getSessionSecret(env));
  if (!payload || !payload.uid) return null;
  return payload;
}

export async function createSessionCookie(user, csrfToken, env) {
  const payload = {
    ...user,
    csrfToken,
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  const token = await signToken(payload, getSessionSecret(env));
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=43200`;
}

export function clearSessionCookie() {
  return `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

export async function createSignedCsrfToken(env) {
  return signToken(
    { nonce: randomHex(16), exp: Date.now() + 12 * 60 * 60 * 1000 },
    getSessionSecret(env)
  );
}

export async function verifyCsrf(request, session, env) {
  const headerToken = request.headers.get('x-csrf-token') || '';
  if (!headerToken) return false;
  if (session?.csrfToken && headerToken === session.csrfToken) return true;
  const verified = await verifyToken(headerToken, getSessionSecret(env));
  return Boolean(verified);
}

export async function verifyFirebaseIdToken(idToken, env) {
  const apiKey = env.FIREBASE_WEB_API_KEY;
  if (!apiKey) {
    throw new Error('FIREBASE_WEB_API_KEY is missing in Cloudflare Pages environment.');
  }
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );
  const data = await res.json();
  const user = data?.users?.[0];
  if (!res.ok || !user?.localId) {
    throw new Error(data?.error?.message || 'Invalid Firebase ID token');
  }
  return {
    uid: user.localId,
    email: user.email || '',
    name: user.displayName || user.email || 'Administrator',
  };
}

export async function resolveAdminAuthorization(uid, email, name, env) {
  const adminDoc = await fsGetDoc(env, `admins/${uid}`).catch(() => null);
  const allowedEmails = String(env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const bootstrapUids = [env.ADMIN_BOOTSTRAP_UID, env.ADMIN_UID, env.ADMIN_ID].filter(Boolean);

  let role = null;
  let displayName = name;
  let active = true;

  if (adminDoc) {
    active = adminDoc.active !== false && String(adminDoc.status || '').toLowerCase() !== 'disabled';
    if (!active) return { authorized: false };
    role = String(adminDoc.role || 'read_only').toLowerCase();
    if (adminDoc.isSuperAdmin === true) role = 'super_admin';
    if (adminDoc.name) displayName = adminDoc.name;
  } else if (
    bootstrapUids.includes(uid) ||
    (email && allowedEmails.includes(String(email).toLowerCase()))
  ) {
    role = 'super_admin';
  } else {
    return { authorized: false };
  }

  const permissions = ROLE_PERMISSIONS[role] || ROLE_PERMISSIONS.read_only;
  return {
    authorized: true,
    user: {
      uid,
      email,
      name: displayName,
      role,
      isSuperAdmin: role === 'super_admin',
      permissions,
    },
  };
}

export function hasPermission(user, perm) {
  if (!user) return false;
  if (user.role === 'super_admin' || user.isSuperAdmin === true) return true;
  return Array.isArray(user.permissions) && user.permissions.includes(perm);
}

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
  });
}
