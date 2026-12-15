import { workerClient } from '../../services/worker-api.js';
import { isJsonRequest } from './dashboard-domain.js';

export async function getFeatures(req, res) {
  try {
    const resp = await workerClient.getFeatures();
    return res.json({
      success: true,
      features: resp?.features || [],
      alwaysAccessibleRoutes: resp?.alwaysAccessibleRoutes || ['/profile', '/subscription'],
    });
  } catch (e) {
    return res.status(502).json({ success: false, error: e.message });
  }
}

export async function updateFeatures(req, res) {
  try {
    const body = req.body || {};
    let featuresPayload = body.features;
    if (
      (!featuresPayload || typeof featuresPayload !== 'object' || Array.isArray(featuresPayload)) &&
      (body.key || body.featureKey)
    ) {
      const featureId = String(body.key || body.featureKey).trim();
      const enabledVal =
        typeof body.enabled === 'boolean'
          ? body.enabled
          : typeof body.globallyEnabled === 'boolean'
            ? body.globallyEnabled
            : true;
      featuresPayload = {
        [featureId]: {
          feature_id: featureId,
          ...(body.name ? { feature_name: String(body.name).trim() } : {}),
          ...(body.description !== undefined ? { description: String(body.description || '').trim() } : {}),
          enabled: enabledVal,
          globallyEnabled: enabledVal,
          ...(body.minAppVersion !== undefined ? { minimum_app_version: body.minAppVersion || null } : {}),
          ...(body.category ? { category: String(body.category).trim() } : {}),
        },
      };
    }
    const resp = await workerClient.updateFeatures(featuresPayload || {});
    return res.json({
      success: true,
      features: resp?.features || [],
      message: resp?.message || 'Feature registry updated',
    });
  } catch (e) {
    return res.status(400).json({ success: false, error: e.message });
  }
}

export async function createFeature(req, res) {
  try {
    const { key, name, description, enabled, minAppVersion, category } = req.body || {};
    if (!key || !name) {
      return res.status(400).json({ success: false, error: 'Feature key and name are required.' });
    }
    if (!/^[a-z][a-z0-9_]*$/.test(key)) {
      return res.status(400).json({ success: false, error: 'Feature key must be lowercase alphanumeric with underscores only.' });
    }
    if (minAppVersion && !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(minAppVersion)) {
      return res.status(400).json({ success: false, error: 'Minimum app version must follow semver format (e.g. 2.4.0).' });
    }
    const resp = await workerClient.updateFeatures({
      [key]: {
        feature_id: key,
        feature_name: name,
        description: description || '',
        enabled: enabled !== false,
        globallyEnabled: enabled !== false,
        minimum_app_version: minAppVersion || null,
        category: category || 'core',
      },
    });
    return res.status(201).json({
      success: true,
      feature: resp?.features?.[key],
      message: resp?.message || 'Feature created successfully',
    });
  } catch (e) {
    return res.status(400).json({ success: false, error: e.message });
  }
}

export async function deleteFeature(req, res) {
  try {
    const { key } = req.params;
    if (!key) {
      return res.status(400).json({ success: false, error: 'Feature key is required.' });
    }
    const resp = await workerClient.deleteFeature(key);
    return res.json({
      success: true,
      features: resp?.features || [],
      message: resp?.message || 'Feature deleted successfully',
    });
  } catch (e) {
    return res.status(400).json({ success: false, error: e.message });
  }
}