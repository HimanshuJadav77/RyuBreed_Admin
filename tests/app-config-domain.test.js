import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAppConfigPatchForWorker } from '../src/controllers/domain/app-config-domain.js';

test('AppConfig Domain: normalizeAppConfigPatchForWorker maps UI aliases to Worker keys and strips _csrf', () => {
  const patch = normalizeAppConfigPatchForWorker({
    latestAppVersion: '2.9.8',
    minSupportedVersion: '2.1.0',
    maxBackupsPerInstitute: 25,
    maintenanceMode: false,
    maintenanceMessage: 'Scheduled window',
    supportEmail: 'help@ryubreed.com',
    supportPhone: '+91-9876543210',
    helpUrl: 'https://ryubreed.com/help',
    updateUrl: 'https://play.google.com/store/apps/details?id=com.ryubreed',
    backupRetentionDays: 90,
    forceUpdate: true,
    _csrf: 'secret_token',
  });

  assert.deepEqual(patch, {
    latestRecommendedAppVersion: '2.9.8',
    minimumSupportedAppVersion: '2.1.0',
    forceUpdate: true,
    defaultDailyBackupLimit: 25,
    backupRetentionDays: 90,
    maintenanceMode: false,
    maintenanceMessage: 'Scheduled window',
    supportEmail: 'help@ryubreed.com',
    supportPhone: '+91-9876543210',
    helpUrl: 'https://ryubreed.com/help',
  });
  assert.equal(patch._csrf, undefined);
  assert.equal(patch.updateUrl, undefined);
});

