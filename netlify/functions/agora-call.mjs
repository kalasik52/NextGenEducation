import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { anonKey, supabaseUrl } from './robokassa-init/supabase-rest.mjs';

const require = createRequire(import.meta.url);
const { RtcTokenBuilder, RtcRole } = require('./vendor/agora-token/index.js');

export function envValue(name) {
  const fromNetlify = typeof Netlify !== 'undefined' && Netlify.env ? Netlify.env.get(name) : '';
  return fromNetlify || process.env[name] || '';
}

export function agoraReady() {
  return Boolean(envValue('AGORA_APP_ID') && envValue('AGORA_APP_CERTIFICATE'));
}

export function compact(id) {
  return String(id || '').replace(/-/g, '').toLowerCase();
}

export function lessonChannel(lessonId) {
  return `ng${compact(lessonId)}`;
}

export function pairChannel(a, b) {
  const [x, y] = [compact(a), compact(b)].sort();
  return `p${createHash('sha256').update(`${x}${y}`).digest('hex').slice(0, 40)}`;
}

export function rtcToken(channel, account, ttlSeconds) {
  const appId = envValue('AGORA_APP_ID');
  const certificate = envValue('AGORA_APP_CERTIFICATE');
  const ttl = Math.max(60, Math.min(24 * 60 * 60, Math.floor(ttlSeconds)));
  const token = RtcTokenBuilder.buildTokenWithUserAccount(
    appId,
    certificate,
    channel,
    account,
    RtcRole.PUBLISHER,
    ttl,
    ttl,
  );
  if (!token) {
    const error = new Error('Не удалось выдать вход в звонок.');
    error.code = 'not_configured';
    throw error;
  }
  return { appId, channel, token, uid: account };
}

export async function restAsUser(token, path, { method = 'GET', body, prefer } = {}) {
  const response = await fetch(`${supabaseUrl()}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: anonKey(),
      authorization: `Bearer ${token}`,
      accept: 'application/json',
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(prefer ? { prefer } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, data };
}

export async function saveRing(token, callerId, peerId, callerName, ttlSeconds) {
  const expires = new Date(Date.now() + ttlSeconds * 1000).toISOString();
  return restAsUser(token, 'ng_call_rings?on_conflict=caller_id,peer_id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: {
      caller_id: callerId,
      peer_id: peerId,
      caller_name: callerName || 'Звонок',
      expires_at: expires,
    },
  });
}

export async function ringsFor(token, userId) {
  const now = encodeURIComponent(new Date().toISOString());
  return restAsUser(token, `ng_call_rings?peer_id=eq.${userId}&expires_at=gt.${now}&select=caller_id,caller_name`);
}

export async function ringFrom(token, callerId, peerId) {
  const now = encodeURIComponent(new Date().toISOString());
  return restAsUser(token, `ng_call_rings?caller_id=eq.${callerId}&peer_id=eq.${peerId}&expires_at=gt.${now}&select=caller_id`);
}
