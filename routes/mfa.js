const express = require('express');
const { db } = require('../config/database');
const { authenticate } = require('../utils/auth');
const totp = require('../utils/totp');
const { encrypt, decrypt } = require('../utils/secretBox');
const { issueRecoveryCodes, verifySecondFactor } = require('../utils/mfa');

const router = express.Router();
const ISSUER = 'TPT Social';

// Every MFA route is for a signed-in user managing their own second factor
router.use(authenticate);

async function loadUser(userId) {
  const result = await db.query(
    'SELECT id, email, mfa_enabled, mfa_secret_encrypted, mfa_last_step FROM users WHERE id = $1',
    [userId]
  );
  return result.rows[0] || null;
}

// POST /api/auth/mfa/setup - create a secret; MFA is not active until enabled
router.post('/setup', async (req, res) => {
  try {
    const user = await loadUser(req.user.userId);
    if (!user) return res.status(401).json({ error: 'User not found' });
    if (user.mfa_enabled) return res.status(409).json({ error: 'Multi-factor authentication is already enabled' });

    const secret = totp.generateSecret();
    await db.query('UPDATE users SET mfa_secret_encrypted = $2 WHERE id = $1', [user.id, encrypt(secret)]);

    return res.status(200).json({
      secret,
      otpauthUri: totp.provisioningUri({ secret, accountName: user.email, issuer: ISSUER }),
      message: 'Add this secret to an authenticator app, then confirm with a code to enable'
    });
  } catch (err) {
    console.error('MFA setup failed:', err);
    return res.status(500).json({ error: 'Failed to set up multi-factor authentication' });
  }
});

// POST /api/auth/mfa/enable - confirm the authenticator works, then turn MFA on
router.post('/enable', async (req, res) => {
  const { code } = req.body || {};
  try {
    const user = await loadUser(req.user.userId);
    if (!user) return res.status(401).json({ error: 'User not found' });
    if (user.mfa_enabled) return res.status(409).json({ error: 'Multi-factor authentication is already enabled' });
    if (!user.mfa_secret_encrypted) return res.status(400).json({ error: 'Run setup first' });

    const step = typeof code === 'string' ? totp.verifyCode(decrypt(user.mfa_secret_encrypted), code) : null;
    if (step === null) return res.status(400).json({ error: 'Invalid code' });

    await db.query('UPDATE users SET mfa_enabled = TRUE, mfa_last_step = $2 WHERE id = $1', [user.id, step]);
    const recoveryCodes = await issueRecoveryCodes(user.id);

    return res.status(200).json({
      message: 'Multi-factor authentication is enabled. Save these recovery codes somewhere safe; they are shown only once.',
      recoveryCodes
    });
  } catch (err) {
    console.error('MFA enable failed:', err);
    return res.status(500).json({ error: 'Failed to enable multi-factor authentication' });
  }
});

// POST /api/auth/mfa/disable - requires a current code or a recovery code
router.post('/disable', async (req, res) => {
  const { code } = req.body || {};
  try {
    const user = await loadUser(req.user.userId);
    if (!user) return res.status(401).json({ error: 'User not found' });
    if (!user.mfa_enabled) return res.status(409).json({ error: 'Multi-factor authentication is not enabled' });

    if (!(await verifySecondFactor(user, code))) {
      return res.status(400).json({ error: 'Invalid code' });
    }

    await db.query(
      'UPDATE users SET mfa_enabled = FALSE, mfa_secret_encrypted = NULL, mfa_last_step = NULL WHERE id = $1',
      [user.id]
    );
    await db.query('DELETE FROM mfa_recovery_codes WHERE user_id = $1', [user.id]);

    return res.status(200).json({ message: 'Multi-factor authentication is disabled' });
  } catch (err) {
    console.error('MFA disable failed:', err);
    return res.status(500).json({ error: 'Failed to disable multi-factor authentication' });
  }
});

module.exports = router;
