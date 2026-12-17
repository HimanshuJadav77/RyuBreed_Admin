import { proxyToExpress } from '../_proxy.js';

export function onRequest(context) {
  return proxyToExpress(context);
}
