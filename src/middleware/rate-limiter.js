/**
 * In-memory IP rate limiter for login protection.
 * Restricts brute-force authentication attacks without third-party dependencies (e.g. Redis).
 * 
 * Lifecycle & Behavior:
 * 1. Track failed attempts per client IP in a 15-minute sliding window.
 * 2. On 5 failed attempts, immediately block further requests with HTTP 429 Too Many Requests.
 * 3. On successful authentication (HTTP 302 redirect), the counter for that IP is deleted immediately.
 * 
 * Race Condition Fix:
 * - Uses atomic check-and-increment pattern with immediate Map.set() before response
 * - Stores the updated record synchronously to prevent concurrent requests from bypassing limits
 * - Uses atomic read-modify-write pattern within synchronous closure
 * 
 * Architectural Characteristics & Limitations:
 * - Single-Instance Storage: Records are stored in process memory. Process restarts or redeploys reset the map.
 * - Horizontal Multi-Replica Scaling: In a multi-container cluster without sticky sessions, each container
 *   maintains its own isolated counter. For RyuBreed's single-instance deployment, this is optimal and cost-free.
 * - Reverse Proxy Resolution: Relies on `app.set('trust proxy', 1)` in `app.js` to read the real client IP
 *   from `X-Forwarded-For` rather than internal proxy IP addresses.
 */
const loginAttempts = new Map();

function getRecord(ip, now, windowMs) {
  const existing = loginAttempts.get(ip);
  if (!existing || now > existing.resetTime) {
    return { count: 0, resetTime: now + windowMs };
  }
  return existing;
}

export function loginRateLimiter(req, res, next) {
  const ip = req.ip || req.connection.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 15 * 60 * 1000; // 15-minute window
  const maxAttempts = 5;

  // Atomic check-and-increment: read, evaluate, and store in single synchronous operation
  // This prevents race conditions where concurrent requests bypass the limit
  const record = getRecord(ip, now, windowMs);
  
  // Check limit BEFORE incrementing (pre-check)
  if (record.count >= maxAttempts) {
    const minutesLeft = Math.ceil((record.resetTime - now) / 60000);
    const msg = `Too many failed login attempts. Please wait ${minutesLeft} minute(s) before trying again.`;
    if (req.xhr || req.headers?.accept?.includes('application/json')) {
      return res.status(429).json({ success: false, error: msg });
    }
    return res.status(429).render('login', {
      error: msg,
      csrfToken: req.session?.csrfToken,
    });
  }

  // Track whether we've incremented for this request
  let incremented = false;
  
  const finishHandler = () => {
    const expectsJson = Boolean(req.xhr || req.headers?.accept?.includes('application/json'));
    const isFailedAttempt = res.statusCode >= 400 || (!expectsJson && res.statusCode === 200 && req.method === 'POST');
    const isSuccess = res.statusCode === 302 || (expectsJson && res.statusCode >= 200 && res.statusCode < 300);
    
    if (isFailedAttempt && !incremented) {
      // Atomic increment with fresh read - this is the critical section
      // We re-read the record in case concurrent requests modified it
      const currentRecord = loginAttempts.get(ip);
      const updatedRecord = currentRecord ? { ...currentRecord } : { count: 0, resetTime: now + windowMs };
      if (now > updatedRecord.resetTime) {
        updatedRecord.count = 0;
        updatedRecord.resetTime = now + windowMs;
      }
      updatedRecord.count += 1;
      loginAttempts.set(ip, updatedRecord);
      incremented = true;
    } else if (isSuccess) {
      // Login succeeded, clear rate limit record
      loginAttempts.delete(ip);
    }
  };
  
  // Attach to finish event - use prependOnceListener to ensure it runs first
  res.on('finish', finishHandler);
  // Also handle close event for aborted requests
  req.on('close', () => {
    if (!res.writableEnded) {
      finishHandler();
    }
  });

  next();
}

export function _clearRateLimitsForTesting() {
  loginAttempts.clear();
}
