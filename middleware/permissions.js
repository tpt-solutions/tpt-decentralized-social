const { db } = require('../config/database');

/**
 * Role-based permissions.
 *
 * Roles are stored on users.role. Admins are created by setting that column in
 * the database; there is no API for granting roles.
 */
const ROLE_PERMISSIONS = {
  user: ['posts:read', 'posts:write'],
  admin: ['posts:read', 'posts:write', 'users:read', 'users:manage', 'payments:read', 'payments:manage']
};

function hasPermission(role, permission) {
  return (ROLE_PERMISSIONS[role] || []).includes(permission);
}

/**
 * Require a permission. Must run after authenticate.
 * The role is read from the database on every request, so a demoted admin
 * loses access immediately rather than when their token expires.
 */
function requirePermission(permission) {
  return async (req, res, next) => {
    try {
      const result = await db.query('SELECT role FROM users WHERE id = $1', [req.user.userId]);
      if (result.rows.length === 0) {
        return res.status(401).json({ error: 'User not found' });
      }
      if (!hasPermission(result.rows[0].role, permission)) {
        return res.status(403).json({ error: 'Insufficient permissions' });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = { ROLE_PERMISSIONS, hasPermission, requirePermission };
