import { jsonResponse } from './_lib/session.js';
import { DEFAULT_WORKER_URL } from './_lib/worker.js';

export function onRequest(context) {
  return jsonResponse({
    status: 'ok',
    service: 'ryubreed-admin-pages',
    worker: context.env.WORKER_API_URL || DEFAULT_WORKER_URL,
  });
}
