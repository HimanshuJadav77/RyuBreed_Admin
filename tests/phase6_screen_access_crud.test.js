import test from 'node:test';
import assert from 'node:assert/strict';
import { updateFeatures } from '../src/controllers/domain/features-domain.js';
import { updateInstituteRestrictions } from '../src/controllers/domain/institutes-domain.js';
import { workerClient } from '../src/services/worker-api.js';

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

test('Phase 6: updateFeatures translates single-feature FeaturesView UI payload into Worker map', async () => {
  const original = workerClient.updateFeatures;
  let captured = null;
  workerClient.updateFeatures = async (features) => {
    captured = features;
    return { features: [{ feature_id: 'dashboard', enabled: false }], message: 'ok' };
  };
  try {
    const req = {
      body: {
        key: 'dashboard',
        featureKey: 'dashboard',
        name: 'Dashboard',
        enabled: false,
        globallyEnabled: false,
        minAppVersion: '1.0.0',
        category: 'core',
      },
    };
    const res = createMockRes();
    await updateFeatures(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.ok(captured.dashboard);
    assert.equal(captured.dashboard.enabled, false);
    assert.equal(captured.dashboard.feature_name, 'Dashboard');
  } finally {
    workerClient.updateFeatures = original;
  }
});

test('Phase 6: updateInstituteRestrictions translates InstitutesView UI toggle payload into Worker restrictedFeatures map', async () => {
  const original = workerClient.updateInstituteRestrictions;
  let capturedId = null;
  let capturedRestrictions = null;
  workerClient.updateInstituteRestrictions = async (instituteId, restrictedFeatures) => {
    capturedId = instituteId;
    capturedRestrictions = restrictedFeatures;
    return { instituteId, restrictedFeatures };
  };
  try {
    const req = {
      body: {
        instituteId: 'inst-123',
        featureKey: 'settings',
        allowed: false,
        reason: 'Restricted by administrator',
      },
    };
    const res = createMockRes();
    await updateInstituteRestrictions(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(capturedId, 'inst-123');
    assert.deepEqual(capturedRestrictions, {
      settings: {
        restricted: true,
        reason: 'Restricted by administrator',
      },
    });
  } finally {
    workerClient.updateInstituteRestrictions = original;
  }
});

