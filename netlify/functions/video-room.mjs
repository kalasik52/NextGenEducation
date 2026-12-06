import { anonKey, bearer, getUser, json, readJson, supabaseUrl } from './robokassa-init/supabase-rest.mjs';

function roomName(lessonId) {
  return `ng${String(lessonId).replace(/-/g, '')}`;
}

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

const roomProperties = (exp) => ({
  exp,
  enable_prejoin_ui: false,
  enable_screenshare: true,
  enable_chat: true,
  max_participants: 4,
  eject_at_room_exp: true,
});

export default async function handler(req) {
  if (req.method !== 'POST') return json({ error: 'Нужен POST.' }, 405);
  try {
    if (!dailyKey()) return json({ error: 'Видеосвязь скоро будет подключена', code: 'not_configured' }, 503);
    const token = bearer(req);
    const user = await getUser(token);
    if (!user?.id) return json({ error: 'Сначала войдите в кабинет.' }, 401);
    const body = await readJson(req);
    const lessonId = String(body.lesson_id || '');
    if (!/^[0-9a-f-]{36}$/i.test(lessonId)) return json({ error: 'Не выбрано занятие.' }, 400);
    const lessons = await restAsUser(token, `lessons?id=eq.${lessonId}&select=id,teacher_id,starts_at,duration_minutes`);
    const lesson = Array.isArray(lessons) ? lessons[0] : null;
    if (!lesson) return json({ error: 'Занятие не найдено или недоступно.' }, 404);
    const profiles = await restAsUser(token, `profiles?id=eq.${user.id}&select=full_name`);
    const profileName = profiles?.[0]?.full_name || 'Участник';

    const start = new Date(lesson.starts_at).getTime();
    const end = start + (Number(lesson.duration_minutes) || 60) * 60000;
    const expMs = end + 30 * 60 * 1000;
    if (!Number.isFinite(start) || expMs <= Date.now()) return json({ error: 'Это занятие уже закончилось.' }, 400);
    const exp = Math.floor(expMs / 1000);
    const name = roomName(lesson.id);
    const properties = roomProperties(exp);
    let room = await daily('rooms', { name, privacy: 'private', properties });
    if (!room.ok) room = await daily(`rooms/${name}`, { privacy: 'private', properties }, 'POST');
    if (!room.ok || !room.data?.url) {
      room = await daily(`rooms/${name}`, null, 'GET');
      if (room.ok) await daily(`rooms/${name}`, { properties }, 'POST');
    }
    if (!room.data?.url) return json({ error: 'Не удалось открыть комнату.' }, 502);
    const tokenRes = await daily('meeting-tokens', {
      properties: {
        room_name: name,
        exp,
        is_owner: lesson.teacher_id === user.id,
        user_name: profileName,
        enable_screenshare: true,
      },
    });
    if (!tokenRes.ok) return json({ error: tokenRes.data?.error || 'Не удалось выдать вход.' }, 502);
    return json({ room: name, url: room.data.url, token: tokenRes.data.token });
  } catch (error) {
    const status = error.code === 'not_configured' ? 503 : 400;
    return json({ error: error.message || 'Видеосвязь скоро будет подключена', code: error.code || 'error' }, status);
  }
}

export const config = { path: '/api/video/room', method: 'POST' };
