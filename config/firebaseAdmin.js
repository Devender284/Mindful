const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');

let initialized = false;

function loadServiceAccountFromPath(filePath) {
  const resolved = path.isAbsolute(filePath)
    ? filePath
    : path.resolve(process.cwd(), filePath);

  if (!fs.existsSync(resolved)) {
    console.warn('⚠️ Firebase service account file not found:', resolved);
    return null;
  }

  try {
    const raw = fs.readFileSync(resolved, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    console.warn('⚠️ Failed to read Firebase service account file:', err.message);
    return null;
  }
}

function getServiceAccount() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    try {
      return JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    } catch (err) {
      console.warn('⚠️ FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON:', err.message);
      return null;
    }
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (projectId && clientEmail && privateKey) {
    return {
      projectId,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, '\n'),
    };
  }

  const filePath =
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS;

  if (filePath) {
    return loadServiceAccountFromPath(filePath);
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
    if (!initialized) {
      console.warn(
        '⚠️ Firebase Admin is not configured. /api/auth/sync and /api/auth/me are unavailable. Existing /api/login and /api/register still work.'
      );
    }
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
