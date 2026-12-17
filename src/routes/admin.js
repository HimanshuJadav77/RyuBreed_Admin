import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { AdminController } from '../controllers/admin-controller.js';
import { DataTransferController } from '../controllers/data-transfer-controller.js';
import { OperationsController } from '../controllers/operations-controller.js';
import { DATA_TRANSFER_LIMITS } from '../services/excel-schema.js';
import { requireAdminSession } from '../middleware/auth.js';
import { PERMISSIONS, requirePermission, requireSuperAdmin } from '../middleware/rbac.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: DATA_TRANSFER_LIMITS.MAX_IMPORT_FILE_BYTES },
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distHtml = path.resolve(__dirname, '../../public/dist/index.html');

const router = Router();

// Public health check endpoint (no auth required) - for monitoring / load balancers
router.get('/worker/health', AdminController.getWorkerHealth);

router.use(requireAdminSession);

function serveReactOrApi(apiHandler, requiredPermission = null) {
  return (req, res, next) => {
    if (req.xhr || req.headers?.accept?.includes('application/json') || req.baseUrl?.startsWith('/api')) {
      if (requiredPermission) {
        return requirePermission(requiredPermission)(req, res, () => apiHandler(req, res, next));
      }
      return apiHandler(req, res, next);
    }
    return res.sendFile(distHtml);
  };
}

router.get('/', serveReactOrApi(AdminController.getDashboard, PERMISSIONS.VIEW_DASHBOARD));
router.get('/institutes', serveReactOrApi(AdminController.getInstitutes, PERMISSIONS.VIEW_INSTITUTES));
router.get('/subscriptions', serveReactOrApi(AdminController.getSubscriptions, PERMISSIONS.VIEW_SUBSCRIPTIONS));
router.get('/audit', serveReactOrApi(OperationsController.getFilteredAuditLogs, PERMISSIONS.VIEW_AUDIT));
router.get('/audit/export', requirePermission(PERMISSIONS.VIEW_AUDIT), OperationsController.exportAuditLogs);
router.all(['/audit', '/audit/*'], (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  return OperationsController.rejectAuditMutation(req, res);
});
router.get('/plans', serveReactOrApi(AdminController.getPlans, PERMISSIONS.VIEW_PLANS));
router.get('/admins', serveReactOrApi(AdminController.listAdmins, PERMISSIONS.MANAGE_ADMINS));

// Subscription mutation actions -> Handed off to Cloudflare Worker API (REG-IMPL-01)
router.post('/trials/grant', requirePermission(PERMISSIONS.GRANT_TRIAL), AdminController.grantTrial);
router.post('/plans/activate', requirePermission(PERMISSIONS.ACTIVATE_PLAN), AdminController.activatePlan);
router.post('/plans/update', requirePermission(PERMISSIONS.MANAGE_PLANS), AdminController.updatePlans);
router.post('/plans/create', requirePermission(PERMISSIONS.MANAGE_PLANS), AdminController.createPlan);
router.put('/plans/:planId', requirePermission(PERMISSIONS.MANAGE_PLANS), AdminController.updatePlanById);
router.post('/plans/:planId/update', requirePermission(PERMISSIONS.MANAGE_PLANS), AdminController.updatePlanById);
router.post('/plans/:planId/duplicate', requirePermission(PERMISSIONS.MANAGE_PLANS), AdminController.duplicatePlan);
router.patch('/plans/:planId/status', requirePermission(PERMISSIONS.MANAGE_PLANS), AdminController.setPlanStatus);
router.post('/plans/:planId/status', requirePermission(PERMISSIONS.MANAGE_PLANS), AdminController.setPlanStatus);
router.delete('/plans/:planId', requirePermission(PERMISSIONS.DELETE_PLANS), AdminController.deletePlan);
router.post('/plans/:planId/delete', requirePermission(PERMISSIONS.DELETE_PLANS), AdminController.deletePlan);
router.post('/subscriptions/extend', requirePermission(PERMISSIONS.EXTEND_SUBSCRIPTION), AdminController.extendSubscription);
router.post('/subscriptions/revoke', requirePermission(PERMISSIONS.REVOKE_SUBSCRIPTION), AdminController.revokeSubscription);
router.get('/features', serveReactOrApi(AdminController.getFeatures, PERMISSIONS.VIEW_PLANS));
router.post('/features/update', requirePermission(PERMISSIONS.MANAGE_FEATURES), AdminController.updateFeatures);
router.post('/features/create', requirePermission(PERMISSIONS.MANAGE_FEATURES), AdminController.createFeature);
router.delete('/features/:key', requirePermission(PERMISSIONS.MANAGE_FEATURES), AdminController.deleteFeature);
router.post('/institutes/restrictions', requirePermission(PERMISSIONS.MANAGE_INSTITUTE_RESTRICTIONS), AdminController.updateInstituteRestrictions);
router.post('/institutes', requirePermission(PERMISSIONS.MANAGE_INSTITUTES), AdminController.createInstitute);
router.put('/institutes/:instituteId', requirePermission(PERMISSIONS.MANAGE_INSTITUTES), AdminController.updateInstitute);
router.post('/institutes/:instituteId/update', requirePermission(PERMISSIONS.MANAGE_INSTITUTES), AdminController.updateInstitute);
router.post('/institutes/suspend', requireSuperAdmin(), AdminController.suspendInstitute);
router.post('/institutes/reactivate', requireSuperAdmin(), AdminController.reactivateInstitute);
router.post('/institutes/archive', requireSuperAdmin(), AdminController.archiveInstitute);
router.post('/institutes/restore', requireSuperAdmin(), AdminController.restoreInstitute);
router.delete('/institutes/:instituteId', requireSuperAdmin(), AdminController.deleteInstitute);
router.post('/institutes/:instituteId/delete', requireSuperAdmin(), AdminController.deleteInstitute);
router.get('/payments', requirePermission(PERMISSIONS.VIEW_SUBSCRIPTIONS), AdminController.listPayments);
router.get('/trials', requirePermission(PERMISSIONS.VIEW_SUBSCRIPTIONS), AdminController.listTrials);
router.post('/subscriptions/cancel', requireSuperAdmin(), AdminController.cancelSubscription);
router.post('/subscriptions/restore', requireSuperAdmin(), AdminController.restoreSubscription);
router.post('/licenses/revalidate', requireSuperAdmin(), AdminController.revalidateLicense);
router.post('/payments/reconcile', requireSuperAdmin(), AdminController.reconcilePayment);
router.get('/app-config', serveReactOrApi(AdminController.getAppConfig, PERMISSIONS.VIEW_DASHBOARD));
router.post('/app-config', requirePermission(PERMISSIONS.MANAGE_APP_CONFIG), AdminController.updateAppConfig);
router.get('/announcements', serveReactOrApi(AdminController.listAnnouncements, PERMISSIONS.VIEW_DASHBOARD));
router.post('/announcements', requirePermission(PERMISSIONS.MANAGE_ANNOUNCEMENTS), AdminController.saveAnnouncement);
router.post('/announcements/preview', requirePermission(PERMISSIONS.MANAGE_ANNOUNCEMENTS), AdminController.previewAnnouncement);
router.post('/announcements/:id/process-queue', requirePermission(PERMISSIONS.MANAGE_ANNOUNCEMENTS), AdminController.processAnnouncementQueue);
router.get('/announcements/:id/queue-status', requirePermission(PERMISSIONS.VIEW_DASHBOARD), AdminController.getAnnouncementQueueStatus);
router.delete('/announcements/:id', requirePermission(PERMISSIONS.MANAGE_ANNOUNCEMENTS), AdminController.deleteAnnouncement);

// Data Import / Export (Phase 8)
router.get('/data-transfer', serveReactOrApi(DataTransferController.getMetadata, PERMISSIONS.EXPORT_DATA));
router.get('/data-transfer/template', requirePermission(PERMISSIONS.IMPORT_DATA), DataTransferController.downloadTemplate);
router.post(
  '/data-transfer/import/preview',
  requirePermission(PERMISSIONS.IMPORT_DATA),
  (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        return res.status(400).json({ success: false, error: err.message });
      }
      return next();
    });
  },
  DataTransferController.previewImport
);
router.post('/data-transfer/import/confirm', requirePermission(PERMISSIONS.IMPORT_DATA), DataTransferController.confirmImport);
router.post('/data-transfer/import/errors', requirePermission(PERMISSIONS.IMPORT_DATA), DataTransferController.downloadErrorReport);
router.post('/data-transfer/export', requirePermission(PERMISSIONS.EXPORT_DATA), DataTransferController.startExport);
router.get('/data-transfer/export/:jobId/status', requirePermission(PERMISSIONS.EXPORT_DATA), DataTransferController.getExportStatus);
router.get('/data-transfer/export/:jobId/download', requirePermission(PERMISSIONS.EXPORT_DATA), DataTransferController.downloadExport);

// Institute Data Single-Record CRUD & Real-Time SSE Stream
router.get('/institutes/:instituteId/data/stream', requirePermission(PERMISSIONS.VIEW_INSTITUTES), AdminController.streamInstituteData);
router.get('/institutes/:instituteId/data/:entity', requirePermission(PERMISSIONS.VIEW_INSTITUTES), AdminController.getInstituteData);
router.get('/institutes/:instituteId/data/:entity/:recordId', requirePermission(PERMISSIONS.VIEW_INSTITUTES), AdminController.getInstituteRecord);
router.post('/institutes/:instituteId/data/:entity', requirePermission(PERMISSIONS.MANAGE_INSTITUTES), AdminController.createInstituteData);
router.put('/institutes/:instituteId/data/:entity/:recordId', requirePermission(PERMISSIONS.MANAGE_INSTITUTES), AdminController.updateInstituteData);
router.delete('/institutes/:instituteId/data/:entity/:recordId', requirePermission(PERMISSIONS.MANAGE_INSTITUTES), AdminController.deleteInstituteData);

// Operations, Monitoring, Support, Backups & Jobs (Phase 9)
router.get('/monitoring', requirePermission(PERMISSIONS.VIEW_DASHBOARD), OperationsController.getMonitoring);
router.get('/support', serveReactOrApi(OperationsController.getSupportInstitute, PERMISSIONS.VIEW_SUPPORT));
router.get('/support/:instituteId', requirePermission(PERMISSIONS.VIEW_SUPPORT), OperationsController.getSupportInstitute);
router.post('/support/:instituteId/notes', requirePermission(PERMISSIONS.MANAGE_SUPPORT_NOTES), OperationsController.createSupportNote);
router.patch('/support/:instituteId/notes/:noteId', requirePermission(PERMISSIONS.MANAGE_SUPPORT_NOTES), OperationsController.updateSupportNote);
router.delete('/support/:instituteId/notes/:noteId', requirePermission(PERMISSIONS.MANAGE_SUPPORT_NOTES), OperationsController.deleteSupportNote);
router.get('/backups/:instituteId', requirePermission(PERMISSIONS.VIEW_SUPPORT), OperationsController.getBackupOverview);
router.post('/backups/:instituteId/backup', requirePermission(PERMISSIONS.MANAGE_BACKUPS), OperationsController.triggerBackup);
router.post('/backups/:instituteId/restore', requireSuperAdmin(), OperationsController.triggerRestore);
router.get('/jobs', requirePermission(PERMISSIONS.VIEW_DASHBOARD), OperationsController.listJobs);
router.get('/jobs/:jobId', requirePermission(PERMISSIONS.VIEW_DASHBOARD), OperationsController.getJobDetails);
router.post('/jobs/:jobId/retry', requirePermission(PERMISSIONS.EXPORT_DATA), OperationsController.retryJob);
router.post('/jobs/cleanup', requirePermission(PERMISSIONS.VIEW_DASHBOARD), OperationsController.cleanupJobs);

// Super Admin-only Admin Management
router.post('/admins', requireSuperAdmin(), AdminController.createAdmin);
router.patch('/admins/:uid', requireSuperAdmin(), AdminController.updateAdmin);
router.post('/admins/:uid/update', requireSuperAdmin(), AdminController.updateAdmin);
router.delete('/admins/:uid', requireSuperAdmin(), AdminController.revokeAdmin);
router.post('/admins/:uid/revoke', requireSuperAdmin(), AdminController.revokeAdmin);

export default router;