import { bearer, getUser, json, readJson } from './robokassa-init/supabase-rest.mjs';
import { agoraReady, pairChannel, restAsUser, ringFrom, ringsFor, rtcToken, saveRing } from './agora-call.mjs';

const PRACTICE_TTL = 2 * 60 * 60;

async function ownProfile(token, userId) {
  const profiles = await restAsUser(token, `profiles?id=eq.${userId}&select=id,role,full_name`);
  return Array.isArray(profiles.data) ? profiles.data[0] : null;
}

async function visiblePeople(token) {
  const rows = await restAsUser(token, 'rpc/get_visible_profiles', { method: 'POST', body: {} });
  return Array.isArray(rows.data) ? rows.data : [];
}

export default async function handler(req) {
  try {
    if (!agoraReady()) return json({ error: 'Видеосвязь скоро будет подключена', code: 'not_configured' }, 503);
    const token = bearer(req);
    const user = await getUser(token);
    if (!user?.id) return json({ error: 'Сначала войдите в кабинет.' }, 401);
    const me = await ownProfile(token, user.id);
    if (!me) return json({ error: 'Профиль не найден.' }, 401);

    if (req.method === 'GET') {
      const rows = await ringsFor(token, user.id);
      if (!rows.ok) return json({ error: 'Список звонков не открылся. В базе ещё нет таблицы звонков.' }, 503);
      const incoming = (Array.isArray(rows.data) ? rows.data : []).map((row) => ({
        peer_id: row.caller_id,
        name: row.caller_name || 'Звонок',
      }));
      return json({ incoming });
    }

    if (req.method !== 'POST') return json({ error: 'Нужен POST.' }, 405);
    const body = await readJson(req);
    const peerId = String(body.peer_id || '');
    if (!/^[0-9a-f-]{36}$/i.test(peerId) || peerId === user.id) return json({ error: 'Выберите, кому звоните.' }, 400);

    let peerName = 'Собеседник';
    if (me.role === 'student') {
      const waiting = await ringFrom(token, peerId, user.id);
      if (!waiting.ok) return json({ error: 'Список звонков не открылся. В базе ещё нет таблицы звонков.' }, 503);
      if (!Array.isArray(waiting.data) || !waiting.data.length) {
        return json({ error: 'Войти можно, когда вам уже звонят. Ученик сам звонок не начинает.' }, 403);
      }
    } else if (me.role === 'parent') {
      const kids = await restAsUser(token, `family_children?parent_id=eq.${user.id}&linked_student_id=eq.${peerId}&status=eq.confirmed&select=id,full_name,linked_student_id`);
      const child = Array.isArray(kids.data) ? kids.data[0] : null;
      if (!child) return json({ error: 'Позвонить можно только своему ребёнку, у которого уже есть кабинет.' }, 403);
      peerName = child.full_name || 'Ребёнок';
    } else if (me.role === 'teacher' || me.role === 'admin') {
      const people = await visiblePeople(token);
      const peer = people.find((person) => person.id === peerId);
      if (!peer || !['teacher', 'admin', 'student'].includes(peer.role)) {
        return json({ error: 'Этому человеку нельзя позвонить из кабинета.' }, 403);
      }
      peerName = peer.full_name || (peer.role === 'student' ? 'Ученик' : 'Коллега');
    } else {
      return json({ error: 'Звонок из кабинета для этой роли недоступен.' }, 403);
    }

    if (me.role !== 'student') {
      const saved = await saveRing(token, user.id, peerId, me.full_name || 'Звонок', PRACTICE_TTL);
      if (!saved.ok) return json({ error: 'Не удалось позвать второго человека. В базе ещё нет таблицы звонков.' }, 503);
    }

    const channel = pairChannel(user.id, peerId);
    return json({ ...rtcToken(channel, user.id, PRACTICE_TTL), peer_name: peerName });
  } catch (error) {
    const status = error.code === 'not_configured' ? 503 : 400;
    return json({ error: error.message || 'Видеосвязь скоро будет подключена', code: error.code || 'error' }, status);
  }
}

export const config = { path: '/api/video/practice' };
