import { WorkerApiClient } from '../../services/worker-api.js';
import { isJsonRequest } from './dashboard-domain.js';

const workerClient = new WorkerApiClient();

export async function getPlans(req, res) {
  try {
    let plans = [];
    let plansVersion = 1;
    let loadError = null;

    try {
      const resp = await workerClient.getPlans();
      if (resp && resp.success && Array.isArray(resp.plans)) {
        plans = resp.plans;
        plansVersion = resp.plansVersion || 1;
      }
    } catch (workerErr) {
      loadError = workerErr.message;
    }

    if (isJsonRequest(req)) {
      return res.json({
        success: true,
        plans,
        plansVersion,
        ...(loadError ? { warning: loadError } : {}),
        user: req.session.adminUser,
      });
    }

    return res.render('plans', {
      title: 'Subscription Plans Management',
      plans,
      plansVersion,
      user: req.session.adminUser,
      csrfToken: req.csrfToken ? req.csrfToken() : '',
      success: req.query.success,
      error: req.query.error || loadError,
    });
  } catch (e) {
    if (isJsonRequest(req)) {
      return res.status(500).json({ success: false, error: e.message, plans: [] });
    }
    return res.render('plans', {
      title: 'Subscription Plans Management',
      plans: [],
      user: req.session.adminUser,
      csrfToken: req.csrfToken ? req.csrfToken() : '',
      error: e.message,
    });
  }
}

export async function createPlan(req, res) {
  try {
    const resp = await workerClient.createPlan(req.body);
    return res.status(201).json({
      success: true,
      plan: resp.plan,
      plans: resp.plans,
      plansVersion: resp.plansVersion,
      message: resp.message || 'Plan created successfully',
    });
  } catch (e) {
    console.error('[AdminController] createPlan error:', e.message);
    return res.status(400).json({ success: false, error: 'Worker subscription API error: ' + e.message });
  }
}

export async function updatePlanById(req, res) {
  try {
    const { planId } = req.params;
    const resp = await workerClient.updatePlan(planId, req.body);
    return res.json({
      success: true,
      plan: resp.plan,
      plans: resp.plans,
      plansVersion: resp.plansVersion,
      message: resp.message || 'Plan updated successfully',
    });
  } catch (e) {
    console.error('[AdminController] updatePlanById error:', e.message);
    return res.status(400).json({ success: false, error: 'Worker subscription API error: ' + e.message });
  }
}

export async function duplicatePlan(req, res) {
  try {
    const { planId } = req.params;
    const resp = await workerClient.duplicatePlan(planId, req.body || {});
    return res.status(201).json({
      success: true,
      plan: resp.plan,
      plans: resp.plans,
      plansVersion: resp.plansVersion,
      message: resp.message || 'Plan duplicated successfully',
    });
  } catch (e) {
    console.error('[AdminController] duplicatePlan error:', e.message);
    return res.status(400).json({ success: false, error: 'Worker subscription API error: ' + e.message });
  }
}

export async function setPlanStatus(req, res) {
  try {
    const { planId } = req.params;
    const resp = await workerClient.setPlanStatus(planId, req.body || {});
    return res.json({
      success: true,
      plan: resp.plan,
      plans: resp.plans,
      plansVersion: resp.plansVersion,
      message: resp.message || 'Plan status updated',
    });
  } catch (e) {
    console.error('[AdminController] setPlanStatus error:', e.message);
    return res.status(400).json({ success: false, error: 'Worker subscription API error: ' + e.message });
  }
}

export async function deletePlan(req, res) {
  try {
    const { planId } = req.params;
    const archiveOnly = req.query.archive === 'true' || req.body?.archiveOnly === true;
    const resp = await workerClient.deletePlan(planId, archiveOnly);
    return res.json({
      success: true,
      action: resp.action,
      plans: resp.plans,
      plansVersion: resp.plansVersion,
      message: resp.message || 'Plan removed successfully',
    });
  } catch (e) {
    console.error('[AdminController] deletePlan error:', e.message);
    return res.status(400).json({ success: false, error: 'Worker subscription API error: ' + e.message });
  }
}

export async function updatePlans(req, res) {
  try {
    // Support full dynamic array payload directly OR legacy form payload
    if (Array.isArray(req.body?.plans) && req.body.plans.length > 0) {
      await workerClient.updatePlans(req.body.plans);
      if (isJsonRequest(req)) {
        return res.json({ success: true, message: 'Plans updated successfully' });
      }
      return res.redirect('/plans?success=Plans+updated+successfully!');
    }

    const {
      corePrice, coreAnnualPrice, coreName, coreFeatures,
      smartPrice, smartAnnualPrice, smartName, smartFeatures,
    } = req.body;

    const pCore = Number(corePrice);
    const pCoreAnnual = Number(coreAnnualPrice);
    const pSmart = Number(smartPrice);
    const pSmartAnnual = Number(smartAnnualPrice);

    if (isNaN(pCore) || pCore < 1) {
      if (isJsonRequest(req)) {
        return res.status(400).json({ success: false, error: 'Core plan monthly price must be at least 1' });
      }
      return res.redirect('/plans?error=Core+plan+monthly+price+must+be+at+least+1');
    }
    if (isNaN(pSmart) || pSmart < 1) {
      if (isJsonRequest(req)) {
        return res.status(400).json({ success: false, error: 'Smart plan monthly price must be at least 1' });
      }
      return res.redirect('/plans?error=Smart+plan+monthly+price+must+be+at+least+1');
    }

    let existingPlans = [];
    try {
      const currentResp = await workerClient.getPlans();
      if (currentResp?.success && Array.isArray(currentResp.plans)) {
        existingPlans = currentResp.plans;
      }
    } catch {
      // Ignore; updatePlans below enforces fail-closed Worker availability
    }

    const existingCore = existingPlans.find((p) => p.id === 'core99');
    const existingSmart = existingPlans.find((p) => p.id === 'smart199');
    const normalizeFeatures = (input, existing) => {
      if (Array.isArray(input) && input.length > 0) {
        return input.map((f) => String(f).trim()).filter(Boolean);
      }
      if (typeof input === 'string' && input.trim().length > 0) {
        return input.split('\n').map((f) => f.trim()).filter(Boolean);
      }
      return existing?.features || [];
    };

    const updatedPlans = [
      {
        ...existingCore,
        id: 'core99',
        name: coreName?.trim() || existingCore?.name || 'Core Plan',
        price: Math.round(pCore),
        priceINR: Math.round(pCore),
        annualPrice: isNaN(pCoreAnnual) || pCoreAnnual < 1 ? Math.round(pCore * 12) : Math.round(pCoreAnnual),
        annualPriceINR: isNaN(pCoreAnnual) || pCoreAnnual < 1 ? Math.round(pCore * 12) : Math.round(pCoreAnnual),
        durationDays: existingCore?.durationDays || 30,
        features: normalizeFeatures(coreFeatures, existingCore),
      },
      {
        ...existingSmart,
        id: 'smart199',
        name: smartName?.trim() || existingSmart?.name || 'Smart Plan',
        price: Math.round(pSmart),
        priceINR: Math.round(pSmart),
        annualPrice: isNaN(pSmartAnnual) || pSmartAnnual < 1 ? Math.round(pSmart * 12) : Math.round(pSmartAnnual),
        annualPriceINR: isNaN(pSmartAnnual) || pSmartAnnual < 1 ? Math.round(pSmart * 12) : Math.round(pSmartAnnual),
        durationDays: existingSmart?.durationDays || 30,
        features: normalizeFeatures(smartFeatures, existingSmart),
      },
    ];

    try {
      await workerClient.updatePlans(updatedPlans);
      if (isJsonRequest(req)) {
        return res.json({ success: true, message: 'Plans updated successfully' });
      }
      return res.redirect('/plans?success=Plans+updated+successfully!');
    } catch (workerErr) {
      console.error('[AdminController] updatePlans error:', workerErr.message);
      if (isJsonRequest(req)) {
        return res.status(400).json({ success: false, error: 'Worker subscription API error: ' + workerErr.message });
      }
      return res.redirect(`/plans?error=${encodeURIComponent('Worker subscription API error: ' + workerErr.message)}`);
    }
  } catch (e) {
    if (isJsonRequest(req)) {
      return res.status(400).json({ success: false, error: e.message });
    }
    return res.redirect(`/plans?error=${encodeURIComponent(e.message)}`);
  }
}