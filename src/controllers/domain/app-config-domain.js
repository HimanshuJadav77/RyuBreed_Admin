import { WorkerApiClient } from '../../services/worker-api.js';
import { isJsonRequest } from './dashboard-domain.js';

const workerClient = new WorkerApiClient();

export async function getAppConfig(req, res) {
  try {
    const resp = await workerClient.getAppConfig();
    return res.json({ success: true, config: resp?.config || {} });
  } catch (e) {
    return res.status(502).json({ success: false, error: e.message });
  }
}

export async function updateAppConfig(req, res) {
  try {
    const resp = await workerClient.updateAppConfig(req.body?.config || req.body || {});
    return res.json({
      success: true,
      config: resp?.config || {},
      message: resp?.message || 'Application configuration updated.',
    });
  } catch (e) {
    return res.status(400).json({ success: false, error: e.message });
  }
}