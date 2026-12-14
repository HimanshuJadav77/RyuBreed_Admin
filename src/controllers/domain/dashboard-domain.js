import { getFirestore, getAuth } from '../../config/firebase.js';
import { workerClient } from '../../services/worker-api.js';
import { PERMISSIONS, hasPermission } from '../../middleware/rbac.js';

export async function getWorkerHealth(req, res) {
  const health = await workerClient.checkHealth();
  return res.json({
    success: true,
    connected: health.connected,
    workerHealthy: health.connected,
    status: health.status,
    latencyMs: health.latencyMs,
    error: health.error || null,
  });
}

export function hasDirectFirestoreAccess() {
  return Boolean(
    process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY
  );
}

export function normalizeTimestamp(val) {
  if (!val) return null;
  if (typeof val === 'string') return val;
  if (typeof val === 'number') return new Date(val).toISOString();
  if (typeof val?.toDate === 'function') return val.toDate().toISOString();
  if (typeof val?._seconds === 'number') return new Date(val._seconds * 1000).toISOString();
  if (typeof val?.seconds === 'number') return new Date(val.seconds * 1000).toISOString();
  return null;
}

export function isJsonRequest(req) {
  if (!req) return false;
  return Boolean(
    req.xhr ||
    req.headers?.accept?.includes('application/json') ||
    req.baseUrl?.startsWith('/api') ||
    req.path?.startsWith('/api')
  );
}

export async function getDashboard(req, res) {
  try {
    // 1. Try authoritative Cloudflare Worker analytics first
    try {
      const resp = await workerClient.getAnalytics();
      if (resp && resp.success && resp.data) {
        const d = resp.data;
        let totalUsers = d.totalUsers;
        if (totalUsers == null && hasDirectFirestoreAccess()) {
          const usersList = await getAuth().listUsers(1000).catch(() => null);
          totalUsers = usersList?.users?.length ?? d.totalInstitutes ?? 0;
        }
        const payload = {
          totalUsers: totalUsers ?? 0,
          totalInstitutes: d.totalInstitutes || 0,
          activeSubscriptions: d.activeSubscriptions || 0,
          activeTrials: d.activeTrials || 0,
          expiredSubscriptions: d.expiredSubscriptions || 0,
          revokedSubscriptions: d.revokedSubscriptions || 0,
          unsubscribedInstitutes: d.unsubscribedInstitutes || 0,
          trialsExpiringSoon: d.trialsExpiringSoon || 0,
          totalRevenue: d.totalRevenueINR ?? d.totalRevenue ?? 0,
          revenueByCurrency: d.revenueByCurrency || {},
          verifiedPaymentsCount: d.verifiedPaymentsCount || 0,
          activePlansCount: d.activePlansCount || 0,
          totalPlansCount: d.totalPlansCount || 0,
          planDistribution: d.planDistribution || [],
          workerHealthy: true,
        };
        if (isJsonRequest(req)) {
          return res.json({
            success: true,
            data: payload,
            user: req.session.adminUser,
          });
        }
        return res.render('dashboard', {
          title: 'Executive Overview',
          ...payload,
          user: req.session.adminUser,
        });
      }
    } catch {
      // Fall back to direct Firestore Admin SDK if worker call is unavailable
    }

    if (!hasDirectFirestoreAccess()) {
      if (isJsonRequest(req)) {
        return res.json({
          success: true,
          data: {
            totalUsers: 0,
            totalInstitutes: 0,
            activeSubscriptions: 0,
            activeTrials: 0,
            expiredSubscriptions: 0,
            totalRevenue: 0,
          },
          user: req.session.adminUser,
        });
      }
      return res.render('dashboard', {
        title: 'Executive Overview',
        totalUsers: 0,
        totalInstitutes: 0,
        activeSubscriptions: 0,
        activeTrials: 0,
        expiredSubscriptions: 0,
        totalRevenue: 0,
        user: req.session.adminUser,
      });
    }

    const db = getFirestore();
    const auth = getAuth();

    // Get count of registered Firebase users using Admin SDK
    const usersList = await auth.listUsers(100).catch(() => ({ users: [] }));
    const institutesSnap = await db.collection('institutes').get().catch(() => ({ size: 0, forEach: () => { } }));
    const subsSnap = await db.collection('subscriptions').get().catch(() => ({ size: 0, forEach: () => { } }));
    const paymentsSnap = await db.collection('subscription_payments').get().catch(() => ({ size: 0, forEach: () => { } }));

    let activeSubs = 0;
    let activeTrials = 0;
    let expiredSubs = 0;

    institutesSnap.forEach((doc) => {
      const s = doc.data()?.subscriptionStatus;
      if (s === 'active') activeSubs++;
      else if (s === 'trial') activeTrials++;
      else if (s === 'expired') expiredSubs++;
    });

    let totalRevenue = 0;
    paymentsSnap.forEach((doc) => {
      totalRevenue += Number(doc.data()?.amount || 0);
    });

    if (isJsonRequest(req)) {
      return res.json({
        success: true,
        data: {
          totalUsers: usersList.users.length,
          totalInstitutes: institutesSnap.size,
          activeSubscriptions: activeSubs,
          activeTrials,
          expiredSubscriptions: expiredSubs,
          totalRevenue,
        },
        user: req.session.adminUser,
      });
    }

    res.render('dashboard', {
      title: 'Executive Overview',
      totalUsers: usersList.users.length,
      totalInstitutes: institutesSnap.size,
      activeSubscriptions: activeSubs,
      activeTrials,
      expiredSubscriptions: expiredSubs,
      totalRevenue,
      user: req.session.adminUser,
    });
  } catch (e) {
    if (isJsonRequest(req)) {
      return res.status(500).json({ success: false, error: e.message });
    }
    res.render('dashboard', {
      title: 'Executive Overview',
      totalUsers: 0,
      totalInstitutes: 0,
      activeSubscriptions: 0,
      activeTrials: 0,
      expiredSubscriptions: 0,
      totalRevenue: 0,
      user: req.session.adminUser,
      error: e.message,
    });
  }
}

export async function getMonitoring(req, res) {
  // This is handled by OperationsController
  return res.status(404).json({ success: false, error: 'Not found' });
}