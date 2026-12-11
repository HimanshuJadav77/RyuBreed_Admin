import { getAuth } from '../config/firebase.js';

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
    // Generate custom token or use session token
    // For server-to-server calls between Node.js dashboard and Cloudflare Worker:
    try {
      const auth = getAuth();
      const adminId = adminUid || process.env.ADMIN_ID || process.env.ADMIN_UID || process.env.ADMIN_BOOTSTRAP_UID || 'node-admin';
      const customToken = await auth.createCustomToken(adminId);
      return customToken;
    } catch {
      return 'admin-server-token';
    }
  }

  async callWorker(endpoint, method = 'GET', body = null, token = null) {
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

    let res;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: body ? JSON.stringify(body) : null,
      });
    } catch (netErr) {
      throw new Error(`Worker service unreachable at ${this.baseUrl}. Ensure the Cloudflare Worker is running (npm start in cloudflare-worker). Details: ${netErr.message}`);
    }

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      const message = errorData.error?.message || `Worker API error (${res.status})`;
      throw new Error(message);
    }

    return res.json();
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

  async activatePlan(instituteId, planTier, durationMonths, reason, token, idempotencyKey) {
    const body = { instituteId, planTier, durationMonths, reason };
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

  async updateInstituteRestrictions(instituteId, restrictedFeatures, token) {
    return this.callWorker(
      '/admin/institutes/restrictions',
      'POST',
      { instituteId, restrictedFeatures },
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

  async deleteAnnouncement(id, token) {
    return this.callWorker(`/admin/announcements/${encodeURIComponent(id)}`, 'DELETE', null, token);
  }
}

