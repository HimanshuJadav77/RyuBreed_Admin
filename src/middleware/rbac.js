export const ADMIN_ROLES = ['super_admin', 'admin', 'billing_admin', 'support', 'read_only'];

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

export function isValidAdminRole(role) {
  return typeof role === 'string' && ADMIN_ROLES.includes(role.trim().toLowerCase());
}

export function normalizeAdminRole(role) {
  if (typeof role !== 'string') return null;
  const r = role.trim().toLowerCase();
  return ADMIN_ROLES.includes(r) ? r : null;
}

export function isSuperAdminUser(user) {
  if (!user) return false;
  return user.role === 'super_admin' || user.isSuperAdmin === true;
}

export function resolvePermissionsForRole(role, customPermissions = null, options = {}) {
  if (options.isSuperAdmin || role === 'super_admin') {
    return [...ROLE_PERMISSIONS.super_admin];
  }
  const normalized = normalizeAdminRole(role);
  if (!normalized) return [];
  const base = ROLE_PERMISSIONS[normalized] || [];
  if (Array.isArray(customPermissions) && customPermissions.length > 0 && normalized === 'admin') {
    // Custom permissions for admin never grant manageAdmins (Super Admin-only)
    const allowedSet = new Set(ALL_PERMISSIONS.filter((p) => p !== PERMISSIONS.MANAGE_ADMINS));
    return customPermissions.filter((p) => typeof p === 'string' && allowedSet.has(p));
  }
  return [...base];
}

export function hasPermission(user, permission) {
  if (!user) return false;
  if (isSuperAdminUser(user)) return true;
  if (!permission) return false;
  return Array.isArray(user.permissions) && user.permissions.includes(permission);
}

function sendForbidden(req, res, message) {
  const expectsJson =
    req.xhr ||
    req.headers?.accept?.includes('application/json') ||
    req.baseUrl?.startsWith('/api') ||
    req.path?.startsWith('/api') ||
    req.originalUrl?.startsWith('/api');

  if (expectsJson) {
    return res.status(403).json({ success: false, error: message });
  }
  return res.status(403).render('login', { error: message });
}

export function requirePermission(permission) {
  return (req, res, next) => {
    const user = req.session?.adminUser;
    if (!user) {
      return sendForbidden(req, res, 'Authentication required.');
    }
    if (hasPermission(user, permission)) {
      return next();
    }
    return sendForbidden(
      req,
      res,
      `Forbidden: Your role (${user.role || 'unknown'}) lacks the "${permission}" permission.`
    );
  };
}

export function requireSuperAdmin() {
  return (req, res, next) => {
    const user = req.session?.adminUser;
    if (!user || !isSuperAdminUser(user)) {
      return sendForbidden(
        req,
        res,
        'Forbidden: Super Admin privileges are required for this operation.'
      );
    }
    return next();
  };
}