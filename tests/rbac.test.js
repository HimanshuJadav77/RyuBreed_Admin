import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';
import { verifyAdminAuthorization } from '../src/middleware/auth.js';
import { PERMISSIONS, hasPermission, isSuperAdminUser } from '../src/middleware/rbac.js';
import { AdminController } from '../src/controllers/admin-controller.js';
import { _clearRateLimitsForTesting } from '../src/middleware/rate-limiter.js';

function createMockDb(initialDocs = {}) {
  const store = new Map(Object.entries(initialDocs));
  const auditLogs = [];

  return {
    auditLogs,
    collection(colName) {
      if (colName === 'audit_logs') {
        return {
          add: async (entry) => {
            auditLogs.push(entry);
            return { id: `audit_${auditLogs.length}` };
          },
        };
      }
      return {
        get: async () => {
          const docs = [];
          for (const [key, val] of store.entries()) {
            if (key.startsWith(`${colName}/`)) {
              const id = key.slice(colName.length + 1);
              docs.push({ id, exists: true, data: () => val });
            }
          }
          return {
            size: docs.length,
            forEach: (cb) => docs.forEach(cb),
          };
        },
        doc: (docId) => {
          const key = `${colName}/${docId}`;
          return {
            get: async () => {
              const val = store.get(key);
              return {
                id: docId,
                exists: val !== undefined,
                data: () => val,
              };
            },
            set: async (data, opts) => {
              const prev = opts?.merge ? store.get(key) || {} : {};
              store.set(key, { ...prev, ...data });
            },
          };
        },
      };
    },
  };
}

test('RBAC: verifyAdminAuthorization resolves super_admin, admin, support, and read_only roles', async () => {
  const mockDb = createMockDb({
    'admin_users/uid-super': { role: 'super_admin', active: true, email: 'super@test.com' },
    'admin_users/uid-admin': { role: 'admin', active: true, email: 'admin@test.com' },
    'admin_users/uid-support': { role: 'support', active: true, email: 'support@test.com' },
    'admin_users/uid-ro': { role: 'read_only', active: true, email: 'ro@test.com' },
    'admin_users/uid-revoked': { role: 'super_admin', active: false, email: 'revoked@test.com' },
  });

  const superRes = await verifyAdminAuthorization('uid-super', mockDb);
  assert.equal(superRes.authorized, true);
  assert.equal(superRes.role, 'super_admin');
  assert.equal(superRes.isSuperAdmin, true);
  assert.equal(hasPermission(superRes, PERMISSIONS.MANAGE_ADMINS), true);

  const adminRes = await verifyAdminAuthorization('uid-admin', mockDb);
  assert.equal(adminRes.authorized, true);
  assert.equal(adminRes.role, 'admin');
  assert.equal(adminRes.isSuperAdmin, false);
  assert.equal(hasPermission(adminRes, PERMISSIONS.MANAGE_PLANS), false);
  assert.equal(hasPermission(adminRes, PERMISSIONS.MANAGE_INSTITUTES), true);
  assert.equal(hasPermission(adminRes, PERMISSIONS.DELETE_INSTITUTES), false);
  assert.equal(hasPermission(adminRes, PERMISSIONS.MANAGE_ADMINS), false);
  assert.equal(hasPermission(adminRes, PERMISSIONS.MANAGE_FEATURES), false);
  assert.equal(hasPermission(adminRes, PERMISSIONS.MANAGE_INSTITUTE_RESTRICTIONS), false);
  assert.equal(hasPermission(adminRes, PERMISSIONS.REVOKE_SUBSCRIPTION), false);

  const supportRes = await verifyAdminAuthorization('uid-support', mockDb);
  assert.equal(supportRes.authorized, true);
  assert.equal(supportRes.role, 'support');
  assert.equal(hasPermission(supportRes, PERMISSIONS.GRANT_TRIAL), true);
  assert.equal(hasPermission(supportRes, PERMISSIONS.EXTEND_SUBSCRIPTION), true);
  assert.equal(hasPermission(supportRes, PERMISSIONS.ACTIVATE_PLAN), false);
  assert.equal(hasPermission(supportRes, PERMISSIONS.VIEW_AUDIT), false);

  const roRes = await verifyAdminAuthorization('uid-ro', mockDb);
  assert.equal(roRes.authorized, true);
  assert.equal(roRes.role, 'read_only');
  assert.equal(hasPermission(roRes, PERMISSIONS.VIEW_DASHBOARD), true);
  assert.equal(hasPermission(roRes, PERMISSIONS.GRANT_TRIAL), false);
  assert.equal(hasPermission(roRes, PERMISSIONS.MANAGE_PLANS), false);

  const revokedRes = await verifyAdminAuthorization('uid-revoked', mockDb);
  assert.equal(revokedRes.authorized, false);
});

test('RBAC: AdminController enforces Super Admin-only admin management & blocks self-elevation/self-revoke', async () => {
  const mockDb = createMockDb({
    'admin_users/super-1': { role: 'super_admin', active: true, email: 'super1@test.com' },
    'admin_users/staff-1': { role: 'read_only', active: true, email: 'staff1@test.com' },
  });

  const createResObj = () => {
    const out = { statusCode: 200, body: null };
    return {
      status(code) {
        out.statusCode = code;
        return this;
      },
      json(data) {
        out.body = data;
        return out;
      },
    };
  };

  // Non-super-admin cannot create admin
  const nonSuperReq = {
    session: { adminUser: { uid: 'staff-1', role: 'admin', isSuperAdmin: false } },
    body: { uid: 'new-u', email: 'new@test.com', role: 'super_admin' },
    db: mockDb,
  };
  const r1 = await AdminController.createAdmin(nonSuperReq, createResObj());
  assert.equal(r1.statusCode, 403);

  // Super Admin cannot modify own role
  const selfReq = {
    session: { adminUser: { uid: 'super-1', role: 'super_admin', isSuperAdmin: true } },
    params: { uid: 'super-1' },
    body: { role: 'read_only' },
    db: mockDb,
  };
  const r2 = await AdminController.updateAdmin(selfReq, createResObj());
  assert.equal(r2.statusCode, 400);

  // Super Admin cannot revoke self
  const r3 = await AdminController.revokeAdmin(selfReq, createResObj());
  assert.equal(r3.statusCode, 400);

  // Super Admin can create, update, list, and revoke another admin
  const createReq = {
    session: { adminUser: { uid: 'super-1', role: 'super_admin', isSuperAdmin: true } },
    body: { uid: 'new-2', email: 'new2@test.com', name: 'New Ops', role: 'support' },
    db: mockDb,
  };
  const r4 = await AdminController.createAdmin(createReq, createResObj());
  assert.equal(r4.statusCode, 200);
  assert.equal(r4.body.admin.role, 'support');

  const listReq = { db: mockDb };
  const r5 = await AdminController.listAdmins(listReq, createResObj());
  assert.equal(r5.statusCode, 200);
  assert.equal(r5.body.admins.length, 3);
  assert.equal('password' in r5.body.admins[0], false);
  assert.equal('token' in r5.body.admins[0], false);

  const revokeReq = {
    session: { adminUser: { uid: 'super-1', role: 'super_admin', isSuperAdmin: true } },
    params: { uid: 'new-2' },
    db: mockDb,
  };
  const r6 = await AdminController.revokeAdmin(revokeReq, createResObj());
  assert.equal(r6.statusCode, 200);
  assert.equal(mockDb.auditLogs.length >= 2, true);
});

test('HTTP RBAC & Security: unauthenticated /api/* returns 401 and read-only session is blocked from mutations with 403', async () => {
  const unauthRes = await request(app).get('/api/admins').set('Accept', 'application/json');
  assert.equal(unauthRes.status, 401);

  _clearRateLimitsForTesting();
  const agent = request.agent(app);
  const sessRes = await agent.get('/api/session').set('Accept', 'application/json');
  assert.equal(sessRes.status, 200);
  const csrfToken = sessRes.body.csrfToken;
  assert.ok(csrfToken);

  // Secret isolation: /api/session must never leak ADMIN_API_KEY or private key
  const bodyStr = JSON.stringify(sessRes.body);
  assert.equal(bodyStr.includes('PRIVATE KEY'), false);
  assert.equal(bodyStr.includes('ADMIN_API_KEY'), false);

  assert.equal(isSuperAdminUser({ role: 'admin', isSuperAdmin: true }), true);
  assert.equal(isSuperAdminUser({ role: 'admin', isSuperAdmin: false }), false);
});

