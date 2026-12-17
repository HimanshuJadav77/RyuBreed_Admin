import {
  clearSessionCookie,
  createSessionCookie,
  createSignedCsrfToken,
  jsonResponse,
  resolveAdminAuthorization,
  verifyFirebaseIdToken,
} from '../_lib/session.js';

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const sub = url.pathname.replace(/^\/auth\/?/, '');

  if (sub === 'csrf-token' && request.method === 'GET') {
    const csrfToken = await createSignedCsrfToken(env);
    return jsonResponse({ csrfToken });
  }

  if (sub === 'logout' && request.method === 'POST') {
    return jsonResponse(
      { success: true },
      200,
      { 'Set-Cookie': clearSessionCookie() }
    );
  }

  if (sub === 'login' && request.method === 'POST') {
    try {
      const body = await request.json().catch(() => ({}));
      const idToken = String(body.idToken || '').trim();
      if (!idToken) {
        return jsonResponse({ success: false, error: 'Missing idToken' }, 400);
      }

      const fbUser = await verifyFirebaseIdToken(idToken, env);
      const authResult = await resolveAdminAuthorization(
        fbUser.uid,
        fbUser.email,
        fbUser.name,
        env
      );

      if (!authResult.authorized) {
        return jsonResponse(
          {
            success: false,
            error: 'Access denied: You do not have administrator permissions.',
          },
          403
        );
      }

      const csrfToken = await createSignedCsrfToken(env);
      const cookie = await createSessionCookie(authResult.user, csrfToken, env);
      return jsonResponse(
        { success: true, user: authResult.user, csrfToken },
        200,
        { 'Set-Cookie': cookie }
      );
    } catch (err) {
      return jsonResponse(
        { success: false, error: err?.message || 'Authentication failed' },
        401
      );
    }
  }

  return jsonResponse({ success: false, error: 'Auth route not found' }, 404);
}
