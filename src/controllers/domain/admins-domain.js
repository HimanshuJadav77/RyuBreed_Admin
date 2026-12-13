import { getFirestore, getAuth } from '../../config/firebase.js';
import { isSuperAdminUser, normalizeAdminRole, resolvePermissionsForRole } from '../../middleware/rbac.js';
import { hasDirectFirestoreAccess, normalizeTimestamp, isJsonRequest } from './dashboard-domain.js';

export async function listAdmins(req, res) {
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

export async function createAdmin(req, res) {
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
      return res.status(400).json({ success: false, error: 'Valid role (super_admin, admin, billing_admin, support, read_only) is required.' });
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

export async function updateAdmin(req, res) {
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

export async function revokeAdmin(req, res) {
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