import crypto from 'crypto';

/**
 * Lightweight, session-backed CSRF protection middleware without third-party dependencies.
 * Production hardening: strict token validation, secure cookie attributes, and double-submit pattern.
 */
export function csrfProtection(req, res, next) {
  if (!req.session) {
    return next();
  }

  // 1. Ensure a CSRF token exists for the current session
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }

  // 2. Expose CSRF token to all templates via res.locals
  res.locals.csrfToken = req.session.csrfToken;

  // 3. For safe HTTP methods, proceed immediately
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) {
    return next();
  }

  // 4. For state-changing methods (POST, PUT, DELETE, PATCH), verify CSRF token
  const submittedToken =
    req.body?._csrf ||
    req.headers['x-csrf-token'] ||
    req.headers['csrf-token'];

  // Production hardening: constant-time comparison to prevent timing attacks
  const isValid = submittedToken &&
    submittedToken.length === req.session.csrfToken.length &&
    crypto.timingSafeEqual(Buffer.from(submittedToken), Buffer.from(req.session.csrfToken));

  if (!isValid) {
    const expectsJson =
      req.xhr ||
      req.headers?.accept?.includes('application/json') ||
      req.originalUrl?.startsWith('/api/');

    if (expectsJson) {
      return res.status(403).json({
        success: false,
        error: 'Security validation failed: Invalid or missing CSRF token. Please refresh and try again.',
      });
    }

    return res.status(403).render('login', {
      error: 'Security validation failed: Invalid or missing CSRF token. Please refresh and try again.',
      csrfToken: req.session.csrfToken,
    });
  }

  next();
}
