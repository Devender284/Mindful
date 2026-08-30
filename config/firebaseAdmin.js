const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');

let initialized = false;
let warned = false;

function warnOnce(message) {
  if (warned) return;
  warned = true;
  console.warn(message);
}

function parseServiceAccountJson(raw) {
  let text = String(raw || '').replace(/^\uFEFF/, '').trim();
  if (!text) return null;
  if (
    (text.startsWith("'") && text.endsWith("'")) ||
    (text.startsWith('`"') && text.endsWith('`"'))
  ) {
    text = text.slice(1, -1).trim();
  }
  try {
    let parsed = JSON.parse(text);
    if (typeof parsed === 'string') parsed = JSON.parse(parsed);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch (err) {
    console.warn('⚠️ Firebase service account JSON is not valid:', err.message);
    return null;
  }
}

function normalizeServiceAccount(account) {
  if (!account || typeof account !== 'object') return null;
  const projectId = account.project_id || account.projectId;
  const clientEmail = account.client_email || account.clientEmail;
  const privateKey = String(account.private_key || account.privateKey || '').replace(/\\n/g, '\n');
  if (!projectId || !clientEmail || !privateKey) return null;
  return {
    ...account,
    project_id: projectId,
    client_email: clientEmail,
    private_key: privateKey,
  };
}

function loadServiceAccountFromPath(filePath) {
  const resolved = path.isAbsolute(filePath)
    ? filePath
    : path.resolve(process.cwd(), filePath);

  if (!fs.existsSync(resolved)) {
    warnOnce(
      '⚠️ Firebase service account file was not found on this host (' +
        resolved +
        '). On Render, set FIREBASE_SERVICE_ACCOUNT_BASE64 or FIREBASE_SERVICE_ACCOUNT_JSON instead of a file path.'
    );
    return null;
  }

  try {
    return parseServiceAccountJson(fs.readFileSync(resolved, 'utf8'));
  } catch (err) {
    console.warn('⚠️ Failed to read Firebase service account file:', err.message);
    return null;
  }
}

function getServiceAccount() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_BASE64) {
    try {
      const decoded = Buffer.from(
        String(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64).replace(/\s/g, ''),
        'base64'
      ).toString('utf8');
      const parsed = normalizeServiceAccount(parseServiceAccountJson(decoded));
      if (parsed) return parsed;
    } catch (err) {
      console.warn('⚠️ FIREBASE_SERVICE_ACCOUNT_BASE64 could not be decoded:', err.message);
    }
  }

  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const parsed = normalizeServiceAccount(
      parseServiceAccountJson(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)
    );
    if (parsed) return parsed;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (projectId && clientEmail && privateKey) {
    return normalizeServiceAccount({
      project_id: projectId,
      client_email: clientEmail,
      private_key: privateKey,
    });
  }

  const filePath =
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS;

  if (filePath) {
    return normalizeServiceAccount(loadServiceAccountFromPath(filePath));
  }

  return null;
}

/**
 * Initialize Firebase Admin once. Returns the admin SDK, or null if
 * credentials are missing so existing bcrypt login/register still work.
 */
function getFirebaseAdmin() {
  if (admin.apps.length) {
    initialized = true;
    return admin;
  }

  const serviceAccount = getServiceAccount();
  if (!serviceAccount) {
    warnOnce(
      '⚠️ Firebase Admin is not configured. Set FIREBASE_SERVICE_ACCOUNT_BASE64 (preferred on Render) or FIREBASE_SERVICE_ACCOUNT_JSON. /api/auth/sync will be unavailable until then.'
    );
    return null;
  }

  try {
    const projectId =
      process.env.FIREBASE_PROJECT_ID ||
      serviceAccount.project_id ||
      serviceAccount.projectId;

    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      ...(projectId ? { projectId } : {}),
    });
    initialized = true;
    console.log('✅ Firebase Admin initialized');
    return admin;
  } catch (err) {
    console.error('❌ Firebase Admin initialization failed:', err.message);
    return null;
  }
}

function isFirebaseAdminReady() {
  return !!getFirebaseAdmin();
}

module.exports = {
  getFirebaseAdmin,
  isFirebaseAdminReady,
};
