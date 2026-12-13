import { WorkerApiClient } from '../../services/worker-api.js';
import { isJsonRequest } from './dashboard-domain.js';

const workerClient = new WorkerApiClient();

export async function listAnnouncements(req, res) {
  try {
    const resp = await workerClient.listAnnouncements();
    return res.json({ success: true, announcements: resp?.announcements || [] });
  } catch (e) {
    return res.status(502).json({ success: false, error: e.message });
  }
}

export async function saveAnnouncement(req, res) {
  try {
    const resp = await workerClient.saveAnnouncement(req.body || {});
    return res.json({
      success: true,
      announcement: resp?.announcement,
      message: resp?.message || 'Announcement saved.',
    });
  } catch (e) {
    return res.status(400).json({ success: false, error: e.message });
  }
}

export async function previewAnnouncement(req, res) {
  try {
    const resp = await workerClient.previewAnnouncement(req.body || {});
    return res.json({
      success: true,
      targetType: resp?.targetType,
      deliveryChannel: resp?.deliveryChannel,
      expiringWithinDays: resp?.expiringWithinDays,
      estimatedCount: resp?.estimatedCount ?? 0,
      matchedInstituteIds: resp?.matchedInstituteIds || [],
      matchedInstituteNames: resp?.matchedInstituteNames || [],
      totalEvaluated: resp?.totalEvaluated ?? 0,
    });
  } catch (e) {
    return res.status(400).json({ success: false, error: e.message });
  }
}

export async function deleteAnnouncement(req, res) {
  try {
    const id = String(req.params.id || '').trim();
    const resp = await workerClient.deleteAnnouncement(id);
    return res.json({
      success: true,
      deleted: resp?.deleted ?? true,
      id,
    });
  } catch (e) {
    return res.status(400).json({ success: false, error: e.message });
  }
}