export const DEFAULT_WORKER_URL = 'https://ryubreed-cloudflare-worker.bigbhai1wr.workers.dev';

export async function callWorker(env, path, method = 'GET', body = null, adminUid = '') {
  const baseUrl = String(env.WORKER_API_URL || DEFAULT_WORKER_URL).replace(/\/+$/, '');
  const apiKey = env.ADMIN_API_KEY;
  if (!apiKey) {
    throw new Error('ADMIN_API_KEY is not configured in Cloudflare Pages environment.');
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      ...(adminUid ? { 'x-admin-uid': adminUid } : {}),
      ...(body !== null ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== null ? { body: JSON.stringify(body) } : {}),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    const errMsg =
      typeof data?.error === 'string'
        ? data.error
        : data?.error?.message ||
          (typeof data?.message === 'string' ? data.message : '') ||
          `Worker error (${res.status})`;
    const err = new Error(errMsg);
    err.status = res.status;
    throw err;
  }
  return data;
}
