import { Router } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { AdminController } from '../controllers/admin-controller.js';
import { requireAdminSession } from '../middleware/auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distHtml = path.resolve(__dirname, '../../public/dist/index.html');

const router = Router();

router.use(requireAdminSession);

function serveReactOrApi(apiHandler) {
  return (req, res, next) => {
    if (req.xhr || req.headers?.accept?.includes('application/json') || req.baseUrl?.startsWith('/api')) {
      return apiHandler(req, res, next);
    }
    return res.sendFile(distHtml);
  };
}

router.get('/', serveReactOrApi(AdminController.getDashboard));
router.get('/institutes', serveReactOrApi(AdminController.getInstitutes));
router.get('/subscriptions', serveReactOrApi(AdminController.getSubscriptions));
router.get('/audit', serveReactOrApi(AdminController.getAuditLogs));
router.get('/plans', serveReactOrApi(AdminController.getPlans));

// Subscription mutation actions -> Handed off to Cloudflare Worker API (REG-IMPL-01)
router.post('/trials/grant', AdminController.grantTrial);
router.post('/plans/activate', AdminController.activatePlan);
router.post('/plans/update', AdminController.updatePlans);
router.post('/plans/create', AdminController.createPlan);
router.put('/plans/:planId', AdminController.updatePlanById);
router.post('/plans/:planId/update', AdminController.updatePlanById);
router.post('/plans/:planId/duplicate', AdminController.duplicatePlan);
router.patch('/plans/:planId/status', AdminController.setPlanStatus);
router.post('/plans/:planId/status', AdminController.setPlanStatus);
router.delete('/plans/:planId', AdminController.deletePlan);
router.post('/plans/:planId/delete', AdminController.deletePlan);
router.post('/subscriptions/extend', AdminController.extendSubscription);
router.post('/subscriptions/revoke', AdminController.revokeSubscription);

export default router;
