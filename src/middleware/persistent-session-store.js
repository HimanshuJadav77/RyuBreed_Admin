import session from 'express-session';
import fs from 'fs';
import path from 'path';
import { getFirestore } from '../config/firebase.js';

/**
 * Persistent server-managed express-session Store.
 * - In production/configured environments: stores sessions in Firestore `admin_sessions/{sid}`.
 * - When Firestore Admin credentials are unavailable (or local dev without Firebase Admin SDK):
 *   persists sessions atomically to `.sessions/sessions.json` (except in ephemeral unit test runs
 *   if no storeDir is specified, or using an isolated storeDir when configured).
 */
export class PersistentSessionStore extends session.Store {
  constructor(options = {}) {
    super();
    this.useFirestore = Boolean(
      options.useFirestore ??
        (process.env.FIREBASE_CLIENT_EMAIL &&
          process.env.FIREBASE_PRIVATE_KEY &&
          process.env.NODE_ENV !== 'test' &&
          !process.env.NODE_TEST_CONTEXT)
    );
    this.collectionName = options.collectionName || 'admin_sessions';
    this.filePath =
      options.filePath ||
      path.resolve(process.cwd(), '.sessions', 'admin-sessions.json');
    this.ttlMs = options.ttlMs || 7 * 24 * 60 * 60 * 1000;
    this.memoryCache = new Map();
    if (!this.useFirestore && options.persistFile !== false) {
      this._loadFile();
    }
  }

  _loadFile() {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw);
        const now = Date.now();
        for (const [sid, entry] of Object.entries(parsed || {})) {
          if (entry && (!entry.expiresAt || entry.expiresAt > now)) {
            this.memoryCache.set(sid, entry);
          }
        }
      }
    } catch {
      // Ignore corrupt local session file and start clean
    }
  }

  _saveFile() {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const obj = {};
      const now = Date.now();
      for (const [sid, entry] of this.memoryCache.entries()) {
        if (!entry.expiresAt || entry.expiresAt > now) {
          obj[sid] = entry;
        }
      }
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(obj), 'utf8');
      fs.renameSync(tmpPath, this.filePath);
    } catch {
      // Ignore write errors in restricted test sandboxes
    }
  }

  _resolveExpiry(sess) {
    if (sess?.cookie?.expires) {
      const t = new Date(sess.cookie.expires).getTime();
      if (Number.isFinite(t)) return t;
    }
    const maxAge = Number(sess?.cookie?.maxAge);
    if (Number.isFinite(maxAge) && maxAge > 0) {
      return Date.now() + maxAge;
    }
    return Date.now() + this.ttlMs;
  }

  _withTimeout(promise, ms = 5000) {
    let timer;
    return Promise.race([
      promise.finally(() => clearTimeout(timer)),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Firestore session store timeout')), ms);
      }),
    ]);
  }

  get(sid, callback) {
    if (this.useFirestore) {
      try {
        this._withTimeout(getFirestore().collection(this.collectionName).doc(sid).get())
          .then((doc) => {
            if (!doc.exists) {
              const cached = this.memoryCache.get(sid);
              if (cached && (!cached.expiresAt || cached.expiresAt > Date.now())) {
                return callback(null, cached.session);
              }
              return callback(null, null);
            }
            const data = doc.data();
            if (data?.expiresAt && Number(data.expiresAt) <= Date.now()) {
              this.destroy(sid, () => callback(null, null));
              return;
            }
            const parsed = typeof data?.session === 'string' ? JSON.parse(data.session) : data?.session;
            if (parsed) {
              this.memoryCache.set(sid, { session: parsed, expiresAt: Number(data?.expiresAt) || Date.now() + this.ttlMs });
            }
            return callback(null, parsed || null);
          })
          .catch(() => {
            const cached = this.memoryCache.get(sid);
            if (cached && (!cached.expiresAt || cached.expiresAt > Date.now())) {
              return callback(null, cached.session);
            }
            return callback(null, null);
          });
        return;
      } catch {
        // Fall back to local cache if Firestore initialization throws synchronously
      }
    }

    const entry = this.memoryCache.get(sid);
    if (!entry) return callback(null, null);
    if (entry.expiresAt && entry.expiresAt <= Date.now()) {
      this.memoryCache.delete(sid);
      this._saveFile();
      return callback(null, null);
    }
    return callback(null, entry.session);
  }

  set(sid, sess, callback = () => {}) {
    const expiresAt = this._resolveExpiry(sess);
    this.memoryCache.set(sid, { session: sess, expiresAt });
    if (this.useFirestore) {
      try {
        this._withTimeout(
          getFirestore()
            .collection(this.collectionName)
            .doc(sid)
            .set({
              session: JSON.stringify(sess),
              adminUid: sess?.adminUser?.uid || null,
              expiresAt,
              updatedAt: Date.now(),
            })
        )
          .then(() => callback(null))
          .catch(() => {
            this._saveFile();
            callback(null);
          });
        return;
      } catch {
        // Fall back to local file persistence if Firestore throws synchronously
      }
    }

    this._saveFile();
    callback(null);
  }

  destroy(sid, callback = () => {}) {
    this.memoryCache.delete(sid);
    if (this.useFirestore) {
      try {
        this._withTimeout(getFirestore().collection(this.collectionName).doc(sid).delete())
          .then(() => callback(null))
          .catch(() => {
            this._saveFile();
            callback(null);
          });
        return;
      } catch {
        // Fall back to local file persistence
      }
    }

    this._saveFile();
    callback(null);
  }

  touch(sid, sess, callback = () => {}) {
    this.set(sid, sess, callback);
  }
}

