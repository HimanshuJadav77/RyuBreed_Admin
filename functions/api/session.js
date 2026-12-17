import {
  createSignedCsrfToken,
  getFirebaseWebConfig,
  jsonResponse,
  readSession,
} from '../_lib/session.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  const session = await readSession(request, env);
  const csrfToken = session?.csrfToken || (await createSignedCsrfToken(env));
  const firebaseConfig = getFirebaseWebConfig(env);

  if (!session) {
    return jsonResponse({
      authenticated: false,
      user: null,
      csrfToken,
      firebaseConfig,
    });
  }

  return jsonResponse({
    authenticated: true,
    user: {
      uid: session.uid,
      email: session.email,
      name: session.name,
      role: session.role,
      isSuperAdmin: session.isSuperAdmin,
      permissions: session.permissions,
    },
    csrfToken,
    firebaseConfig,
  });
}
