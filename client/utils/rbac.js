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
};

export function isSuperAdmin(user) {
  if (!user) return false;
  return user.role === 'super_admin' || user.isSuperAdmin === true;
}

export function hasPermission(user, permission) {
  if (!user) return false;
  if (isSuperAdmin(user)) return true;
  if (!permission) return false;
  return Array.isArray(user.permissions) && user.permissions.includes(permission);
}

export function formatRoleLabel(userOrRole) {
  if (userOrRole && typeof userOrRole === 'object') {
    if (isSuperAdmin(userOrRole)) return 'Super Admin';
    return formatRoleLabel(userOrRole.role);
  }
  switch ((userOrRole || '').toLowerCase()) {
    case 'super_admin':
      return 'Super Admin';
    case 'admin':
      return 'Admin';
    case 'support':
      return 'Support';
    case 'read_only':
      return 'Read Only';
    default:
      return 'Admin';
  }
}

