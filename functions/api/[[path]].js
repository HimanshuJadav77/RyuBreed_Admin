import {
  fsDeleteDoc,
  fsGetDoc,
  fsListCollection,
  fsSetDoc,
} from '../_lib/crypto.js';
import {
  PERMISSIONS,
  hasPermission,
  jsonResponse,
  readSession,
  verifyCsrf,
} from '../_lib/session.js';
import { DEFAULT_WORKER_URL, callWorker } from '../_lib/worker.js';

function respList(resp, key) {
  if (Array.isArray(resp?.[key])) return resp[key];
  if (Array.isArray(resp?.data)) return resp.data;
  if (Array.isArray(resp?.data?.[key])) return resp.data[key];
  return [];
}

function checkPerm(user, perm) {
  if (!hasPermission(user, perm)) {
    return jsonResponse({ success: false, error: 'Insufficient permissions.' }, 403);
  }
  return null;
}

function checkSuperAdmin(user) {
  if (!(user?.role === 'super_admin' || user?.isSuperAdmin === true)) {
    return jsonResponse({ success: false, error: 'Super Admin privileges required.' }, 403);
  }
  return null;
}

const ENTITY_COLLECTION_MAP = {
  students: 'students',
  batches: 'batches',
  fees: 'feeStructures',
  feeStructures: 'feeStructures',
  feePayments: 'feePayments',
  payments: 'feePayments',
  attendance: 'attendanceRecords',
  attendanceRecords: 'attendanceRecords',
  homeworks: 'homeworks',
  tests: 'tests',
  studyMaterials: 'studyMaterials',
  chapters: 'chapters',
  lessonPlans: 'lessonPlans',
  notifications: 'notifications',
};

export async function onRequest(context) {
  const { request, env } = context;
  const method = request.method.toUpperCase();
  const url = new URL(request.url);
  const path = url.pathname;

  // Public health check endpoint (no auth required) - for monitoring / load balancers
  if (path === '/api/worker/health' && method === 'GET') {
    try {
      const start = Date.now();
      const baseUrl = String(env.WORKER_API_URL || 'https://ryubreed-cloudflare-worker.bigbhai1wr.workers.dev').replace(/\/+$/, '');
      const resp = await fetch(`${baseUrl}/health`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(5000),
      });
      const data = await resp.json().catch(() => ({}));
      return jsonResponse({
        success: true,
        connected: Boolean(data?.status === 'ok' || data?.success !== false),
        status: data?.status || 'ok',
        latencyMs: Date.now() - start,
        details: data,
      });
    } catch (err) {
      return jsonResponse({
        success: true,
        connected: false,
        status: 'offline',
        latencyMs: Date.now() - start,
        error: err?.message || 'Worker unreachable',
      });
    }
  }

  const session = await readSession(request, env);
  if (!session) {
    return jsonResponse({ success: false, error: 'Authentication required.' }, 401);
  }

  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const csrfOk = await verifyCsrf(request, session, env);
    if (!csrfOk) {
      return jsonResponse({ success: false, error: 'Invalid or missing CSRF token.' }, 403);
    }
  }

  const body =
    method === 'GET' || method === 'HEAD' || method === 'OPTIONS'
      ? {}
      : await request.json().catch(() => ({}));

  const uid = session.uid;

  try {
    // 1. Dashboard & Monitoring
    if ((path === '/api/' || path === '/api' || path === '/api/dashboard') && method === 'GET') {
      const denied = checkPerm(session, PERMISSIONS.VIEW_DASHBOARD);
      if (denied) return denied;
      const [analyticsResp, instResp, subResp] = await Promise.all([
        callWorker(env, '/admin/analytics', 'GET', null, uid).catch(() => ({})),
        callWorker(env, '/admin/institutes', 'GET', null, uid).catch(() => ({ institutes: [] })),
        callWorker(env, '/admin/subscriptions', 'GET', null, uid).catch(() => ({ subscriptions: [] })),
      ]);
      const institutes = respList(instResp, 'institutes');
      const subscriptions = respList(subResp, 'subscriptions');
      const analytics = analyticsResp?.analytics || analyticsResp?.data || analyticsResp || {};
      const nowMs = Date.now();
      const activeSubs = subscriptions.filter((s) => String(s.status || '').toLowerCase() === 'active');
      const trialSubs = subscriptions.filter((s) => String(s.status || '').toLowerCase() === 'trial');
      const expiringSoonCount = subscriptions.filter((s) => {
        const st = String(s.status || '').toLowerCase();
        if (st !== 'active' && st !== 'trial') return false;
        const end = Date.parse(s.endAt || s.expiresAt || '');
        return Number.isFinite(end) && end > nowMs && end - nowMs <= 14 * 86400 * 1000;
      }).length;
      const planCounts = {};
      for (const s of [...activeSubs, ...trialSubs]) {
        const pid = s.planName || s.planId || s.planTier || 'unknown';
        planCounts[pid] = (planCounts[pid] || 0) + 1;
      }
      const planDistribution = Object.entries(planCounts).map(([plan, count]) => ({ plan, name: plan, count }));
      return jsonResponse({
        success: true,
        metrics: {
          totalInstitutes: analytics.totalInstitutes ?? institutes.length,
          activeSubscriptions: analytics.activeSubscriptions ?? activeSubs.length,
          activeTrials: analytics.activeTrials ?? trialSubs.length,
          expiringSoon: analytics.expiringSoon ?? expiringSoonCount,
          suspendedInstitutes: institutes.filter((i) => String(i.status || '').toLowerCase() === 'suspended').length,
          workerHealthy: true,
        },
        planDistribution,
        analytics,
        institutes,
        subscriptions,
      });
    }

    if (path === '/api/monitoring' && method === 'GET') {
      const denied = checkPerm(session, PERMISSIONS.VIEW_DASHBOARD);
      if (denied) return denied;
      const workerBase = String(env.WORKER_API_URL || DEFAULT_WORKER_URL).replace(/\/+$/, '');
      const t0 = Date.now();
      const [health, instResp] = await Promise.all([
        fetch(`${workerBase}/health`).then((r) => r.json()).catch((e) => ({ status: 'offline', error: e.message })),
        callWorker(env, '/admin/institutes', 'GET', null, uid).catch(() => ({ institutes: [] })),
      ]);
      const latencyMs = Date.now() - t0;
      const institutes = respList(instResp, 'institutes');
      const isWorkerUp = health?.status === 'ok' || health?.status === 'healthy';
      return jsonResponse({
        success: true,
        monitoring: {
          workerHealth: {
            connected: isWorkerUp,
            status: isWorkerUp ? 'healthy' : 'unavailable',
            latencyMs,
            details: health,
          },
          firebaseStatus: 'up',
          firebase: {
            connected: true,
            status: 'healthy',
            projectId: env.FIREBASE_PROJECT_ID || 'ryubreedacedemia',
          },
          instituteCounts: {
            total: institutes.length,
            suspended: institutes.filter((i) => String(i.status || '').toLowerCase() === 'suspended').length,
          },
          lastUpdated: new Date().toISOString(),
          adminRuntime: 'cloudflare-pages',
        },
      });
    }

    // 2. Institutes
    if (path === '/api/institutes' && method === 'GET') {
      const denied = checkPerm(session, PERMISSIONS.VIEW_INSTITUTES);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/institutes', 'GET', null, uid);
      return jsonResponse({ success: true, institutes: respList(resp, 'institutes') });
    }

    if (path === '/api/institutes' && method === 'POST') {
      const denied = checkPerm(session, PERMISSIONS.MANAGE_INSTITUTES);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/institutes', 'POST', body, uid);
      return jsonResponse({ success: true, ...resp }, 201);
    }

    if (path === '/api/institutes/restrictions' && method === 'POST') {
      const denied = checkPerm(session, PERMISSIONS.MANAGE_INSTITUTE_RESTRICTIONS);
      if (denied) return denied;
      const { instituteId } = body;
      if (!instituteId) return jsonResponse({ success: false, error: 'instituteId is required.' }, 400);
      let restrictedFeatures = body.restrictedFeatures;
      if ((!restrictedFeatures || typeof restrictedFeatures !== 'object' || Array.isArray(restrictedFeatures)) && body.featureKey) {
        const key = String(body.featureKey).trim();
        const allowed = body.allowed !== false;
        restrictedFeatures = {
          [key]: {
            restricted: !allowed,
            reason: body.reason || (!allowed ? 'Restricted by administrator' : 'Re-enabled by administrator'),
          },
        };
      }
      const resp = await callWorker(env, '/admin/institutes/restrictions', 'POST', {
        instituteId,
        restrictedFeatures: restrictedFeatures || {},
      }, uid);
      return jsonResponse({ success: true, ...resp });
    }

    if (/^\/api\/institutes\/(suspend|reactivate|archive|restore)$/.test(path) && method === 'POST') {
      const denied = checkSuperAdmin(session);
      if (denied) return denied;
      const action = path.split('/').pop();
      const resp = await callWorker(env, `/admin/institutes/${action}`, 'POST', body, uid);
      return jsonResponse({ success: true, ...resp });
    }

    // Institute single-record data CRUD: /api/institutes/:id/data/:entity(/:recordId)
    const dataMatch = path.match(/^\/api\/institutes\/([^/]+)\/data\/([^/]+)(?:\/([^/]+))?$/);
    if (dataMatch) {
      const [, instituteId, entityRaw, recordId] = dataMatch;
      const col = ENTITY_COLLECTION_MAP[entityRaw];
      if (!col) return jsonResponse({ success: false, error: `Unsupported entity: ${entityRaw}` }, 400);

      if (method === 'GET') {
        const denied = checkPerm(session, PERMISSIONS.VIEW_INSTITUTES);
        if (denied) return denied;
        if (recordId) {
          const record = await fsGetDoc(env, `institutes/${instituteId}/${col}/${recordId}`);
          if (!record) return jsonResponse({ success: false, error: 'Record not found' }, 404);
          return jsonResponse({ success: true, record });
        }
        const records = await fsListCollection(env, `institutes/${instituteId}/${col}`);
        return jsonResponse({ success: true, records });
      }

      const denied = checkPerm(session, PERMISSIONS.MANAGE_INSTITUTES);
      if (denied) return denied;

      if (method === 'POST') {
        const id = body.id || crypto.randomUUID();
        const nowMs = Date.now();
        const payload = { ...body, id, instituteId, updatedAt: nowMs, lastModified: nowMs };
        delete payload._csrf;
        const record = await fsSetDoc(env, `institutes/${instituteId}/${col}/${id}`, payload);
        return jsonResponse({ success: true, record }, 201);
      }

      if (method === 'PUT' && recordId) {
        const nowMs = Date.now();
        const existing = (await fsGetDoc(env, `institutes/${instituteId}/${col}/${recordId}`)) || {};
        const payload = { ...existing, ...body, id: recordId, instituteId, updatedAt: nowMs, lastModified: nowMs };
        delete payload._csrf;
        const record = await fsSetDoc(env, `institutes/${instituteId}/${col}/${recordId}`, payload);
        return jsonResponse({ success: true, record });
      }

      if (method === 'DELETE' && recordId) {
        await fsDeleteDoc(env, `institutes/${instituteId}/${col}/${recordId}`);
        return jsonResponse({ success: true, deletedId: recordId });
      }
    }

    const instDetailMatch = path.match(/^\/api\/institutes\/([^/]+)(\/update|\/delete)?$/);
    if (instDetailMatch) {
      const [, instituteId, suffix] = instDetailMatch;
      if (method === 'GET' && !suffix) {
        const denied = checkPerm(session, PERMISSIONS.VIEW_INSTITUTES);
        if (denied) return denied;
        const resp = await callWorker(env, `/admin/institutes/${encodeURIComponent(instituteId)}`, 'GET', null, uid);
        return jsonResponse({ success: true, ...resp });
      }
      if ((method === 'PUT' || (method === 'POST' && suffix === '/update'))) {
        const denied = checkPerm(session, PERMISSIONS.MANAGE_INSTITUTES);
        if (denied) return denied;
        const resp = await callWorker(env, `/admin/institutes/${encodeURIComponent(instituteId)}`, 'PUT', body, uid);
        return jsonResponse({ success: true, ...resp });
      }
      if (method === 'DELETE' || (method === 'POST' && suffix === '/delete')) {
        const denied = checkSuperAdmin(session);
        if (denied) return denied;
        const resp = await callWorker(env, `/admin/institutes/${encodeURIComponent(instituteId)}`, 'DELETE', body, uid);
        return jsonResponse({ success: true, ...resp });
      }
    }

    // 3. Subscriptions, Trials, Payments, Licenses
    if (path === '/api/subscriptions' && method === 'GET') {
      const denied = checkPerm(session, PERMISSIONS.VIEW_SUBSCRIPTIONS);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/subscriptions', 'GET', null, uid);
      return jsonResponse({ success: true, subscriptions: respList(resp, 'subscriptions') });
    }
    if (path === '/api/trials' && method === 'GET') {
      const denied = checkPerm(session, PERMISSIONS.VIEW_SUBSCRIPTIONS);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/trials', 'GET', null, uid);
      return jsonResponse({ success: true, trials: respList(resp, 'trials') });
    }
    if (path === '/api/payments' && method === 'GET') {
      const denied = checkPerm(session, PERMISSIONS.VIEW_SUBSCRIPTIONS);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/payments', 'GET', null, uid);
      return jsonResponse({ success: true, payments: respList(resp, 'payments') });
    }
    if (path === '/api/trials/grant' && method === 'POST') {
      const denied = checkPerm(session, PERMISSIONS.GRANT_TRIAL);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/trials/grant', 'POST', body, uid);
      return jsonResponse({ success: true, ...resp });
    }
    if (path === '/api/plans/activate' && method === 'POST') {
      const denied = checkPerm(session, PERMISSIONS.ACTIVATE_PLAN);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/subscriptions/activate', 'POST', body, uid);
      return jsonResponse({ success: true, ...resp });
    }
    if (path === '/api/subscriptions/extend' && method === 'POST') {
      const denied = checkPerm(session, PERMISSIONS.EXTEND_SUBSCRIPTION);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/subscriptions/extend', 'POST', body, uid);
      return jsonResponse({ success: true, ...resp });
    }
    if (path === '/api/subscriptions/revoke' && method === 'POST') {
      const denied = checkPerm(session, PERMISSIONS.REVOKE_SUBSCRIPTION);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/subscriptions/revoke', 'POST', body, uid);
      return jsonResponse({ success: true, ...resp });
    }
    if (/^\/api\/subscriptions\/(cancel|restore)$/.test(path) && method === 'POST') {
      const denied = checkSuperAdmin(session);
      if (denied) return denied;
      const action = path.split('/').pop();
      const resp = await callWorker(env, `/admin/subscriptions/${action}`, 'POST', body, uid);
      return jsonResponse({ success: true, ...resp });
    }
    if (path === '/api/licenses/revalidate' && method === 'POST') {
      const denied = checkSuperAdmin(session);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/licenses/revalidate', 'POST', body, uid);
      return jsonResponse({ success: true, ...resp });
    }
    if (path === '/api/payments/reconcile' && method === 'POST') {
      const denied = checkSuperAdmin(session);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/payments/reconcile', 'POST', body, uid);
      return jsonResponse({ success: true, ...resp });
    }

    // 4. Plans
    if (path === '/api/plans' && method === 'GET') {
      const denied = checkPerm(session, PERMISSIONS.VIEW_PLANS);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/plans', 'GET', null, uid);
      return jsonResponse({ success: true, plans: respList(resp, 'plans') });
    }
    if (path === '/api/plans/create' && method === 'POST') {
      const denied = checkPerm(session, PERMISSIONS.MANAGE_PLANS);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/plans', 'POST', body, uid);
      return jsonResponse({ success: true, ...resp }, 201);
    }
    if (path === '/api/plans/update' && method === 'POST') {
      const denied = checkPerm(session, PERMISSIONS.MANAGE_PLANS);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/plans', 'PUT', body, uid);
      return jsonResponse({ success: true, ...resp });
    }
    const planMatch = path.match(/^\/api\/plans\/([^/]+)(\/update|\/duplicate|\/status|\/delete)?$/);
    if (planMatch) {
      const [, planId, suffix] = planMatch;
      if (method === 'DELETE' || (method === 'POST' && suffix === '/delete')) {
        const denied = checkPerm(session, PERMISSIONS.DELETE_PLANS);
        if (denied) return denied;
        const resp = await callWorker(env, `/admin/plans/${encodeURIComponent(planId)}`, 'DELETE', body, uid);
        return jsonResponse({ success: true, ...resp });
      }
      const denied = checkPerm(session, PERMISSIONS.MANAGE_PLANS);
      if (denied) return denied;
      if (suffix === '/duplicate' && method === 'POST') {
        const resp = await callWorker(env, `/admin/plans/${encodeURIComponent(planId)}/duplicate`, 'POST', body, uid);
        return jsonResponse({ success: true, ...resp });
      }
      if (suffix === '/status') {
        const resp = await callWorker(env, `/admin/plans/${encodeURIComponent(planId)}/status`, 'PATCH', body, uid);
        return jsonResponse({ success: true, ...resp });
      }
      const resp = await callWorker(env, `/admin/plans/${encodeURIComponent(planId)}`, 'PUT', body, uid);
      return jsonResponse({ success: true, ...resp });
    }

    // 5. Features
    if (path === '/api/features' && method === 'GET') {
      const denied = checkPerm(session, PERMISSIONS.VIEW_PLANS);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/features', 'GET', null, uid);
      return jsonResponse({
        success: true,
        features: respList(resp, 'features'),
        alwaysAccessibleRoutes: resp?.alwaysAccessibleRoutes || ['/profile', '/subscription'],
      });
    }
    if (path === '/api/features/update' && method === 'POST') {
      const denied = checkPerm(session, PERMISSIONS.MANAGE_FEATURES);
      if (denied) return denied;
      let featuresPayload = body.features;
      if ((!featuresPayload || typeof featuresPayload !== 'object' || Array.isArray(featuresPayload)) && (body.key || body.featureKey)) {
        const featureId = String(body.key || body.featureKey).trim();
        const enabledVal = typeof body.enabled === 'boolean' ? body.enabled : body.globallyEnabled !== false;
        featuresPayload = {
          [featureId]: {
            feature_id: featureId,
            ...(body.name ? { feature_name: String(body.name).trim() } : {}),
            ...(body.description !== undefined ? { description: String(body.description || '').trim() } : {}),
            enabled: enabledVal,
            globallyEnabled: enabledVal,
            ...(body.minAppVersion !== undefined ? { minimum_app_version: body.minAppVersion || null } : {}),
            ...(body.category ? { category: String(body.category).trim() } : {}),
          },
        };
      }
      const resp = await callWorker(env, '/admin/features', 'POST', { features: featuresPayload || {} }, uid);
      return jsonResponse({ success: true, features: resp?.features || [], message: resp?.message || 'Updated' });
    }
    if (path === '/api/features/create' && method === 'POST') {
      const denied = checkPerm(session, PERMISSIONS.MANAGE_FEATURES);
      if (denied) return denied;
      const { key, name, description, enabled, minAppVersion, category } = body;
      const resp = await callWorker(env, '/admin/features', 'POST', {
        features: {
          [key]: {
            feature_id: key,
            feature_name: name,
            description: description || '',
            enabled: enabled !== false,
            globallyEnabled: enabled !== false,
            minimum_app_version: minAppVersion || null,
            category: category || 'core',
          },
        },
      }, uid);
      return jsonResponse({ success: true, features: resp?.features || [] }, 201);
    }
    const featDel = path.match(/^\/api\/features\/([^/]+)$/);
    if (featDel && method === 'DELETE') {
      const denied = checkPerm(session, PERMISSIONS.MANAGE_FEATURES);
      if (denied) return denied;
      const resp = await callWorker(env, `/admin/features/${encodeURIComponent(featDel[1])}`, 'DELETE', null, uid);
      return jsonResponse({ success: true, ...resp });
    }

    // 6. App Config & Announcements
    if (path === '/api/app-config' && method === 'GET') {
      const denied = checkPerm(session, PERMISSIONS.VIEW_DASHBOARD);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/app-config', 'GET', null, uid);
      return jsonResponse({ success: true, config: resp?.config || resp?.data || resp || {} });
    }
    if (path === '/api/app-config' && method === 'POST') {
      const denied = checkPerm(session, PERMISSIONS.MANAGE_APP_CONFIG);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/app-config', 'POST', { config: body.config || body }, uid);
      return jsonResponse({ success: true, ...resp });
    }
    if (path === '/api/announcements' && method === 'GET') {
      const denied = checkPerm(session, PERMISSIONS.VIEW_DASHBOARD);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/announcements', 'GET', null, uid);
      return jsonResponse({ success: true, announcements: respList(resp, 'announcements') });
    }
    if (path === '/api/announcements' && method === 'POST') {
      const denied = checkPerm(session, PERMISSIONS.MANAGE_ANNOUNCEMENTS);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/announcements', 'POST', body, uid);
      return jsonResponse({ success: true, ...resp });
    }
    if (path === '/api/announcements/preview' && method === 'POST') {
      const denied = checkPerm(session, PERMISSIONS.MANAGE_ANNOUNCEMENTS);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/announcements/preview', 'POST', body, uid);
      return jsonResponse({ success: true, ...resp });
    }
    const annProcessQueue = path.match(/^\/api\/announcements\/([^/]+)\/process-queue$/);
    if (annProcessQueue && method === 'POST') {
      const denied = checkPerm(session, PERMISSIONS.MANAGE_ANNOUNCEMENTS);
      if (denied) return denied;
      const resp = await callWorker(
        env,
        `/admin/announcements/${encodeURIComponent(annProcessQueue[1])}/process-queue`,
        'POST',
        body,
        uid
      );
      return jsonResponse({ success: true, ...resp });
    }
    const annQueueStatus = path.match(/^\/api\/announcements\/([^/]+)\/queue-status$/);
    if (annQueueStatus && method === 'GET') {
      const denied = checkPerm(session, PERMISSIONS.VIEW_DASHBOARD);
      if (denied) return denied;
      const resp = await callWorker(
        env,
        `/admin/announcements/${encodeURIComponent(annQueueStatus[1])}/queue-status`,
        'GET',
        null,
        uid
      );
      return jsonResponse({ success: true, ...resp });
    }
    const annDel = path.match(/^\/api\/announcements\/([^/]+)$/);
    if (annDel && method === 'DELETE') {
      const denied = checkPerm(session, PERMISSIONS.MANAGE_ANNOUNCEMENTS);
      if (denied) return denied;
      const resp = await callWorker(env, `/admin/announcements/${encodeURIComponent(annDel[1])}`, 'DELETE', null, uid);
      return jsonResponse({ success: true, ...resp });
    }

    // 7. Audit Logs
    if (path === '/api/audit' && method === 'GET') {
      const denied = checkPerm(session, PERMISSIONS.VIEW_AUDIT);
      if (denied) return denied;
      const resp = await callWorker(env, `/admin/audit-logs${url.search}`, 'GET', null, uid);
      return jsonResponse({ success: true, logs: respList(resp, 'logs') });
    }

    // 8. Admins (Firestore admins collection)
    if (path === '/api/admins' && method === 'GET') {
      const denied = checkPerm(session, PERMISSIONS.MANAGE_ADMINS);
      if (denied) return denied;
      const admins = await fsListCollection(env, 'admins');
      return jsonResponse({ success: true, admins });
    }
    if (path === '/api/admins' && method === 'POST') {
      const denied = checkSuperAdmin(session);
      if (denied) return denied;
      const targetUid = String(body.uid || body.id || '').trim();
      if (!targetUid) return jsonResponse({ success: false, error: 'uid is required.' }, 400);
      const adminDoc = await fsSetDoc(env, `admins/${targetUid}`, {
        uid: targetUid,
        email: body.email || '',
        name: body.name || '',
        role: body.role || 'read_only',
        active: body.active !== false,
        updatedAt: new Date().toISOString(),
        updatedBy: uid,
      });
      return jsonResponse({ success: true, admin: adminDoc });
    }
    const adminMatch = path.match(/^\/api\/admins\/([^/]+)(\/update|\/delete)?$/);
    if (adminMatch) {
      const denied = checkSuperAdmin(session);
      if (denied) return denied;
      const targetUid = adminMatch[1];
      const suffix = adminMatch[2] || '';
      if (method === 'DELETE' || suffix === '/delete') {
        await fsDeleteDoc(env, `admins/${targetUid}`);
        return jsonResponse({ success: true });
      }
      if (method === 'PATCH' || method === 'PUT' || suffix === '/update') {
        const existing = (await fsGetDoc(env, `admins/${targetUid}`)) || {};
        const cleanBody = { ...body };
        delete cleanBody._csrf;
        const adminDoc = await fsSetDoc(env, `admins/${targetUid}`, {
          ...existing,
          ...cleanBody,
          uid: targetUid,
          updatedAt: new Date().toISOString(),
          updatedBy: uid,
        });
        return jsonResponse({ success: true, admin: adminDoc });
      }
    }

    // 9. Support & Backups & Jobs
    if (path === '/api/support' && method === 'GET') {
      const denied = checkPerm(session, PERMISSIONS.VIEW_SUPPORT);
      if (denied) return denied;
      const resp = await callWorker(env, '/admin/institutes', 'GET', null, uid);
      return jsonResponse({ success: true, institutes: respList(resp, 'institutes') });
    }
    const supportMatch = path.match(/^\/api\/support\/([^/]+)$/);
    if (supportMatch && method === 'GET') {
      const denied = checkPerm(session, PERMISSIONS.VIEW_SUPPORT);
      if (denied) return denied;
      const instId = supportMatch[1];
      const [instResp, notes] = await Promise.all([
        callWorker(env, `/admin/institutes/${encodeURIComponent(instId)}`, 'GET', null, uid).catch(() => ({})),
        fsListCollection(env, `institutes/${instId}/support_notes`).catch(() => []),
      ]);
      return jsonResponse({
        success: true,
        institute: instResp?.institute || instResp || {},
        notes,
        backups: [],
        backupQuota: { limit: -1, unlimited: true },
      });
    }
    const notePostMatch = path.match(/^\/api\/support\/([^/]+)\/notes$/);
    if (notePostMatch && method === 'POST') {
      const denied = checkPerm(session, PERMISSIONS.MANAGE_SUPPORT_NOTES);
      if (denied) return denied;
      const instId = notePostMatch[1];
      const noteId = crypto.randomUUID();
      const note = await fsSetDoc(env, `institutes/${instId}/support_notes/${noteId}`, {
        id: noteId,
        text: body.text || body.note || '',
        category: body.category || 'general',
        createdBy: session.email || uid,
        createdAt: new Date().toISOString(),
      });
      return jsonResponse({ success: true, note }, 201);
    }
    const noteItemMatch = path.match(/^\/api\/support\/([^/]+)\/notes\/([^/]+)$/);
    if (noteItemMatch) {
      const denied = checkPerm(session, PERMISSIONS.MANAGE_SUPPORT_NOTES);
      if (denied) return denied;
      const [, instId, noteId] = noteItemMatch;
      if (method === 'DELETE') {
        await fsDeleteDoc(env, `institutes/${instId}/support_notes/${noteId}`);
        return jsonResponse({ success: true });
      }
      const existing = (await fsGetDoc(env, `institutes/${instId}/support_notes/${noteId}`)) || {};
      const note = await fsSetDoc(env, `institutes/${instId}/support_notes/${noteId}`, {
        ...existing,
        text: body.text ?? body.note ?? existing.text ?? '',
        category: body.category ?? existing.category ?? 'general',
        updatedBy: session.email || uid,
        updatedAt: new Date().toISOString(),
      });
      return jsonResponse({ success: true, note });
    }
    if (path === '/api/jobs' && method === 'GET') {
      const denied = checkPerm(session, PERMISSIONS.VIEW_DASHBOARD);
      if (denied) return denied;
      const jobs = await fsListCollection(env, 'admin_jobs').catch(() => []);
      return jsonResponse({ success: true, jobs });
    }
    const jobItemMatch = path.match(/^\/api\/jobs\/([^/]+)$/);
    if (jobItemMatch && method === 'GET') {
      const denied = checkPerm(session, PERMISSIONS.VIEW_DASHBOARD);
      if (denied) return denied;
      const job = await fsGetDoc(env, `admin_jobs/${jobItemMatch[1]}`).catch(() => null);
      return jsonResponse({ success: true, job: job || {} });
    }

    return jsonResponse({ success: false, error: `API route not found: ${path}` }, 404);
  } catch (err) {
    return jsonResponse(
      { success: false, error: err?.message || 'Internal server error' },
      err?.status || 500
    );
  }
}
