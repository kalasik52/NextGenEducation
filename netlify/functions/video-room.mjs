import { bearer, getUser, json, readJson } from './robokassa-init/supabase-rest.mjs';
import { agoraReady, lessonChannel, restAsUser, rtcToken } from './agora-call.mjs';

export default async function handler(req) {
  if (req.method !== 'POST') return json({ error: 'Нужен POST.' }, 405);
  try {
    if (!agoraReady()) return json({ error: 'Видеосвязь скоро будет подключена', code: 'not_configured' }, 503);
    const token = bearer(req);
    const user = await getUser(token);
    if (!user?.id) return json({ error: 'Сначала войдите в кабинет.' }, 401);
    const body = await readJson(req);
    const lessonId = String(body.lesson_id || '');
    if (!/^[0-9a-f-]{36}$/i.test(lessonId)) return json({ error: 'Не выбрано занятие.' }, 400);
    const lessons = await restAsUser(token, `lessons?id=eq.${lessonId}&select=id,teacher_id,starts_at,duration_minutes`);
    const lesson = Array.isArray(lessons.data) ? lessons.data[0] : null;
    if (!lessons.ok || !lesson) return json({ error: 'Занятие не найдено или недоступно.' }, lessons.status === 401 ? 401 : 404);

    const start = new Date(lesson.starts_at).getTime();
    const end = start + (Number(lesson.duration_minutes) || 60) * 60000;
    const expMs = end + 30 * 60 * 1000;
    if (!Number.isFinite(start) || Date.now() < start - 15 * 60 * 1000) return json({ error: 'Войти можно за 15 минут до начала урока.' }, 400);
    if (Date.now() > expMs) return json({ error: 'Это занятие уже закончилось.' }, 400);
    const ttl = Math.floor((expMs - Date.now()) / 1000);
    const channel = lessonChannel(lesson.id);
    return json(rtcToken(channel, user.id, ttl));
  } catch (error) {
    const status = error.code === 'not_configured' ? 503 : 400;
    return json({ error: error.message || 'Видеосвязь скоро будет подключена', code: error.code || 'error' }, status);
  }
}

export const config = { path: '/api/video/room', method: 'POST' };
