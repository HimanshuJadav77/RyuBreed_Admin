import admin from 'firebase-admin';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ENV_FILE_PATH = path.resolve(__dirname, '../../.env');

// Ensure .env is loaded reliably via dotenv across all working directories
const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);
dotenv.config({ path: ENV_FILE_PATH, override: !isTestEnv });
dotenv.config();

function stripWrappingQuotes(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function normalizePrivateKey(rawValue) {
  if (!rawValue || typeof rawValue !== 'string') {
    return { privateKey: undefined };
  }

  let candidate = stripWrappingQuotes(rawValue);
  let extractedClientEmail;
  let extractedProjectId;

  // Support pasting an entire Firebase service account JSON blob into FIREBASE_PRIVATE_KEY
  if (candidate.startsWith('{') && candidate.endsWith('}')) {
    try {
      const parsedJson = JSON.parse(candidate);
      if (parsedJson?.private_key) {
        candidate = String(parsedJson.private_key);
        extractedClientEmail = parsedJson.client_email;
        extractedProjectId = parsedJson.project_id;
      }
    } catch {
      // Not valid JSON; continue normalizing as PEM
    }
  }

  // Support base64-encoded PEM keys (common in single-line CI/Cloud Run secret fields)
  if (!candidate.includes('BEGIN') && /^[A-Za-z0-9+/=\s]+$/.test(candidate) && candidate.length > 100) {
    try {
      const decoded = Buffer.from(candidate.replace(/\s+/g, ''), 'base64').toString('utf8');
      if (decoded.includes('BEGIN') && decoded.includes('PRIVATE KEY')) {
        candidate = decoded;
      }
    } catch {
      // Ignore base64 decode errors
    }
  }

  candidate = stripWrappingQuotes(candidate)
    .replace(/\\\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();

  // Reconstruct canonical PEM line wrapping if a single-line env UI replaced newlines with spaces
  const pemMatch = candidate.match(
    /(-----BEGIN [A-Z ]*PRIVATE KEY-----)([\s\S]*?)(-----END [A-Z ]*PRIVATE KEY-----)/
  );
  if (pemMatch) {
    const [, header, body, footer] = pemMatch;
    const cleanBody = body.replace(/[^A-Za-z0-9+/=]/g, '');
    if (cleanBody.length > 0) {
      const wrappedBody = cleanBody.match(/.{1,64}/g).join('\n');
      return {
        privateKey: `${header}\n${wrappedBody}\n${footer}\n`,
        clientEmail: extractedClientEmail,
        projectId: extractedProjectId,
      };
    }
  }

  return {
    privateKey: candidate || undefined,
    clientEmail: extractedClientEmail,
    projectId: extractedProjectId,
  };
}

function resolveServiceAccountFromEnv() {
  const normalizedEnv = normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY);
  if (normalizedEnv.privateKey && normalizedEnv.privateKey.includes('END PRIVATE KEY')) {
    return normalizedEnv;
  }

  // Recover full PEM key from .env if an upstream runner injected a truncated single line
  try {
    if (fs.existsSync(ENV_FILE_PATH)) {
      const parsed = dotenv.parse(fs.readFileSync(ENV_FILE_PATH));
      const normalizedFile = normalizePrivateKey(parsed.FIREBASE_PRIVATE_KEY);
      if (normalizedFile.privateKey && normalizedFile.privateKey.includes('END PRIVATE KEY')) {
        process.env.FIREBASE_PRIVATE_KEY = parsed.FIREBASE_PRIVATE_KEY;
        return normalizedFile;
      }
    }
  } catch {
    // Ignore .env read errors in restricted environments
  }

  return normalizedEnv;
}

let serviceAccountInitialized = false;

export function hasFirebaseAdminCredentials() {
  return serviceAccountInitialized;
}

export function getFirebaseAdmin() {
  if (admin.apps.length > 0) {
    return admin;
  }

  const resolved = resolveServiceAccountFromEnv();
  const projectId =
    stripWrappingQuotes(process.env.FIREBASE_PROJECT_ID || '') ||
    stripWrappingQuotes(resolved.projectId || '') ||
    'ryubreedacedemia';

  // Strict .env/process.env-only credential initialization (zero credential files on disk)
  const clientEmail =
    stripWrappingQuotes(process.env.FIREBASE_CLIENT_EMAIL || '') ||
    stripWrappingQuotes(resolved.clientEmail || '');
  const privateKey = resolved.privateKey;

  if (clientEmail && privateKey && privateKey.includes('END PRIVATE KEY')) {
    try {
      admin.initializeApp({
        credential: admin.credential.cert({
          projectId,
          clientEmail,
          privateKey,
        }),
      });
      serviceAccountInitialized = true;
      return admin;
    } catch (err) {
      serviceAccountInitialized = false;
      console.error('[Firebase] Credential initialization failed, falling back to projectId:', err.message);
    }
  } else {
    serviceAccountInitialized = false;
  }

  // Fallback to project ID only (for token verification without privileged admin credentials)
  admin.initializeApp({
    projectId,
  });

  return admin;
}

let firestoreInstance = null;

export function getFirestore() {
  if (firestoreInstance) {
    return firestoreInstance;
  }
  const db = getFirebaseAdmin().firestore();
  try {
    db.settings({
      preferRest: true,
      ignoreUndefinedProperties: true,
    });
  } catch {
    // Firestore settings already initialized
  }
  firestoreInstance = db;
  return firestoreInstance;
}

export function getAuth() {
  return getFirebaseAdmin().auth();
}

export { admin };

