import crypto from 'node:crypto';
import { config } from '../config.js';

// Outbound webhooks let a host platform react to game events (round results,
// shots fired, settlements) in real time. Payloads are signed with HMAC-SHA256
// so the receiver can verify authenticity.
//
// Delivery is best-effort and fire-and-forget here (demo). A production build
// would add retries/a queue.

export async function dispatch(event, { url, secret } = {}) {
  const target = url || config.integration.webhookUrl;
  if (!target) return { delivered: false, reason: 'no webhook configured' };

  const body = JSON.stringify({ ...event, sentAt: new Date().toISOString() });
  const signature = sign(body, secret || config.integration.webhookSecret);

  try {
    const res = await fetch(target, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-liarsbar-signature': signature,
        'x-liarsbar-event': event.type || 'event',
      },
      body,
    });
    return { delivered: res.ok, status: res.status };
  } catch (e) {
    return { delivered: false, reason: String(e && e.message) };
  }
}

export function sign(body, secret) {
  return 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');
}

export default { dispatch, sign };
