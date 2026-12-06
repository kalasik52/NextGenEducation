import { bearer, getUser, json, readJson, rest, serviceKey } from './robokassa-init/supabase-rest.mjs';

function roomName(lessonId) {
  return `ng${String(lessonId).replace(/-/g, '')}`;
}

async function daily(path, body, method = 'POST') {
  const key = process.env.DAILY_API_KEY || (typeof Netlify !== 'undefined' && Netlify.env ? Netlify.env.get('DAILY_API_KEY') : '');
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

export default async function handler(req) {
  if (req.method !== 'POST') return json({ error: 'Нужен POST.' }, 405);
  try {
    if (!serviceKey()) return json({ error: 'Видеосвязь скоро будет подключена', code: 'not_configured' }, 503);
    const user = await getUser(bearer(req));
    if (!user?.id) return json({ error: 'Сначала войдите в кабинет.' }, 401);
    const body = await readJson(req);
    const lessonId = body.lesson_id;
    if (!lessonId) return json({ error: 'Не выбрано занятие.' }, 400);
    const lessons = await rest(`lessons?id=eq.${lessonId}&select=id,teacher_id,student_id,child_id,starts_at,duration_minutes,notes`);
    const lesson = lessons?.[0];
    if (!lesson) return json({ error: 'Занятие не найдено или недоступно.' }, 404);
    const profiles = await rest(`profiles?id=eq.${user.id}&select=id,role,full_name`);
    const profile = profiles?.[0] || {};
    let allowed = lesson.teacher_id === user.id || lesson.student_id === user.id;
    if (!allowed && lesson.student_id) {
      const links = await rest(`student_guardians?guardian_id=eq.${user.id}&student_id=eq.${lesson.student_id}&select=student_id`);
      allowed = Boolean(links?.length);
    }
    if (!allowed && (lesson.child_id || lesson.student_id)) {
      const kids = await rest(`family_children?parent_id=eq.${user.id}&select=id,linked_student_id,status`);
      allowed = (kids || []).some((child) => child.status === 'confirmed' && (child.id === lesson.child_id || (lesson.student_id && child.linked_student_id === lesson.student_id)));
    }
    if (!allowed) return json({ error: 'Войти на этот урок могут преподаватель, ученик и родитель.' }, 403);

    const start = new Date(lesson.starts_at).getTime();
    const end = start + (Number(lesson.duration_minutes) || 60) * 60000;
    const expMs = end + 30 * 60 * 1000;
    if (expMs <= Date.now()) return json({ error: 'Это занятие уже закончилось.' }, 400);
    const exp = Math.floor(expMs / 1000);
    const name = roomName(lesson.id);
    let created = await daily('rooms', {
      name,
      privacy: 'private',
      properties: { exp, enable_prejoin_ui: true, max_participants: 4, eject_at_room_exp: true },
    });
    if (!created.ok) {
      created = await daily(`rooms/${name}`, null, 'GET');
      if (!created.ok) return json({ error: 'Не удалось открыть комнату.' }, 502);
    }
    const tokenRes = await daily('meeting-tokens', {
      properties: {
        room_name: name,
        exp,
        is_owner: lesson.teacher_id === user.id,
        user_name: profile.full_name || 'Участник',
      },
    });
    if (!tokenRes.ok) return json({ error: tokenRes.data?.error || 'Не удалось выдать вход.' }, 502);
    return json({
      room: name,
      url: created.data.url,
      token: tokenRes.data.token,
    });
  } catch (error) {
    const status = error.code === 'not_configured' ? 503 : 400;
    return json({ error: error.message || 'Видеосвязь скоро будет подключена', code: error.code || 'error' }, status);
  }
}

export const config = { path: '/api/video/room', method: 'POST' };
