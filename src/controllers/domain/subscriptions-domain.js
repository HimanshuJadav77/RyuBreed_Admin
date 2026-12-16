import { getFirestore, getAuth } from '../../config/firebase.js';
import { workerClient } from '../../services/worker-api.js';
import { hasDirectFirestoreAccess, normalizeTimestamp, isJsonRequest } from './dashboard-domain.js';

async function enrichRecordsWithInstituteInfo(records) {
  if (!hasDirectFirestoreAccess() || !Array.isArray(records) || records.length === 0) {
    return records;
  }
  try {
    const db = getFirestore();
    const uniqueIds = Array.from(
      new Set(records.map((r) => r.instituteId || r.userId).filter(Boolean))
    );
    if (uniqueIds.length === 0) return records;

    const instituteRefs = uniqueIds.map((id) => db.collection('institutes').doc(id));
    const instituteSnaps = await db.getAll(...instituteRefs);
    const instInfoMap = new Map();

    instituteSnaps.forEach((snap, idx) => {
      const id = uniqueIds[idx];
      if (snap && snap.exists) {
        const d = snap.data() || {};
        instInfoMap.set(id, {
          name: d.name || d.instituteName || null,
          email: d.email || null,
          phone: d.phone || null,
          accountStatus: d.accountStatus || d.status || null,
        });
      }
    });

    const missingIds = uniqueIds.filter((id) => !instInfoMap.has(id));
    if (missingIds.length > 0) {
      const userRefs = missingIds.map((id) => db.collection('users').doc(id));
      const userSnaps = await db.getAll(...userRefs);
      userSnaps.forEach((snap, idx) => {
        const id = missingIds[idx];
        if (snap && snap.exists) {
          const d = snap.data() || {};
          instInfoMap.set(id, {
            name: d.instituteName || d.name || d.displayName || null,
            email: d.email || null,
            phone: d.phone || d.phoneNumber || null,
            accountStatus: d.status || null,
          });
        }
      });
    }

    return records.map((r) => {
      const key = r.instituteId || r.userId;
      const info = key ? instInfoMap.get(key) : null;
      if (!info) return r;
      return {
        ...r,
        instituteName: r.instituteName || info.name || undefined,
        instituteEmail: r.instituteEmail || info.email || undefined,
        institutePhone: r.institutePhone || info.phone || undefined,
        instituteAccountStatus: r.instituteAccountStatus || info.accountStatus || undefined,
      };
    });
  } catch {
    return records;
  }
}

export async function getSubscriptions(req, res) {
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
          const db = getFirestore();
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

    subscriptions = await enrichRecordsWithInstituteInfo(subscriptions);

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

export async function grantTrial(req, res) {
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

export async function activatePlan(req, res) {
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

export async function extendSubscription(req, res) {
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

export async function revokeSubscription(req, res) {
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

export async function listPayments(req, res) {
  try {
    const resp = await workerClient.listPayments(req.query?.instituteId);
    const enriched = await enrichRecordsWithInstituteInfo(resp?.data || []);
    return res.json({ success: true, payments: enriched });
  } catch (e) {
    return res.status(502).json({ success: false, error: e.message });
  }
}

export async function listTrials(req, res) {
  try {
    const resp = await workerClient.listTrials(req.query?.instituteId);
    const rawTrials = (resp?.data || []).map((t) => ({
      ...t,
      startedAt: normalizeTimestamp(t.trialStartedAt || t.startedAt || t.startAt || t.startDate || t.createdAt),
      expiresAt: normalizeTimestamp(t.expiresAt || t.trialEndsAt || t.endAt || t.validUntil || t.trialEndDate || t.endDate),
    }));
    const enriched = await enrichRecordsWithInstituteInfo(rawTrials);
    return res.json({ success: true, trials: enriched });
  } catch (e) {
    return res.status(502).json({ success: false, error: e.message });
  }
}

export async function cancelSubscription(req, res) {
  try {
    const { subscriptionId, reason } = req.body || {};
    const resp = await workerClient.cancelSubscription(subscriptionId, reason);
    return res.json({ success: true, message: 'Subscription cancelled.', data: resp?.data });
  } catch (e) {
    return res.status(400).json({ success: false, error: e.message });
  }
}

export async function restoreSubscription(req, res) {
  try {
    const { subscriptionId, reason } = req.body || {};
    const resp = await workerClient.restoreSubscription(subscriptionId, reason);
    return res.json({ success: true, message: 'Subscription restored.', data: resp?.data });
  } catch (e) {
    return res.status(400).json({ success: false, error: e.message });
  }
}

export async function revalidateLicense(req, res) {
  try {
    const { instituteId, reason } = req.body || {};
    const resp = await workerClient.revalidateLicense(instituteId, reason);
    return res.json({ success: true, message: 'License revalidated.', data: resp?.data });
  } catch (e) {
    return res.status(400).json({ success: false, error: e.message });
  }
}

export async function reconcilePayment(req, res) {
  try {
    const { targetId, note } = req.body || {};
    const resp = await workerClient.reconcilePayment(targetId, note);
    return res.json({ success: true, message: 'Payment reconciliation logged.', data: resp?.data });
  } catch (e) {
    return res.status(400).json({ success: false, error: e.message });
  }
}