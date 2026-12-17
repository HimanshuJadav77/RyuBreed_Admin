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

const PERMISSION_ALIASES = {
  'dashboard.view': [PERMISSIONS.VIEW_DASHBOARD],
  'institutes.view': [PERMISSIONS.VIEW_INSTITUTES],
  'institutes.manage': [PERMISSIONS.MANAGE_INSTITUTES],
  'institutes.restrictions': [PERMISSIONS.MANAGE_INSTITUTE_RESTRICTIONS],
  'institutes.delete': [PERMISSIONS.DELETE_INSTITUTES],
  'subscriptions.view': [PERMISSIONS.VIEW_SUBSCRIPTIONS],
  'subscriptions.manage': [
    PERMISSIONS.ACTIVATE_PLAN,
    PERMISSIONS.EXTEND_SUBSCRIPTION,
    PERMISSIONS.REVOKE_SUBSCRIPTION,
    PERMISSIONS.GRANT_TRIAL,
  ],
  'plans.view': [PERMISSIONS.VIEW_PLANS],
  'plans.manage': [PERMISSIONS.MANAGE_PLANS, PERMISSIONS.MANAGE_FEATURES, PERMISSIONS.DELETE_PLANS],
  'features.view': [PERMISSIONS.VIEW_PLANS, PERMISSIONS.MANAGE_FEATURES],
  'features.manage': [PERMISSIONS.MANAGE_FEATURES],
  'app_config.view': [PERMISSIONS.VIEW_DASHBOARD, PERMISSIONS.MANAGE_FEATURES],
  'app_config.manage': [PERMISSIONS.MANAGE_FEATURES, PERMISSIONS.MANAGE_PLANS, PERMISSIONS.MANAGE_APP_CONFIG],
  'announcements.view': [PERMISSIONS.VIEW_DASHBOARD, PERMISSIONS.VIEW_INSTITUTES],
  'announcements.manage': [PERMISSIONS.MANAGE_ANNOUNCEMENTS],
  'data_transfer.view': [PERMISSIONS.IMPORT_DATA, PERMISSIONS.EXPORT_DATA],
  'support.view': [PERMISSIONS.VIEW_SUPPORT],
  'support.manage': [PERMISSIONS.MANAGE_SUPPORT_NOTES, PERMISSIONS.MANAGE_BACKUPS],
  'backups.restore': [PERMISSIONS.MANAGE_BACKUPS],
  'audit.view': [PERMISSIONS.VIEW_AUDIT],
  'admins.view': [PERMISSIONS.MANAGE_ADMINS],
  'admins.manage': [PERMISSIONS.MANAGE_ADMINS],
};

export function isSuperAdmin(user) {
  if (!user) return false;
  return user.role === 'super_admin' || user.isSuperAdmin === true;
}

export function hasPermission(user, permission) {
  if (!user) return false;
  if (isSuperAdmin(user)) return true;
  if (!permission) return false;
  const userPerms = Array.isArray(user.permissions) ? user.permissions : [];
  if (userPerms.includes(permission)) return true;
  const mapped = PERMISSION_ALIASES[permission];
  if (mapped) {
    return mapped.some((key) => userPerms.includes(key));
  }
  return false;
}

export function getDefaultTab(user) {
  const candidates = [
    ['dashboard', 'dashboard.view'],
    ['institutes', 'institutes.view'],
    ['subscriptions', 'subscriptions.view'],
    ['plans', 'plans.view'],
    ['support', 'support.view'],
    ['audit', 'audit.view'],
  ];
  for (const [tab, perm] of candidates) {
    if (hasPermission(user, perm)) return tab;
  }
  return 'dashboard';
}

export function formatRoleLabel(userOrRole) {
  if (userOrRole && typeof userOrRole === 'object') {
    if (isSuperAdmin(userOrRole)) return 'Super Admin';
    return formatRoleLabel(userOrRole.role);
  }
  switch ((userOrRole || '').toLowerCase()) {
    case 'super_admin':
      return 'Super Admin';
    case 'billing_admin':
      return 'Billing Admin';
    case 'admin':
      return 'Admin';
    case 'support':
    case 'support_agent':
      return 'Support';
    case 'read_only':
      return 'Read Only';
    default:
      return 'Admin';
  }
}