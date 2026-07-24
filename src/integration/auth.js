import { config } from '../config.js';

// API-key gate for /api/* routes. If no API_KEYS are configured the service runs
// open (demo mode). When keys ARE configured, callers must present one via the
// `x-api-key` header or `Authorization: Bearer <key>`. This is what lets the
// game be embedded behind another platform's backend.

export function authEnabled() {
  return config.integration.apiKeys.length > 0;
}

export function checkAuth(req) {
  if (!authEnabled()) return { ok: true, demo: true };
  const header = req.headers['x-api-key'] || '';
  const bearer = (req.headers['authorization'] || '').replace(/^Bearer\s+/i, '');
  const key = header || bearer;
  if (key && config.integration.apiKeys.includes(key)) return { ok: true };
  return { ok: false };
}

export default { authEnabled, checkAuth };
