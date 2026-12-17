// AdminController - Facade re-exporting domain modules for 100% backward compatibility
// All existing routes and tests continue to work without changes

import * as dashboardDomain from './domain/dashboard-domain.js';
import * as institutesDomain from './domain/institutes-domain.js';
import * as subscriptionsDomain from './domain/subscriptions-domain.js';
import * as plansDomain from './domain/plans-domain.js';
import * as featuresDomain from './domain/features-domain.js';
import * as adminsDomain from './domain/admins-domain.js';
import * as appConfigDomain from './domain/app-config-domain.js';
import * as announcementsDomain from './domain/announcements-domain.js';
import * as instituteDataDomain from './domain/institute-data-domain.js';

export const AdminController = {
  // Dashboard & Monitoring
  getDashboard: dashboardDomain.getDashboard,
  getWorkerHealth: dashboardDomain.getWorkerHealth,

  // Institutes
  getInstitutes: institutesDomain.getInstitutes,
  createInstitute: institutesDomain.createInstitute,
  updateInstitute: institutesDomain.updateInstitute,
  suspendInstitute: institutesDomain.suspendInstitute,
  reactivateInstitute: institutesDomain.reactivateInstitute,
  archiveInstitute: institutesDomain.archiveInstitute,
  restoreInstitute: institutesDomain.restoreInstitute,
  deleteInstitute: institutesDomain.deleteInstitute,
  updateInstituteRestrictions: institutesDomain.updateInstituteRestrictions,

  // Subscriptions
  getSubscriptions: subscriptionsDomain.getSubscriptions,
  grantTrial: subscriptionsDomain.grantTrial,
  activatePlan: subscriptionsDomain.activatePlan,
  extendSubscription: subscriptionsDomain.extendSubscription,
  revokeSubscription: subscriptionsDomain.revokeSubscription,
  listPayments: subscriptionsDomain.listPayments,
  listTrials: subscriptionsDomain.listTrials,
  cancelSubscription: subscriptionsDomain.cancelSubscription,
  restoreSubscription: subscriptionsDomain.restoreSubscription,
  revalidateLicense: subscriptionsDomain.revalidateLicense,
  reconcilePayment: subscriptionsDomain.reconcilePayment,

  // Plans
  getPlans: plansDomain.getPlans,
  createPlan: plansDomain.createPlan,
  updatePlanById: plansDomain.updatePlanById,
  duplicatePlan: plansDomain.duplicatePlan,
  setPlanStatus: plansDomain.setPlanStatus,
  deletePlan: plansDomain.deletePlan,
  updatePlans: plansDomain.updatePlans,

  // Features
  getFeatures: featuresDomain.getFeatures,
  updateFeatures: featuresDomain.updateFeatures,
  createFeature: featuresDomain.createFeature,
  deleteFeature: featuresDomain.deleteFeature,

  // Admins (Super Admin-only)
  listAdmins: adminsDomain.listAdmins,
  createAdmin: adminsDomain.createAdmin,
  updateAdmin: adminsDomain.updateAdmin,
  revokeAdmin: adminsDomain.revokeAdmin,

  // App Config
  getAppConfig: appConfigDomain.getAppConfig,
  updateAppConfig: appConfigDomain.updateAppConfig,

  // Announcements
  listAnnouncements: announcementsDomain.listAnnouncements,
  saveAnnouncement: announcementsDomain.saveAnnouncement,
  processAnnouncementQueue: announcementsDomain.processAnnouncementQueue,
  getAnnouncementQueueStatus: announcementsDomain.getAnnouncementQueueStatus,
  previewAnnouncement: announcementsDomain.previewAnnouncement,
  deleteAnnouncement: announcementsDomain.deleteAnnouncement,

  // Institute Data Single-Record CRUD & Real-Time Stream
  streamInstituteData: instituteDataDomain.streamInstituteData,
  getInstituteData: instituteDataDomain.getInstituteData,
  getInstituteRecord: instituteDataDomain.getInstituteRecord,
  createInstituteData: instituteDataDomain.createInstituteData,
  updateInstituteData: instituteDataDomain.updateInstituteData,
  deleteInstituteData: instituteDataDomain.deleteInstituteData,
};

// Re-export individual domain modules for direct imports if needed
export { dashboardDomain, institutesDomain, subscriptionsDomain, plansDomain, featuresDomain, adminsDomain, appConfigDomain, announcementsDomain, instituteDataDomain };