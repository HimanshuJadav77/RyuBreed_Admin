import { getFirestore } from '../../config/firebase.js';
import { workerClient } from '../../services/worker-api.js';
import { PERMISSIONS, hasPermission, normalizeAdminRole, resolvePermissionsForRole } from '../../middleware/rbac.js';
import { isSuperAdminUser } from '../../middleware/rbac.js';
import { hasDirectFirestoreAccess, normalizeTimestamp, isJsonRequest } from './dashboard-domain.js';

export async function getInstitutes(req, res) {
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
          const db = getFirestore();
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
    // Batch N+1 Firestore reads using db.getAll() for license documents
    if (hasDirectFirestoreAccess() && institutes.length > 0) {
      try {
        const db = getFirestore();

        // Batch read license documents using getAll()
        const licenseRefs = institutes
          .filter(inst => inst.id || inst._id)
          .map(inst => db.doc(`institutes/${inst.id || inst._id}/license/current`));

        const licenseSnaps = licenseRefs.length > 0 ? await db.getAll(...licenseRefs) : [];
        const licenseMap = new Map();
        licenseSnaps.forEach((snap, idx) => {
          const inst = institutes[idx];
          if (snap && snap.exists) {
            licenseMap.set(inst.id || inst._id, snap.data());
          }
        });

        await Promise.all(
          institutes.map(async (inst) => {
            const instId = inst.id || inst._id;
            if (!inst.id) inst.id = instId;
            try {
              const [sSnap, bSnap] = await Promise.all([
                db.collection(`institutes/${instId}/students`).count().get().catch(() => null),
                db.collection(`institutes/${instId}/batches`).count().get().catch(() => null),
              ]);
              if (sSnap) inst.studentsCount = sSnap.data().count;
              if (bSnap) inst.batchesCount = bSnap.data().count;

              const lic = licenseMap.get(instId);
              if (lic) {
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

export async function createInstitute(req, res) {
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

export async function updateInstitute(req, res) {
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

function _lifecycleHandler(action, message) {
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

export const suspendInstitute = _lifecycleHandler('suspend', 'Institute suspended.');
export const reactivateInstitute = _lifecycleHandler('reactivate', 'Institute reactivated.');
export const archiveInstitute = _lifecycleHandler('archive', 'Institute archived.');
export const restoreInstitute = _lifecycleHandler('restore', 'Institute restored.');

export async function deleteInstitute(req, res) {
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

export async function updateInstituteRestrictions(req, res) {
  try {
    const body = req.body || {};
    const { instituteId } = body;
    if (!instituteId) {
      return res.status(400).json({ success: false, error: 'instituteId is required.' });
    }
    let restrictedFeatures = body.restrictedFeatures;
    let shouldMerge = body.merge === true;
    if (
      (!restrictedFeatures || typeof restrictedFeatures !== 'object' || Array.isArray(restrictedFeatures)) &&
      body.featureKey
    ) {
      const key = String(body.featureKey).trim();
      const allowed = body.allowed !== false;
      shouldMerge = true;
      restrictedFeatures = {
        [key]: {
          restricted: !allowed,
          reason: body.reason || (!allowed ? 'Restricted by administrator' : 'Re-enabled by administrator'),
        },
      };
    }
    const resp = await workerClient.updateInstituteRestrictions(
      instituteId,
      restrictedFeatures || {},
      null,
      shouldMerge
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