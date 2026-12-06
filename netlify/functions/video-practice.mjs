import { anonKey, bearer, getUser, json, supabaseUrl } from './robokassa-init/supabase-rest.mjs';

const ROOM = 'ngpractice';

function dailyKey() {
  return process.env.DAILY_API_KEY || (typeof Netlify !== 'undefined' && Netlify.env ? Netlify.env.get('DAILY_API_KEY') : '');
}

async function daily(path, body, method = 'POST') {
  const key = dailyKey();
  if (!key) {
    const error = new Error('Видеосвязь скоро будет подключена');
    error.code = 'not_configured';
    throw error;
  }
  const response = await fetch(`https://api.daily.co/v1/${path}`, {
    method,
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

async function restAsUser(token, path) {
  const response = await fetch(`${supabaseUrl()}/rest/v1/${path}`, {
    headers: { apikey: anonKey(), authorization: `Bearer ${token}`, accept: 'application/json' },
  });
  if (!response.ok) return null;
  return response.json();
}

export default async function handler(req) {
  if (req.method !== 'POST') return json({ error: 'Нужен POST.' }, 405);
  try {
    if (!dailyKey()) return json({ error: 'Видеосвязь скоро будет подключена', code: 'not_configured' }, 503);
    const token = bearer(req);
    const user = await getUser(token);
    if (!user?.id) return json({ error: 'Сначала войдите в кабинет.' }, 401);
    const profiles = await restAsUser(token, `profiles?id=eq.${user.id}&select=role,full_name`);
    const profile = Array.isArray(profiles) ? profiles[0] : null;
    if (!profile || (profile.role !== 'teacher' && profile.role !== 'admin')) {
      return json({ error: 'Пробная комната только для преподавателей и администратора.' }, 403);
    }
    const exp = Math.floor(Date.now() / 1000) + 4 * 60 * 60;
    const properties = {
      exp,
      enable_prejoin_ui: true,
      enable_screenshare: true,
      enable_chat: true,
      max_participants: 12,
      eject_at_room_exp: true,
    };
    let room = await daily('rooms', { name: ROOM, privacy: 'private', properties });
    if (!room.ok) room = await daily(`rooms/${ROOM}`, { privacy: 'private', properties }, 'POST');
    if (!room.ok || !room.data?.url) {
      room = await daily(`rooms/${ROOM}`, null, 'GET');
      if (room.ok) await daily(`rooms/${ROOM}`, { properties }, 'POST');
    }
    if (!room.data?.url) return json({ error: 'Не удалось открыть пробную комнату.' }, 502);
    const tokenRes = await daily('meeting-tokens', {
      properties: {
        room_name: ROOM,
        exp,
        is_owner: true,
        user_name: profile.full_name || 'Преподаватель',
        enable_screenshare: true,
      },
    });
    if (!tokenRes.ok) return json({ error: tokenRes.data?.error || 'Не удалось выдать вход.' }, 502);
    return json({ room: ROOM, url: room.data.url, token: tokenRes.data.token });
  } catch (error) {
    const status = error.code === 'not_configured' ? 503 : 400;
    return json({ error: error.message || 'Видеосвязь скоро будет подключена', code: error.code || 'error' }, status);
  }
}

export const config = { path: '/api/video/practice', method: 'POST' };
