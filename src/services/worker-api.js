import { getAuth } from '../config/firebase.js';

const DEFAULT_TIMEOUT_MS = 10000;
const MAX_RETRIES = 2; // Total 3 attempts (1 initial + 2 retries) for idempotent GET

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export class WorkerApiClient {
  constructor(baseUrl = null) {
    this._customBaseUrl = baseUrl;
  }

  get baseUrl() {
    return this._customBaseUrl || (process.env.WORKER_API_URL || 'http://127.0.0.1:8787').replace(/\/+$/, '');
  }

  set baseUrl(val) {
    this._customBaseUrl = val;
  }

  async getAdminBearerToken(adminUid) {
    // Generate custom token using Firebase Admin SDK
    // For server-to-server calls between Node.js dashboard and Cloudflare Worker:
    const auth = getAuth();
    const adminId = adminUid || process.env.ADMIN_ID || process.env.ADMIN_UID || process.env.ADMIN_BOOTSTRAP_UID;
    if (!adminId) {
      throw new Error('Admin UID not available for custom token generation');
    }
    const customToken = await auth.createCustomToken(adminId);
    return customToken;
  }

  async callWorker(endpoint, method = 'GET', body = null, token = null, options = {}) {
    const { timeoutMs = DEFAULT_TIMEOUT_MS, retries = (method === 'GET' ? MAX_RETRIES : 0) } = options;
    const url = `${this.baseUrl}${endpoint}`;
    const headers = {
      'Content-Type': 'application/json',
    };

    if (process.env.ADMIN_API_KEY) {
      headers['X-Admin-Api-Key'] = process.env.ADMIN_API_KEY;
    }

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    let lastError;
    for (let attempt = 0; attempt <= retries; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const res = await fetch(url, {
          method,
          headers,
          body: body ? JSON.stringify(body) : null,
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (!res.ok) {
          const errorData = await res.json().catch(() => ({}));
          const message = errorData.error?.message || `Worker API error (${res.status})`;
          throw new Error(message);
        }

        return res.json();
      } catch (err) {
        clearTimeout(timeoutId);
        lastError = err;

        // Retry on network errors or 5xx for idempotent GET
        const isRetryable = err.name === 'AbortError' ||
          err.message.includes('unreachable') ||
          (err.message.includes('Worker API error (5') && method === 'GET');

        if (isRetryable && attempt < retries) {
          const delay = Math.min(1000 * Math.pow(2, attempt), 5000); // Exponential backoff: 1s, 2s
          await sleep(delay);
          continue;
        }
        throw err;
      }
    }

    throw lastError;
  }

  async getHealth() {
    return this.callWorker('/health');
  }

  async checkHealth() {
    try {
      const health = await this.getHealth();
      return health && health.status !== 'down' && health.status !== 'unavailable';
    } catch {
      return false;
    }
  }

  async getAnalytics(token) {
    return this.callWorker('/admin/analytics', 'GET', null, token);
  }

  async listInstitutes(token, search) {
    const query = search ? `?search=${encodeURIComponent(search)}` : '';
    return this.callWorker(`/admin/institutes${query}`, 'GET', null, token);
  }

  async listSubscriptions(token, status) {
    const query = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
    return this.callWorker(`/admin/subscriptions${query}`, 'GET', null, token);
  }

  async getSubscription(subscriptionId, token) {
    return this.callWorker(`/admin/subscriptions/${subscriptionId}`, 'GET', null, token);
  }

  async getAuditLogs(token) {
    return this.callWorker('/admin/audit-logs', 'GET', null, token);
  }

  async grantTrial(instituteId, durationDays, reason, token, idempotencyKey) {
    const body = { instituteId, durationDays, reason };
    if (idempotencyKey) body.idempotencyKey = idempotencyKey;
    return this.callWorker('/admin/trials/grant', 'POST', body, token);
  }

  async activatePlan(instituteId, planTier, durationDays, reason, token, idempotencyKey) {
    // Standardize on durationDays (backward-compatible: if durationMonths provided, convert)
    const days = Number.isInteger(durationDays) && durationDays > 0
      ? durationDays
      : (Number.isInteger(arguments[2]) && arguments[2] > 0 ? arguments[2] * 30 : 30);
    const body = { instituteId, planTier, durationDays: days, reason };
    if (idempotencyKey) body.idempotencyKey = idempotencyKey;
    return this.callWorker('/admin/subscriptions/activate', 'POST', body, token);
  }

  async extendSubscription(subscriptionId, days, reason, token, idempotencyKey) {
    const body = { subscriptionId, days, reason };
    if (idempotencyKey) body.idempotencyKey = idempotencyKey;
    return this.callWorker('/admin/subscriptions/extend', 'POST', body, token);
  }

  async revokeSubscription(instituteId, reason, token, idempotencyKey) {
    const body = { instituteId, reason };
    if (idempotencyKey) body.idempotencyKey = idempotencyKey;
    return this.callWorker('/admin/subscriptions/revoke', 'POST', body, token);
  }

  async getPlans(token) {
    return this.callWorker('/admin/plans', 'GET', null, token);
  }

  async createPlan(planData, token) {
    return this.callWorker('/admin/plans', 'POST', planData, token);
  }

  async updatePlan(planId, planData, token) {
    return this.callWorker(`/admin/plans/${encodeURIComponent(planId)}`, 'PUT', planData, token);
  }

  async duplicatePlan(planId, overrides = {}, token) {
    return this.callWorker(`/admin/plans/${encodeURIComponent(planId)}/duplicate`, 'POST', overrides, token);
  }

  async setPlanStatus(planId, statusPatch, token) {
    return this.callWorker(`/admin/plans/${encodeURIComponent(planId)}/status`, 'PATCH', statusPatch, token);
  }

  async deletePlan(planId, archiveOnly = false, token) {
    const query = archiveOnly ? '?archive=true' : '';
    return this.callWorker(`/admin/plans/${encodeURIComponent(planId)}${query}`, 'DELETE', null, token);
  }

  async updatePlans(plans, token) {
    return this.callWorker('/admin/plans', 'PUT', { plans }, token);
  }

  async getFeatures(token) {
    return this.callWorker('/admin/features', 'GET', null, token);
  }

  async updateFeatures(features, token) {
    return this.callWorker('/admin/features', 'POST', { features }, token);
  }

  async deleteFeature(key, token) {
    return this.callWorker(`/admin/features/${encodeURIComponent(key)}`, 'DELETE', null, token);
  }

  async updateInstituteRestrictions(instituteId, restrictedFeatures, token, merge = false) {
    return this.callWorker(
      '/admin/institutes/restrictions',
      'POST',
      merge ? { instituteId, restrictedFeatures, merge: true } : { instituteId, restrictedFeatures },
      token
    );
  }

  async createInstitute(payload, token) {
    return this.callWorker('/admin/institutes', 'POST', payload, token);
  }

  async updateInstitute(instituteId, payload, token) {
    return this.callWorker(`/admin/institutes/${encodeURIComponent(instituteId)}`, 'PUT', payload, token);
  }

  async setInstituteLifecycle(action, instituteId, reason, token) {
    return this.callWorker(`/admin/institutes/${action}`, 'POST', { instituteId, reason }, token);
  }

  async deleteInstitute(instituteId, confirmInstituteId, reason, token) {
    return this.callWorker(
      `/admin/institutes/${encodeURIComponent(instituteId)}`,
      'DELETE',
      { confirmInstituteId, reason },
      token
    );
  }

  async listPayments(instituteId, token) {
    const q = instituteId ? `?instituteId=${encodeURIComponent(instituteId)}` : '';
    return this.callWorker(`/admin/payments${q}`, 'GET', null, token);
  }

  async listTrials(instituteId, token) {
    const q = instituteId ? `?instituteId=${encodeURIComponent(instituteId)}` : '';
    return this.callWorker(`/admin/trials${q}`, 'GET', null, token);
  }

  async cancelSubscription(subscriptionId, reason, token) {
    return this.callWorker('/admin/subscriptions/cancel', 'POST', { subscriptionId, reason }, token);
  }

  async restoreSubscription(subscriptionId, reason, token) {
    return this.callWorker('/admin/subscriptions/restore', 'POST', { subscriptionId, reason }, token);
  }

  async revalidateLicense(instituteId, reason, token) {
    return this.callWorker('/admin/licenses/revalidate', 'POST', { instituteId, reason }, token);
  }

  async reconcilePayment(targetId, note, token) {
    return this.callWorker('/admin/payments/reconcile', 'POST', { targetId, note }, token);
  }

  async getAppConfig(token) {
    return this.callWorker('/admin/app-config', 'GET', null, token);
  }

  async updateAppConfig(config, token) {
    return this.callWorker('/admin/app-config', 'POST', { config }, token);
  }

  async listAnnouncements(token) {
    return this.callWorker('/admin/announcements', 'GET', null, token);
  }

  async saveAnnouncement(payload, token) {
    return this.callWorker('/admin/announcements', 'POST', payload, token);
  }

  async previewAnnouncement(payload, token) {
    return this.callWorker('/admin/announcements/preview', 'POST', payload, token);
  }

  async processAnnouncementQueue(id, token) {
    return this.callWorker(`/admin/announcements/${encodeURIComponent(id)}/process-queue`, 'POST', {}, token, {
      timeoutMs: 25000,
    });
  }

  async getAnnouncementQueueStatus(id, token) {
    return this.callWorker(`/admin/announcements/${encodeURIComponent(id)}/queue-status`, 'GET', null, token);
  }

  async deleteAnnouncement(id, token) {
    return this.callWorker(`/admin/announcements/${encodeURIComponent(id)}`, 'DELETE', null, token);
  }

  async checkHealth() {
    const start = Date.now();
    try {
      const resp = await this.callWorker('/health', 'GET', null, null, {
        timeoutMs: 5000,
        retries: 0,
      });
      return {
        connected: Boolean(resp?.status === 'ok' || resp?.success !== false),
        status: resp?.status || 'ok',
        latencyMs: Date.now() - start,
        details: resp,
      };
    } catch (err) {
      return {
        connected: false,
        status: 'offline',
        latencyMs: Date.now() - start,
        error: err?.message || 'Worker unreachable',
      };
    }
  }
}

export const workerClient = new WorkerApiClient();

