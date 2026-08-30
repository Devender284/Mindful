const { getFirebaseAdmin } = require('../config/firebaseAdmin');

/**
 * Verifies Authorization: Bearer <Firebase ID token> and sets req.firebaseUser.
 * Does not apply to existing /api/login or /api/register.
 */
async function firebaseAuth(req, res, next) {
  const header = req.headers.authorization || '';
  if (!/^Bearer\s+\S+/.test(header)) {
    return res.status(401).json({ error: 'Missing or invalid Authorization header' });
  }

  const token = header.replace(/^Bearer\s+/i, '').trim();

  const admin = getFirebaseAdmin();
  if (!admin) {
    return res.status(503).json({
      error: 'Firebase Admin is not configured',
      hint: 'On Render, add FIREBASE_SERVICE_ACCOUNT_BASE64 (base64 of the admin JSON file) or a valid FIREBASE_SERVICE_ACCOUNT_JSON. A file path only works on your laptop.',
    });
  }

  try {
    const decoded = await admin.auth().verifyIdToken(token);
    req.firebaseUser = decoded;
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

module.exports = firebaseAuth;
