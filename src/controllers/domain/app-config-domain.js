import { WorkerApiClient } from '../../services/worker-api.js';

const workerClient = new WorkerApiClient();

function normalizeConfigForUi(raw = {}) {
  const c = raw && typeof raw === 'object' ? raw : {};
  return {
    ...c,
    latestAppVersion: c.latestAppVersion || c.latestRecommendedAppVersion || c.latestVersion || '',
    minSupportedVersion: c.minSupportedVersion || c.minimumSupportedAppVersion || c.minVersion || '',
    maxBackupsPerInstitute: Number(
      c.maxBackupsPerInstitute ?? c.defaultDailyBackupLimit ?? c.backupLimit ?? 10
    ),
    supportEmail: c.supportEmail || c.support?.email || '',
    supportPhone: c.supportPhone || c.support?.phone || '',
    helpUrl: c.helpUrl || '',
    maintenanceMode: Boolean(c.maintenanceMode ?? c.maintenance?.enabled),
    maintenanceMessage: c.maintenanceMessage || c.maintenance?.message || '',
  };
}

export function normalizeAppConfigPatchForWorker(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const patch = {};

  const minVer = src.minimumSupportedAppVersion ?? src.minSupportedVersion ?? src.minVersion;
  if (minVer !== undefined && String(minVer).trim() !== '') {
    patch.minimumSupportedAppVersion = String(minVer).trim();
  }

  const latestVer = src.latestRecommendedAppVersion ?? src.latestAppVersion ?? src.latestVersion;
  if (latestVer !== undefined && String(latestVer).trim() !== '') {
    patch.latestRecommendedAppVersion = String(latestVer).trim();
  }

  if (src.maintenanceMode !== undefined) {
    patch.maintenanceMode = Boolean(src.maintenanceMode);
  }
  if (src.maintenanceMessage !== undefined) {
    patch.maintenanceMessage = String(src.maintenanceMessage);
  }
  if (src.supportEmail !== undefined) {
    patch.supportEmail = String(src.supportEmail);
  }
  if (src.supportPhone !== undefined) {
    patch.supportPhone = String(src.supportPhone);
  }
  if (src.helpUrl !== undefined) {
    patch.helpUrl = String(src.helpUrl);
  }

  const backupLimit =
    src.defaultDailyBackupLimit ?? src.maxBackupsPerInstitute ?? src.backupLimit;
  if (backupLimit !== undefined && backupLimit !== '') {
    patch.defaultDailyBackupLimit = Number(backupLimit);
  }

  if (Array.isArray(src.essentialMaintenanceRoutes)) {
    patch.essentialMaintenanceRoutes = src.essentialMaintenanceRoutes;
  }

  return patch;
}

export async function getAppConfig(req, res) {
  try {
    const resp = await workerClient.getAppConfig();
    return res.json({ success: true, config: normalizeConfigForUi(resp?.config || {}) });
  } catch (e) {
    return res.status(502).json({ success: false, error: e.message });
  }
}

export async function updateAppConfig(req, res) {
  try {
    const raw = req.body?.config || req.body || {};
    const patch = normalizeAppConfigPatchForWorker(raw);
    const resp = await workerClient.updateAppConfig(patch);
    return res.json({
      success: true,
      config: normalizeConfigForUi(resp?.config || {}),
      message: resp?.message || 'Application configuration updated.',
    });
  } catch (e) {
    return res.status(400).json({ success: false, error: e.message });
  }
}
