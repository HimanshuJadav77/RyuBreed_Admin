import { getFirestore, getAuth, admin } from '../config/firebase.js';
import { WorkerApiClient } from '../services/worker-api.js';
import {
  isSuperAdminUser,
  normalizeAdminRole,
  resolvePermissionsForRole,
} from '../middleware/rbac.js';
import { WORKSHEET_DEFS } from '../services/excel-schema.js';

const workerClient = new WorkerApiClient();

function hasDirectFirestoreAccess() {
  return Boolean(
    process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY
  );
}

function normalizeTimestamp(val) {
  if (!val) return null;
  if (typeof val === 'string') return val;
  if (typeof val === 'number') return new Date(val).toISOString();
  if (typeof val?.toDate === 'function') return val.toDate().toISOString();
  if (typeof val?._seconds === 'number') return new Date(val._seconds * 1000).toISOString();
  if (typeof val?.seconds === 'number') return new Date(val.seconds * 1000).toISOString();
  return null;
}

function isJsonRequest(req) {
  if (!req) return false;
  return Boolean(
    req.xhr ||
    req.headers?.accept?.includes('application/json') ||
    req.baseUrl?.startsWith('/api') ||
    req.path?.startsWith('/api')
  );
}

export class AdminController {
  static async getDashboard(req, res) {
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

      db = db || getFirestore();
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

  static async getInstitutes(req, res) {
    const search = (req.query.search || '').toLowerCase().trim();
    let connectionWarning = null;
    try {
      let institutes = [];
      try {
        const resp = await workerClient.listInstitutes(null, search);
        institutes = resp.data || [];
      } catch (workerErr) {
        // Fallback to direct Firestore Admin SDK only if credentials are configured
        if (hasDirectFirestoreAccess()) {
          try {
            db = db || getFirestore();
            const snap = await db.collection('institutes').limit(50).get();
            snap.forEach((doc) => {
              const data = doc.data();
              data.id = doc.id;
              if (!search || data.name?.toLowerCase().includes(search) || data.email?.toLowerCase().includes(search) || doc.id.toLowerCase().includes(search)) {
                institutes.push(data);
              }
            });
          } catch (fsErr) {
            console.error('[Admin Dashboard] Direct Firestore query error:', fsErr.message);
            connectionWarning = `Firestore access error: ${fsErr.message}. Verify FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY in .env.`;
          }
        } else {
          connectionWarning = 'Firebase Admin credentials not found in .env. Configure FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY in .env.';
        }
      }

      // Enrich institutes with academic footprint and license mirror (students, batches, license status)
      if (hasDirectFirestoreAccess() && institutes.length > 0) {
        try {
          db = db || getFirestore();
          await Promise.all(
            institutes.map(async (inst) => {
              const instId = inst.id || inst._id;
              if (!inst.id) inst.id = instId;
              try {
                const [sSnap, bSnap, licSnap] = await Promise.all([
                  db.collection(`institutes/${instId}/students`).count().get().catch(() => null),
                  db.collection(`institutes/${instId}/batches`).count().get().catch(() => null),
                  db.doc(`institutes/${instId}/license/current`).get().catch(() => null),
                ]);
                if (sSnap) inst.studentsCount = sSnap.data().count;
                if (bSnap) inst.batchesCount = bSnap.data().count;
                if (licSnap && licSnap.exists) {
                  const lic = licSnap.data();
                  inst.licenseStatus = lic.status || inst.subscriptionStatus;
                  inst.validUntil = normalizeTimestamp(lic.validUntil) || normalizeTimestamp(inst.validUntil) || normalizeTimestamp(inst.trialEndsAt);
                  inst.licenseKey = lic.licenseKey || inst.licenseKey;
                  if (lic.isTrial && lic.status !== 'revoked' && lic.status !== 'expired') {
                    inst.licenseStatus = 'trial';
                  }
                  if (lic.isLifetime) inst.isLifetime = true;
                  if (lic.planId) inst.planTier = lic.planId;
                } else {
                  inst.validUntil = normalizeTimestamp(inst.validUntil) || normalizeTimestamp(inst.trialEndsAt);
                }
              } catch {
                // Non-blocking
              }
            })
          );
        } catch {
          // Non-blocking
        }
      }

      if (isJsonRequest(req)) {
        return res.json({
          success: true,
          institutes,
          search,
          user: req.session.adminUser,
          connectionWarning,
        });
      }

      res.render('institutes', {
        title: 'Institute Directory & Management',
        institutes,
        search,
        user: req.session.adminUser,
        connectionWarning,
      });
    } catch (e) {
      if (isJsonRequest(req)) {
        return res.status(500).json({ success: false, error: e.message, institutes: [] });
      }
      res.render('institutes', {
        title: 'Institute Directory & Management',
        institutes: [],
        search,
        user: req.session.adminUser,
        error: e.message,
        connectionWarning: e.message,
      });
    }
  }

  static async getSubscriptions(req, res) {
    const statusFilter = req.query.status || 'all';
    try {
      let subscriptions = [];
      try {
        const resp = await workerClient.listSubscriptions(null, statusFilter);
        subscriptions = resp.data || [];
      } catch (workerErr) {
        // Fallback to direct Firestore Admin SDK only if credentials are configured
        if (hasDirectFirestoreAccess()) {
          try {
            db = db || getFirestore();
            let query = db.collection('subscriptions');
            if (statusFilter !== 'all') {
              query = query.where('status', '==', statusFilter);
            }
            const snap = await query.limit(50).get();
            snap.forEach((doc) => {
              const d = doc.data();
              d.id = doc.id;
              subscriptions.push(d);
            });
          } catch {
            // Direct query failed gracefully
          }
        }
      }

      subscriptions = subscriptions.map((s) => ({
        ...s,
        startAt: normalizeTimestamp(s.startAt || s.startDate),
        endAt: normalizeTimestamp(s.endAt || s.validUntil || s.endDate),
      }));

      // Enrich subscriptions with institute name/email/phone from Firestore/Auth if missing
      if (hasDirectFirestoreAccess() && subscriptions.length > 0) {
        try {
          const fsDb = db || getFirestore();
          const uniqueIds = Array.from(
            new Set(subscriptions.map((s) => s.instituteId || s.userId).filter(Boolean))
          );
          const instInfoMap = new Map();
          await Promise.all(
            uniqueIds.map(async (id) => {
              try {
                const instSnap = await fsDb.collection('institutes').doc(id).get();
                if (instSnap.exists) {
                  const d = instSnap.data() || {};
                  instInfoMap.set(id, {
                    name: d.name || d.instituteName || null,
                    email: d.email || null,
                    phone: d.phone || null,
                    accountStatus: d.accountStatus || d.status || null,
                  });
                  return;
                }
                const userSnap = await fsDb.collection('users').doc(id).get();
                if (userSnap.exists) {
                  const d = userSnap.data() || {};
                  instInfoMap.set(id, {
                    name: d.instituteName || d.name || d.displayName || null,
                    email: d.email || null,
                    phone: d.phone || d.phoneNumber || null,
                    accountStatus: d.status || null,
                  });
                  return;
                }
              } catch {
                // Non-blocking per-id lookup
              }
            })
          );

          subscriptions = subscriptions.map((s) => {
            const key = s.instituteId || s.userId;
            const info = key ? instInfoMap.get(key) : null;
            if (!info) return s;
            return {
              ...s,
              instituteName: s.instituteName || info.name || undefined,
              instituteEmail: s.instituteEmail || info.email || undefined,
              institutePhone: s.institutePhone || info.phone || undefined,
              instituteAccountStatus: s.instituteAccountStatus || info.accountStatus || undefined,
            };
          });
        } catch {
          // Non-blocking enrichment
        }
      }

      if (isJsonRequest(req)) {
        return res.json({
          success: true,
          subscriptions,
          statusFilter,
          user: req.session.adminUser,
        });
      }

      res.render('subscriptions', {
        title: 'Subscription Ledger',
        subscriptions,
        statusFilter,
        user: req.session.adminUser,
      });
    } catch (e) {
      if (isJsonRequest(req)) {
        return res.status(500).json({ success: false, error: e.message, subscriptions: [] });
      }
      res.render('subscriptions', {
        title: 'Subscription Ledger',
        subscriptions: [],
        statusFilter: 'all',
        user: req.session.adminUser,
        error: e.message,
      });
    }
  }

  static async getAuditLogs(req, res) {
    try {
      let logs = [];
      try {
        const resp = await workerClient.getAuditLogs(null);
        logs = resp.data || [];
      } catch (workerErr) {
        // Fallback to direct Firestore Admin SDK only if credentials are configured
        if (hasDirectFirestoreAccess()) {
          try {
            db = db || getFirestore();
            const snap = await db.collection('subscription_audit_logs').limit(100).get();
            snap.forEach((doc) => {
              const d = doc.data();
              d.id = doc.id;
              logs.push(d);
            });
          } catch {
            // Direct query failed gracefully
          }
        }
      }

      if (isJsonRequest(req)) {
        return res.json({
          success: true,
          logs,
          user: req.session.adminUser,
        });
      }

      res.render('audit', {
        title: 'Security & Audit Logs',
        logs,
        user: req.session.adminUser,
      });
    } catch (e) {
      if (isJsonRequest(req)) {
        return res.status(500).json({ success: false, error: e.message, logs: [] });
      }
      res.render('audit', {
        title: 'Security & Audit Logs',
        logs: [],
        user: req.session.adminUser,
        error: e.message,
      });
    }
  }

  // Authoritative mutations routed exclusively through Cloudflare Worker (REG-IMPL-01)
  static async grantTrial(req, res) {
    const { instituteId, durationDays, reason } = req.body;
    try {
      if (!instituteId) {
        throw new Error('Institute ID is required');
      }
      await workerClient.grantTrial(instituteId, Number(durationDays), reason, null);
      if (isJsonRequest(req)) {
        return res.json({ success: true, message: 'Trial granted successfully' });
      }
      return res.redirect('/institutes?success=Trial+granted+successfully');
    } catch (e) {
      console.error('[AdminController] grantTrial error:', e.message);
      if (isJsonRequest(req)) {
        return res.status(400).json({ success: false, error: 'Worker subscription API error: ' + e.message });
      }
      return res.redirect(`/institutes?error=${encodeURIComponent('Worker subscription API error: ' + e.message)}`);
    }
  }

  static async activatePlan(req, res) {
    const { instituteId, planTier, planId, durationMonths, durationDays, reason } = req.body;
    const selectedPlanId = planId || planTier;
    try {
      if (!instituteId) {
        throw new Error('Institute ID is required');
      }
      if (!selectedPlanId) {
        throw new Error('Plan selection is required');
      }
      if (durationDays !== undefined && Number(durationDays) > 0) {
        await workerClient.callWorker('/admin/subscriptions/activate', 'POST', {
          instituteId,
          planTier: selectedPlanId,
          durationDays: Number(durationDays),
          reason,
        });
      } else {
        await workerClient.activatePlan(instituteId, selectedPlanId, Number(durationMonths || 12), reason, null);
      }
      if (isJsonRequest(req)) {
        return res.json({ success: true, message: 'Plan activated and synchronized successfully' });
      }
      return res.redirect('/institutes?success=Plan+activated+and+synchronized+successfully');
    } catch (e) {
      console.error('[AdminController] activatePlan error:', e.message);
      if (isJsonRequest(req)) {
        return res.status(400).json({ success: false, error: 'Worker subscription API error: ' + e.message });
      }
      return res.redirect(`/institutes?error=${encodeURIComponent('Worker subscription API error: ' + e.message)}`);
    }
  }

  static async extendSubscription(req, res) {
    const { subscriptionId, days, reason } = req.body;
    try {
      if (!subscriptionId) {
        throw new Error('Subscription ID is required');
      }
      await workerClient.extendSubscription(subscriptionId, Number(days), reason, null);
      if (isJsonRequest(req)) {
        return res.json({ success: true, message: 'Subscription extended successfully' });
      }
      return res.redirect('/subscriptions?success=Subscription+extended+successfully');
    } catch (e) {
      console.error('[AdminController] extendSubscription error:', e.message);
      if (isJsonRequest(req)) {
        return res.status(400).json({ success: false, error: 'Worker subscription API error: ' + e.message });
      }
      return res.redirect(`/subscriptions?error=${encodeURIComponent('Worker subscription API error: ' + e.message)}`);
    }
  }

  static async revokeSubscription(req, res) {
    const { instituteId, reason } = req.body;
    try {
      if (!instituteId) {
        throw new Error('Institute ID is required');
      }
      await workerClient.revokeSubscription(instituteId, reason, null);
      if (isJsonRequest(req)) {
        return res.json({ success: true, message: 'Subscription revoked successfully' });
      }
      return res.redirect('/institutes?success=Subscription+revoked+successfully');
    } catch (e) {
      console.error('[AdminController] revokeSubscription error:', e.message);
      if (isJsonRequest(req)) {
        return res.status(400).json({ success: false, error: 'Worker subscription API error: ' + e.message });
      }
      return res.redirect(`/institutes?error=${encodeURIComponent('Worker subscription API error: ' + e.message)}`);
    }
  }

  static async getPlans(req, res) {
    try {
      let plans = [];
      let plansVersion = 1;
      let loadError = null;

      try {
        const resp = await workerClient.getPlans();
        if (resp && resp.success && Array.isArray(resp.plans)) {
          plans = resp.plans;
          plansVersion = resp.plansVersion || 1;
        }
      } catch (workerErr) {
        if (hasDirectFirestoreAccess()) {
          try {
            db = db || getFirestore();
            const doc = await db.doc('system_config/plans').get();
            if (doc.exists && Array.isArray(doc.data()?.plans)) {
              plans = doc.data().plans;
              plansVersion = doc.data().plansVersion || 1;
            }
          } catch (fsErr) {
            loadError = fsErr.message;
          }
        } else {
          loadError = workerErr.message;
        }
      }

      if (isJsonRequest(req)) {
        return res.json({
          success: true,
          plans,
          plansVersion,
          ...(loadError ? { warning: loadError } : {}),
          user: req.session.adminUser,
        });
      }

      return res.render('plans', {
        title: 'Subscription Plans Management',
        plans,
        plansVersion,
        user: req.session.adminUser,
        csrfToken: req.csrfToken ? req.csrfToken() : '',
        success: req.query.success,
        error: req.query.error || loadError,
      });
    } catch (e) {
      if (isJsonRequest(req)) {
        return res.status(500).json({ success: false, error: e.message, plans: [] });
      }
      return res.render('plans', {
        title: 'Subscription Plans Management',
        plans: [],
        user: req.session.adminUser,
        csrfToken: req.csrfToken ? req.csrfToken() : '',
        error: e.message,
      });
    }
  }

  static async createPlan(req, res) {
    try {
      const resp = await workerClient.createPlan(req.body);
      return res.status(201).json({
        success: true,
        plan: resp.plan,
        plans: resp.plans,
        plansVersion: resp.plansVersion,
        message: resp.message || 'Plan created successfully',
      });
    } catch (e) {
      console.error('[AdminController] createPlan error:', e.message);
      return res.status(400).json({ success: false, error: 'Worker subscription API error: ' + e.message });
    }
  }

  static async updatePlanById(req, res) {
    try {
      const { planId } = req.params;
      const resp = await workerClient.updatePlan(planId, req.body);
      return res.json({
        success: true,
        plan: resp.plan,
        plans: resp.plans,
        plansVersion: resp.plansVersion,
        message: resp.message || 'Plan updated successfully',
      });
    } catch (e) {
      console.error('[AdminController] updatePlanById error:', e.message);
      return res.status(400).json({ success: false, error: 'Worker subscription API error: ' + e.message });
    }
  }

  static async duplicatePlan(req, res) {
    try {
      const { planId } = req.params;
      const resp = await workerClient.duplicatePlan(planId, req.body || {});
      return res.status(201).json({
        success: true,
        plan: resp.plan,
        plans: resp.plans,
        plansVersion: resp.plansVersion,
        message: resp.message || 'Plan duplicated successfully',
      });
    } catch (e) {
      console.error('[AdminController] duplicatePlan error:', e.message);
      return res.status(400).json({ success: false, error: 'Worker subscription API error: ' + e.message });
    }
  }

  static async setPlanStatus(req, res) {
    try {
      const { planId } = req.params;
      const resp = await workerClient.setPlanStatus(planId, req.body || {});
      return res.json({
        success: true,
        plan: resp.plan,
        plans: resp.plans,
        plansVersion: resp.plansVersion,
        message: resp.message || 'Plan status updated',
      });
    } catch (e) {
      console.error('[AdminController] setPlanStatus error:', e.message);
      return res.status(400).json({ success: false, error: 'Worker subscription API error: ' + e.message });
    }
  }

  static async deletePlan(req, res) {
    try {
      const { planId } = req.params;
      const archiveOnly = req.query.archive === 'true' || req.body?.archiveOnly === true;
      const resp = await workerClient.deletePlan(planId, archiveOnly);
      return res.json({
        success: true,
        action: resp.action,
        plans: resp.plans,
        plansVersion: resp.plansVersion,
        message: resp.message || 'Plan removed successfully',
      });
    } catch (e) {
      console.error('[AdminController] deletePlan error:', e.message);
      return res.status(400).json({ success: false, error: 'Worker subscription API error: ' + e.message });
    }
  }

  static async updatePlans(req, res) {
    try {
      // Support full dynamic array payload directly OR legacy form payload
      if (Array.isArray(req.body?.plans) && req.body.plans.length > 0) {
        await workerClient.updatePlans(req.body.plans);
        if (isJsonRequest(req)) {
          return res.json({ success: true, message: 'Plans updated successfully' });
        }
        return res.redirect('/plans?success=Plans+updated+successfully!');
      }

      const {
        corePrice, coreAnnualPrice, coreName, coreFeatures,
        smartPrice, smartAnnualPrice, smartName, smartFeatures,
      } = req.body;

      const pCore = Number(corePrice);
      const pCoreAnnual = Number(coreAnnualPrice);
      const pSmart = Number(smartPrice);
      const pSmartAnnual = Number(smartAnnualPrice);

      if (isNaN(pCore) || pCore < 1) {
        if (isJsonRequest(req)) {
          return res.status(400).json({ success: false, error: 'Core plan monthly price must be at least 1' });
        }
        return res.redirect('/plans?error=Core+plan+monthly+price+must+be+at+least+1');
      }
      if (isNaN(pSmart) || pSmart < 1) {
        if (isJsonRequest(req)) {
          return res.status(400).json({ success: false, error: 'Smart plan monthly price must be at least 1' });
        }
        return res.redirect('/plans?error=Smart+plan+monthly+price+must+be+at+least+1');
      }

      let existingPlans = [];
      try {
        const currentResp = await workerClient.getPlans();
        if (currentResp?.success && Array.isArray(currentResp.plans)) {
          existingPlans = currentResp.plans;
        }
      } catch {
        // Ignore; updatePlans below enforces fail-closed Worker availability
      }

      const existingCore = existingPlans.find((p) => p.id === 'core99');
      const existingSmart = existingPlans.find((p) => p.id === 'smart199');
      const normalizeFeatures = (input, existing) => {
        if (Array.isArray(input) && input.length > 0) {
          return input.map((f) => String(f).trim()).filter(Boolean);
        }
        if (typeof input === 'string' && input.trim().length > 0) {
          return input.split('\n').map((f) => f.trim()).filter(Boolean);
        }
        return existing?.features || [];
      };

      const updatedPlans = [
        {
          ...existingCore,
          id: 'core99',
          name: coreName?.trim() || existingCore?.name || 'Core Plan',
          price: Math.round(pCore),
          priceINR: Math.round(pCore),
          annualPrice: isNaN(pCoreAnnual) || pCoreAnnual < 1 ? Math.round(pCore * 12) : Math.round(pCoreAnnual),
          annualPriceINR: isNaN(pCoreAnnual) || pCoreAnnual < 1 ? Math.round(pCore * 12) : Math.round(pCoreAnnual),
          durationDays: existingCore?.durationDays || 30,
          features: normalizeFeatures(coreFeatures, existingCore),
        },
        {
          ...existingSmart,
          id: 'smart199',
          name: smartName?.trim() || existingSmart?.name || 'Smart Plan',
          price: Math.round(pSmart),
          priceINR: Math.round(pSmart),
          annualPrice: isNaN(pSmartAnnual) || pSmartAnnual < 1 ? Math.round(pSmart * 12) : Math.round(pSmartAnnual),
          annualPriceINR: isNaN(pSmartAnnual) || pSmartAnnual < 1 ? Math.round(pSmart * 12) : Math.round(pSmartAnnual),
          durationDays: existingSmart?.durationDays || 30,
          features: normalizeFeatures(smartFeatures, existingSmart),
        },
      ];

      try {
        await workerClient.updatePlans(updatedPlans);
        if (isJsonRequest(req)) {
          return res.json({ success: true, message: 'Plans updated successfully' });
        }
        return res.redirect('/plans?success=Plans+updated+successfully!');
      } catch (workerErr) {
        console.error('[AdminController] updatePlans error:', workerErr.message);
        if (isJsonRequest(req)) {
          return res.status(400).json({ success: false, error: 'Worker subscription API error: ' + workerErr.message });
        }
        return res.redirect(`/plans?error=${encodeURIComponent('Worker subscription API error: ' + workerErr.message)}`);
      }
    } catch (e) {
      if (isJsonRequest(req)) {
        return res.status(400).json({ success: false, error: e.message });
      }
      return res.redirect(`/plans?error=${encodeURIComponent(e.message)}`);
    }
  }

  static async getFeatures(req, res) {
    try {
      const resp = await workerClient.getFeatures();
      return res.json({
        success: true,
        features: resp?.features || [],
        alwaysAccessibleRoutes: resp?.alwaysAccessibleRoutes || ['/profile', '/subscription'],
      });
    } catch (e) {
      return res.status(502).json({ success: false, error: e.message });
    }
  }

  static async updateFeatures(req, res) {
    try {
      const resp = await workerClient.updateFeatures(req.body?.features || {});
      return res.json({
        success: true,
        features: resp?.features || [],
        message: resp?.message || 'Feature registry updated',
      });
    } catch (e) {
      return res.status(400).json({ success: false, error: e.message });
    }
  }

  static async updateInstituteRestrictions(req, res) {
    try {
      const { instituteId, restrictedFeatures } = req.body || {};
      const resp = await workerClient.updateInstituteRestrictions(
        instituteId,
        restrictedFeatures || {}
      );
      return res.json({
        success: true,
        instituteId: resp?.instituteId || instituteId,
        restrictedFeatures: resp?.restrictedFeatures || {},
      });
    } catch (e) {
      return res.status(400).json({ success: false, error: e.message });
    }
  }

  static async listAdmins(req, res) {
    try {
      const db = req.db || (hasDirectFirestoreAccess() ? getFirestore() : null);
      if (!db) {
        return res.json({ success: true, admins: [] });
      }
      const snap = await db.collection('admin_users').get();
      const admins = [];
      snap.forEach((doc) => {
        const d = doc.data() || {};
        admins.push({
          uid: doc.id,
          email: d.email || '',
          name: d.name || '',
          role: normalizeAdminRole(d.role) || 'read_only',
          permissions: Array.isArray(d.permissions)
            ? d.permissions
            : resolvePermissionsForRole(d.role),
          active: d.active === true,
          createdAt: normalizeTimestamp(d.createdAt),
          updatedAt: normalizeTimestamp(d.updatedAt),
          createdBy: d.createdBy || null,
        });
      });
      admins.sort((a, b) => (a.email || a.uid).localeCompare(b.email || b.uid));
      return res.json({ success: true, admins });
    } catch (e) {
      return res.status(500).json({ success: false, error: e.message });
    }
  }

  static async createAdmin(req, res) {
    try {
      const actor = req.session?.adminUser;
      if (!isSuperAdminUser(actor)) {
        return res.status(403).json({ success: false, error: 'Super Admin privileges required.' });
      }
      const db = req.db || (hasDirectFirestoreAccess() ? getFirestore() : null);
      const auth = req.auth || (hasDirectFirestoreAccess() ? getAuth() : null);
      if (!db) {
        return res.status(503).json({ success: false, error: 'Firestore Admin SDK is not configured.' });
      }

      const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      let targetUid = typeof req.body?.uid === 'string' ? req.body.uid.trim() : '';
      let targetName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const role = normalizeAdminRole(req.body?.role);

      if (!role) {
        return res.status(400).json({ success: false, error: 'Valid role (super_admin, admin, support, read_only) is required.' });
      }
      if (!targetUid && !rawEmail) {
        return res.status(400).json({ success: false, error: 'Provide either a Firebase UID or email address.' });
      }

      if (!targetUid && rawEmail && auth) {
        try {
          const userRecord = await auth.getUserByEmail(rawEmail);
          targetUid = userRecord.uid;
          if (!targetName) targetName = userRecord.displayName || '';
        } catch {
          return res.status(404).json({
            success: false,
            error: `No Firebase Auth user found for ${rawEmail}. Ask the user to sign up first or provide their UID.`,
          });
        }
      }

      if (!targetUid) {
        return res.status(400).json({ success: false, error: 'Target admin UID could not be resolved.' });
      }
      if (targetUid === actor.uid) {
        return res.status(400).json({ success: false, error: 'Cannot modify your own admin role or privileges.' });
      }

      const permissions = resolvePermissionsForRole(role, req.body?.permissions);
      const now = new Date().toISOString();
      const record = {
        email: rawEmail,
        name: targetName || rawEmail || targetUid,
        role,
        permissions,
        active: true,
        createdAt: now,
        updatedAt: now,
        createdBy: actor.uid,
      };

      await db.collection('admin_users').doc(targetUid).set(record, { merge: true });
      await db.collection('audit_logs').add({
        action: 'ADMIN_USER_CREATED',
        targetAdminUid: targetUid,
        targetEmail: rawEmail,
        role,
        operator: actor.uid,
        createdAt: now,
      }).catch(() => {});

      return res.json({
        success: true,
        message: 'Admin user saved successfully.',
        admin: { uid: targetUid, ...record },
      });
    } catch (e) {
      return res.status(400).json({ success: false, error: e.message });
    }
  }

  static async updateAdmin(req, res) {
    try {
      const actor = req.session?.adminUser;
      if (!isSuperAdminUser(actor)) {
        return res.status(403).json({ success: false, error: 'Super Admin privileges required.' });
      }
      const db = req.db || (hasDirectFirestoreAccess() ? getFirestore() : null);
      if (!db) {
        return res.status(503).json({ success: false, error: 'Firestore Admin SDK is not configured.' });
      }

      const targetUid = (req.params?.uid || req.body?.uid || '').trim();
      if (!targetUid) {
        return res.status(400).json({ success: false, error: 'Target admin UID is required.' });
      }
      if (targetUid === actor.uid) {
        return res.status(400).json({ success: false, error: 'Cannot modify your own admin role or active status.' });
      }

      const ref = db.collection('admin_users').doc(targetUid);
      const snap = await ref.get();
      if (!snap.exists) {
        return res.status(404).json({ success: false, error: 'Admin user not found.' });
      }

      const existing = snap.data() || {};
      const nextRole = req.body?.role !== undefined
        ? normalizeAdminRole(req.body.role)
        : normalizeAdminRole(existing.role) || 'read_only';
      if (!nextRole) {
        return res.status(400).json({ success: false, error: 'Invalid role specified.' });
      }

      const nextActive = typeof req.body?.active === 'boolean' ? req.body.active : existing.active !== false;
      const nextName = typeof req.body?.name === 'string' && req.body.name.trim().length > 0
        ? req.body.name.trim()
        : existing.name || '';
      const nextPermissions = resolvePermissionsForRole(nextRole, req.body?.permissions ?? existing.permissions);
      const now = new Date().toISOString();

      await ref.set(
        {
          role: nextRole,
          active: nextActive,
          name: nextName,
          permissions: nextPermissions,
          updatedAt: now,
          updatedBy: actor.uid,
        },
        { merge: true }
      );

      await db.collection('audit_logs').add({
        action: 'ADMIN_USER_UPDATED',
        targetAdminUid: targetUid,
        role: nextRole,
        active: nextActive,
        operator: actor.uid,
        createdAt: now,
      }).catch(() => {});

      return res.json({
        success: true,
        message: 'Admin user updated successfully.',
        admin: {
          uid: targetUid,
          email: existing.email || '',
          name: nextName,
          role: nextRole,
          active: nextActive,
          permissions: nextPermissions,
          updatedAt: now,
        },
      });
    } catch (e) {
      return res.status(400).json({ success: false, error: e.message });
    }
  }

  static async revokeAdmin(req, res) {
    try {
      const actor = req.session?.adminUser;
      if (!isSuperAdminUser(actor)) {
        return res.status(403).json({ success: false, error: 'Super Admin privileges required.' });
      }
      const db = req.db || (hasDirectFirestoreAccess() ? getFirestore() : null);
      const auth = req.auth || (hasDirectFirestoreAccess() ? getAuth() : null);
      if (!db) {
        return res.status(503).json({ success: false, error: 'Firestore Admin SDK is not configured.' });
      }

      const targetUid = (req.params?.uid || req.body?.uid || '').trim();
      if (!targetUid) {
        return res.status(400).json({ success: false, error: 'Target admin UID is required.' });
      }
      if (targetUid === actor.uid) {
        return res.status(400).json({ success: false, error: 'Cannot revoke your own administrator access.' });
      }

      const ref = db.collection('admin_users').doc(targetUid);
      const snap = await ref.get();
      if (!snap.exists) {
        return res.status(404).json({ success: false, error: 'Admin user not found.' });
      }

      const now = new Date().toISOString();
      await ref.set(
        {
          active: false,
          revokedAt: now,
          revokedBy: actor.uid,
          updatedAt: now,
        },
        { merge: true }
      );

      if (auth && typeof auth.revokeRefreshTokens === 'function') {
        await auth.revokeRefreshTokens(targetUid).catch(() => {});
      }

      await db.collection('audit_logs').add({
        action: 'ADMIN_USER_REVOKED',
        targetAdminUid: targetUid,
        operator: actor.uid,
        createdAt: now,
      }).catch(() => {});

      return res.json({
        success: true,
        message: 'Administrator access revoked.',
        uid: targetUid,
      });
    } catch (e) {
      return res.status(400).json({ success: false, error: e.message });
    }
  }

  static async createInstitute(req, res) {
    try {
      const resp = await workerClient.createInstitute(req.body || {});
      return res.json({
        success: true,
        message: 'Institute created successfully.',
        institute: resp?.institute,
      });
    } catch (e) {
      return res.status(400).json({ success: false, error: e.message });
    }
  }

  static async updateInstitute(req, res) {
    try {
      const instituteId = (req.params?.instituteId || req.body?.instituteId || '').trim();
      const resp = await workerClient.updateInstitute(instituteId, req.body || {});
      return res.json({
        success: true,
        message: 'Institute profile updated.',
        data: resp?.data,
      });
    } catch (e) {
      return res.status(400).json({ success: false, error: e.message });
    }
  }

  static _lifecycleHandler(action, message) {
    return async (req, res) => {
      try {
        const { instituteId, reason } = req.body || {};
        const resp = await workerClient.setInstituteLifecycle(action, instituteId, reason || '');
        return res.json({
          success: true,
          message,
          data: resp?.data,
        });
      } catch (e) {
        return res.status(400).json({ success: false, error: e.message });
      }
    };
  }

  static suspendInstitute = AdminController._lifecycleHandler('suspend', 'Institute suspended.');
  static reactivateInstitute = AdminController._lifecycleHandler('reactivate', 'Institute reactivated.');
  static archiveInstitute = AdminController._lifecycleHandler('archive', 'Institute archived.');
  static restoreInstitute = AdminController._lifecycleHandler('restore', 'Institute restored.');

  static async deleteInstitute(req, res) {
    try {
      const instituteId = (req.params?.instituteId || req.body?.instituteId || '').trim();
      const { confirmInstituteId, reason } = req.body || {};
      const resp = await workerClient.deleteInstitute(instituteId, confirmInstituteId, reason);
      return res.json({
        success: true,
        message: 'Institute permanently deleted.',
        data: resp?.data,
      });
    } catch (e) {
      return res.status(400).json({ success: false, error: e.message });
    }
  }

  static async listPayments(req, res) {
    try {
      const resp = await workerClient.listPayments(req.query?.instituteId);
      return res.json({ success: true, payments: resp?.data || [] });
    } catch (e) {
      return res.status(502).json({ success: false, error: e.message });
    }
  }

  static async listTrials(req, res) {
    try {
      const resp = await workerClient.listTrials(req.query?.instituteId);
      return res.json({ success: true, trials: resp?.data || [] });
    } catch (e) {
      return res.status(502).json({ success: false, error: e.message });
    }
  }

  static async cancelSubscription(req, res) {
    try {
      const { subscriptionId, reason } = req.body || {};
      const resp = await workerClient.cancelSubscription(subscriptionId, reason);
      return res.json({ success: true, message: 'Subscription cancelled.', data: resp?.data });
    } catch (e) {
      return res.status(400).json({ success: false, error: e.message });
    }
  }

  static async restoreSubscription(req, res) {
    try {
      const { subscriptionId, reason } = req.body || {};
      const resp = await workerClient.restoreSubscription(subscriptionId, reason);
      return res.json({ success: true, message: 'Subscription restored.', data: resp?.data });
    } catch (e) {
      return res.status(400).json({ success: false, error: e.message });
    }
  }

  static async revalidateLicense(req, res) {
    try {
      const { instituteId, reason } = req.body || {};
      const resp = await workerClient.revalidateLicense(instituteId, reason);
      return res.json({ success: true, message: 'License revalidated.', data: resp?.data });
    } catch (e) {
      return res.status(400).json({ success: false, error: e.message });
    }
  }

  static async reconcilePayment(req, res) {
    try {
      const { targetId, note } = req.body || {};
      const resp = await workerClient.reconcilePayment(targetId, note);
      return res.json({ success: true, message: 'Payment reconciliation logged.', data: resp?.data });
    } catch (e) {
      return res.status(400).json({ success: false, error: e.message });
    }
  }

  static async getAppConfig(req, res) {
    try {
      const resp = await workerClient.getAppConfig();
      return res.json({ success: true, config: resp?.config || {} });
    } catch (e) {
      return res.status(502).json({ success: false, error: e.message });
    }
  }

  static async updateAppConfig(req, res) {
    try {
      const resp = await workerClient.updateAppConfig(req.body?.config || req.body || {});
      return res.json({
        success: true,
        config: resp?.config || {},
        message: resp?.message || 'Application configuration updated.',
      });
    } catch (e) {
      return res.status(400).json({ success: false, error: e.message });
    }
  }

  static async listAnnouncements(req, res) {
    try {
      const resp = await workerClient.listAnnouncements();
      return res.json({ success: true, announcements: resp?.announcements || [] });
    } catch (e) {
      return res.status(502).json({ success: false, error: e.message });
    }
  }

  static async saveAnnouncement(req, res) {
    try {
      const resp = await workerClient.saveAnnouncement(req.body || {});
      return res.json({
        success: true,
        announcement: resp?.announcement,
        message: resp?.message || 'Announcement saved.',
      });
    } catch (e) {
      return res.status(400).json({ success: false, error: e.message });
    }
  }

  static async previewAnnouncement(req, res) {
    try {
      const resp = await workerClient.previewAnnouncement(req.body || {});
      return res.json({
        success: true,
        targetType: resp?.targetType,
        deliveryChannel: resp?.deliveryChannel,
        expiringWithinDays: resp?.expiringWithinDays,
        estimatedCount: resp?.estimatedCount ?? 0,
        matchedInstituteIds: resp?.matchedInstituteIds || [],
        matchedInstituteNames: resp?.matchedInstituteNames || [],
        totalEvaluated: resp?.totalEvaluated ?? 0,
      });
    } catch (e) {
      return res.status(400).json({ success: false, error: e.message });
    }
  }

  static async deleteAnnouncement(req, res) {
    try {
      const id = String(req.params.id || '').trim();
      const resp = await workerClient.deleteAnnouncement(id);
      return res.json({
        success: true,
        deleted: resp?.deleted ?? true,
        id,
      });
    } catch (e) {
      return res.status(400).json({ success: false, error: e.message });
    }
  }

  // ---- Institute Data Single-Record CRUD (Phase B) ----
  // Supported entity types and their Firestore subcollection/collection names
  // aligned with src/services/excel-schema.js WORKSHEET_DEFS
  static _getInstituteCollection(entity) {
    const defs = {
      students: 'students',
      batches: 'batches',
      staff: 'settings',
      attendance: 'attendanceRecords',
      feeStructures: 'feeStructures',
      feePayments: 'feePayments',
      homeworks: 'homeworks',
      tests: 'tests',
      studyMaterials: 'studyMaterials',
      lessonPlans: 'lessonPlans',
    };
    return defs[entity];
  }

  static _instituteDbRef(db, instituteId, entity) {
    const collection = AdminController._getInstituteCollection(entity);
    if (!collection) return null;
    return db.collection('institutes').doc(instituteId).collection(collection);
  }

  static async getInstituteData(req, res) {
    try {
      const { instituteId } = req.params;
      const { entity } = req.params;

      // Validate entity type
      const validEntities = [
        'students', 'batches', 'staff', 'attendance',
        'feeStructures', 'feePayments', 'homeworks', 'tests',
        'studyMaterials', 'lessonPlans',
      ];
      if (!validEntities.includes(entity)) {
        return res.status(400).json({ success: false, error: 'Invalid entity type.' });
      }

      // Verify institute exists (best-effort, tolerate 403)
      let db;
      try {
        const hasAcc = hasDirectFirestoreAccess();
        if (hasAcc) {
          db = getFirestore();
          const instSnap = await db.collection('institutes').doc(instituteId).get();
          if (!instSnap.exists) {
            return res.status(404).json({ success: false, error: 'Institute not found.' });
          }
        } else {
          return res.status(404).json({ success: false, error: 'Institute not found.' });
        }
      } catch {
        // Best-effort: continue even if institute lookup fails
      }

      db = db || getFirestore();
      const collectionRef = AdminController._instituteDbRef(db, instituteId, entity);

      if (!collectionRef) {
        return res.status(400).json({ success: false, error: 'Unknown entity type.' });
      }

      // List records scoped under institutes/{instituteId}/
      let docs = [];
      try {
        if (entity === 'staff') {
          const staffDoc = await db
            .collection('institutes')
            .doc(instituteId)
            .collection('settings')
            .doc('staff_directory')
            .get();
          if (staffDoc.exists) {
            const rawVal = staffDoc.data()?.value;
            let list = [];
            if (Array.isArray(rawVal)) list = rawVal;
            else if (typeof rawVal === 'string') {
              try {
                const parsed = JSON.parse(rawVal);
                if (Array.isArray(parsed)) list = parsed;
              } catch {
                list = [];
              }
            }
            docs = list.map((member, idx) => ({
              ...member,
              id: member.id || member.staffId || `staff_${idx + 1}`,
              instituteId,
            }));
          }
        } else if (entity === 'attendance' || entity === 'feePayments') {
          const colNames = entity === 'attendance' ? ['attendanceRecords', 'attendance'] : ['feePayments', 'fees'];
          const seen = new Set();
          for (const colName of colNames) {
            const snap = await db.collection('institutes').doc(instituteId).collection(colName).get();
            snap.forEach((doc) => {
              if (seen.has(doc.id)) return;
              seen.add(doc.id);
              const d = doc.data() || {};
              docs.push({ ...d, id: doc.id, instituteId: d.instituteId || instituteId });
            });
          }
        } else {
          const snap = await collectionRef.get();
          snap.forEach((doc) => {
            const d = doc.data() || {};
            docs.push({ ...d, id: doc.id, instituteId: d.instituteId || instituteId });
          });
        }
      } catch (e) {
        console.error('[AdminController] getInstituteData error:', e.message);
      }

      if (isJsonRequest(req)) {
        return res.json({
          success: true,
          entity,
          instituteId,
          records: docs,
          user: req.session.adminUser,
        });
      }
      // For non-JSON requests, render a partial view or redirect
      return res.json({ success: true, entity, instituteId, records: docs });
    } catch (e) {
      if (isJsonRequest(req)) {
        return res.status(500).json({ success: false, error: e.message });
      }
      return res.status(500).json({ success: false, error: e.message });
    }
  }

  static async getInstituteRecord(req, res) {
    try {
      const { instituteId, entity, recordId } = req.params;

      // Validate entity type
      const validEntities = [
        'students', 'batches', 'staff', 'attendance',
        'feeStructures', 'feePayments', 'homeworks', 'tests',
        'studyMaterials', 'lessonPlans',
      ];
      if (!validEntities.includes(entity)) {
        return res.status(400).json({ success: false, error: 'Invalid entity type.' });
      }

      db = db || getFirestore();
      const collectionRef = AdminController._instituteDbRef(db, instituteId, entity);

      if (!collectionRef) {
        return res.status(400).json({ success: false, error: 'Unknown entity type.' });
      }

      let doc;
      if (entity === 'staff') {
        doc = await collectionRef.doc(recordId).get();
      } else {
        doc = await collectionRef.doc(recordId).get();
      }

      if (!doc.exists) {
        return res.status(404).json({ success: false, error: 'Record not found.' });
      }

      const data = doc.data() || {};
      data.id = doc.id;

      // Best-effort institute name resolution for audit UI
      try {
        const instSnap = await db.collection('institutes').doc(instituteId).get();
        if (instSnap.exists) {
          data.instituteName = instSnap.data()?.name || '';
        }
      } catch {}

      if (isJsonRequest(req)) {
        return res.json({
          success: true,
          entity,
          instituteId,
          record: data,
          user: req.session.adminUser,
        });
      }
      return res.json({ success: true, entity, instituteId, record: data });
    } catch (e) {
      if (isJsonRequest(req)) {
        return res.status(500).json({ success: false, error: e.message });
      }
      return res.status(500).json({ success: false, error: e.message });
    }
  }

  static async createInstituteData(req, res) {
    try {
      const { instituteId } = req.params;
      const { entity } = req.params;
      const payload = { ...req.body, instituteId };

      // Validate entity type
      const validEntities = [
        'students', 'batches', 'staff', 'attendance',
        'feeStructures', 'feePayments', 'homeworks', 'tests',
        'studyMaterials', 'lessonPlans',
      ];
      if (!validEntities.includes(entity)) {
        return res.status(400).json({ success: false, error: 'Invalid entity type.' });
      }

      // Verify institute exists (best-effort)
      let db;
      try {
        if (hasDirectFirestoreAccess()) {
          db = getFirestore();
          const instSnap = await db.collection('institutes').doc(instituteId).get();
          if (!instSnap.exists) {
            return res.status(404).json({ success: false, error: 'Institute not found.' });
          }
        } else {
          return res.status(404).json({ success: false, error: 'Institute not found.' });
        }
      } catch {
        return res.status(404).json({ success: false, error: 'Institute not found.' });
      }

      db = db || getFirestore();
      const collectionRef = AdminController._instituteDbRef(db, instituteId, entity);

      if (!collectionRef) {
        return res.status(400).json({ success: false, error: 'Unknown entity type.' });
      }

      // Prepare record for Firestore, applying schema-appropriate defaults
      const now = new Date().toISOString();
      let cleanPayload = { ...payload, updatedAt: now };

      // Entity-specific validation and normalization based on excel-schema columns
      const def = WORKSHEET_DEFS[entity];
      if (def && def.columns) {
        for (const col of def.columns) {
          if (col.key === 'instituteId') continue; // already set
          if (col.key in req.body) {
            const val = req.body[col.key];
            // Apply type coercions similar to excel-import parseCellValue
            if (col.type === 'email') {
              cleanPayload[col.key] = String(val).toLowerCase();
            } else if (col.type === 'boolean') {
              const low = String(val).toLowerCase();
              if (low === 'true' || low === '1' || low === 'yes') {
                cleanPayload[col.key] = true;
              } else if (low === 'false' || low === '0' || low === 'no') {
                cleanPayload[col.key] = false;
              }
            } else if (col.type === 'enum') {
              const enumVals = col.enumValues || [];
              const strVal = String(val).trim();
              const match = enumVals.find((e) => e.toLowerCase() === strVal.toLowerCase());
              if (match) {
                cleanPayload[col.key] = match;
              }
            } else if (col.type === 'integer_positive' || col.type === 'integer_nonneg') {
              const n = Number(val);
              if (!isNaN(n)) {
                cleanPayload[col.key] = col.type === 'integer_positive' ? Math.max(1, n) : Math.max(0, n);
              }
            } else if (col.type === 'number_nonneg' || col.type === 'number_pct') {
              const n = Number(val);
              if (!isNaN(n)) {
                cleanPayload[col.key] = n;
              }
            } else {
              cleanPayload[col.key] = val;
            }
          }
        }
      }

      // Set createdAt only for new records (not updates)
      // We'll set it here; consumer can override

      const docRef = collectionRef.doc();
      await docRef.set(cleanPayload, { merge: true });

      // Audit log
      try {
        await db.collection('audit_logs').add({
          action: `INSTITUTE_${entity.toUpperCase()}_CREATED`,
          targetInstituteId: instituteId,
          targetEntity: entity,
          targetRecordId: docRef.id,
          operator: req.session.adminUser?.uid || 'unknown',
          createdAt: now,
        }).catch(() => {});
      } catch {
        // Non-blocking
      }

      if (isJsonRequest(req)) {
        return res.json({
          success: true,
          message: `${entity} record created successfully.`,
          recordId: docRef.id,
          entity,
          instituteId,
          user: req.session.adminUser,
        });
      }
      return res.redirect(`/institutes/${instituteId}?success=${entity}+created`);
    } catch (e) {
      console.error('[AdminController] createInstituteData error:', e.message);
      if (isJsonRequest(req)) {
        return res.status(400).json({ success: false, error: e.message });
      }
      return res.status(400).json({ success: false, error: e.message });
    }
  }

  static async updateInstituteData(req, res) {
    try {
      const { instituteId, entity, recordId } = req.params;
      const payload = { ...req.body, instituteId, id: recordId };

      // Validate entity type
      const validEntities = [
        'students', 'batches', 'staff', 'attendance',
        'feeStructures', 'feePayments', 'homeworks', 'tests',
        'studyMaterials', 'lessonPlans',
      ];
      if (!validEntities.includes(entity)) {
        return res.status(400).json({ success: false, error: 'Invalid entity type.' });
      }

      // Verify record exists (best-effort)
      let db;
      try {
        if (hasDirectFirestoreAccess()) {
          db = getFirestore();
          const collectionRef = AdminController._instituteDbRef(db, instituteId, entity);
          const docSnap = await collectionRef.doc(recordId).get();
          if (!docSnap.exists) {
            return res.status(404).json({ success: false, error: 'Record not found.' });
          }
        } else {
          return res.status(404).json({ success: false, error: 'Record not found.' });
        }
      } catch {
        return res.status(404).json({ success: false, error: 'Record not found.' });
      }

      db = db || getFirestore();
      const collectionRef = AdminController._instituteDbRef(db, instituteId, entity);

      if (!collectionRef) {
        return res.status(400).json({ success: false, error: 'Unknown entity type.' });
      }

      // Prepare update payload with timestamp
      const now = new Date().toISOString();
      let cleanPayload = { ...req.body, updatedAt: now };

      // Entity-specific validation and normalization based on excel-schema columns
      const def = WORKSHEET_DEFS[entity];
      if (def && def.columns) {
        for (const col of def.columns) {
          if (col.key === 'instituteId' || col.key === 'id') continue;
          if (col.key in req.body) {
            const val = req.body[col.key];
            if (col.type === 'email') {
              cleanPayload[col.key] = String(val).toLowerCase();
            } else if (col.type === 'boolean') {
              const low = String(val).toLowerCase();
              if (low === 'true' || low === '1' || low === 'yes') {
                cleanPayload[col.key] = true;
              } else if (low === 'false' || low === '0' || low === 'no') {
                cleanPayload[col.key] = false;
              }
            } else if (col.type === 'enum') {
              const enumVals = col.enumValues || [];
              const strVal = String(val).trim();
              const match = enumVals.find((e) => e.toLowerCase() === strVal.toLowerCase());
              if (match) {
                cleanPayload[col.key] = match;
              }
            } else if (col.type === 'integer_positive' || col.type === 'integer_nonneg') {
              const n = Number(val);
              if (!isNaN(n)) {
                cleanPayload[col.key] = col.type === 'integer_positive' ? Math.max(1, n) : Math.max(0, n);
              }
            } else if (col.type === 'number_nonneg' || col.type === 'number_pct') {
              const n = Number(val);
              if (!isNaN(n)) {
                cleanPayload[col.key] = n;
              }
            } else {
              cleanPayload[col.key] = val;
            }
          }
        }
      }

      await collectionRef.doc(recordId).set(cleanPayload, { merge: true });

      // Audit log
      try {
        await db.collection('audit_logs').add({
          action: `INSTITUTE_${entity.toUpperCase()}_UPDATED`,
          targetInstituteId: instituteId,
          targetEntity: entity,
          targetRecordId: recordId,
          operator: req.session.adminUser?.uid || 'unknown',
          createdAt: now,
        }).catch(() => {});
      } catch {
        // Non-blocking
      }

      if (isJsonRequest(req)) {
        return res.json({
          success: true,
          message: `${entity} record updated successfully.`,
          entity,
          instituteId,
          recordId,
          user: req.session.adminUser,
        });
      }
      return res.redirect(`/institutes/${instituteId}?success=${entity}+updated`);
    } catch (e) {
      console.error('[AdminController] updateInstituteData error:', e.message);
      if (isJsonRequest(req)) {
        return res.status(400).json({ success: false, error: e.message });
      }
      return res.status(400).json({ success: false, error: e.message });
    }
  }

  static async deleteInstituteData(req, res) {
    try {
      const { instituteId, entity, recordId } = req.params;

      // Validate entity type
      const validEntities = [
        'students', 'batches', 'staff', 'attendance',
        'feeStructures', 'feePayments', 'homeworks', 'tests',
        'studyMaterials', 'lessonPlans',
      ];
      if (!validEntities.includes(entity)) {
        return res.status(400).json({ success: false, error: 'Invalid entity type.' });
      }

      // Verify record exists (best-effort)
      let db;
      try {
        if (hasDirectFirestoreAccess()) {
          db = getFirestore();
          const collectionRef = AdminController._instituteDbRef(db, instituteId, entity);
          const docSnap = await collectionRef.doc(recordId).get();
          if (!docSnap.exists) {
            return res.status(404).json({ success: false, error: 'Record not found.' });
          }
        } else {
          return res.status(404).json({ success: false, error: 'Record not found.' });
        }
      } catch {
        return res.status(404).json({ success: false, error: 'Record not found.' });
      }

      db = db || getFirestore();
      const collectionRef = AdminController._instituteDbRef(db, instituteId, entity);

      if (!collectionRef) {
        return res.status(400).json({ success: false, error: 'Unknown entity type.' });
      }

      await collectionRef.doc(recordId).delete();

      // Audit log
      try {
        await db.collection('audit_logs').add({
          action: `INSTITUTE_${entity.toUpperCase()}_DELETED`,
          targetInstituteId: instituteId,
          targetEntity: entity,
          targetRecordId: recordId,
          operator: req.session.adminUser?.uid || 'unknown',
          createdAt: new Date().toISOString(),
        }).catch(() => {});
      } catch {
        // Non-blocking
      }

      if (isJsonRequest(req)) {
        return res.json({
          success: true,
          message: `${entity} record deleted successfully.`,
          entity,
          instituteId,
          recordId,
          user: req.session.adminUser,
        });
      }
      return res.redirect(`/institutes/${instituteId}?success=${entity}+deleted`);
    } catch (e) {
      console.error('[AdminController] deleteInstituteData error:', e.message);
      if (isJsonRequest(req)) {
        return res.status(400).json({ success: false, error: e.message });
      }
      return res.status(400).json({ success: false, error: e.message });
    }
  }
}
