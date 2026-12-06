import { anonKey, bearer, getUser, json, readJson, supabaseUrl } from './robokassa-init/supabase-rest.mjs';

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

async function restAsUser(token, path, { method = 'GET', body } = {}) {
  const response = await fetch(`${supabaseUrl()}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: anonKey(),
      authorization: `Bearer ${token}`,
      accept: 'application/json',
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) return null;
  return response.json();
}

function compact(id) {
  return String(id || '').replace(/-/g, '').toLowerCase();
}

function hyphenate(raw) {
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}-${raw.slice(20)}`;
}

function pairRoom(a, b) {
  const [x, y] = [compact(a), compact(b)].sort();
  return `ngp${x}${y}`;
}

function peopleOf(info) {
  const raw = info?.participants || info?.data || [];
  const list = Array.isArray(raw) ? raw : Object.values(raw || {});
  return list.map((person) => ({
    user_id: person.user_id || person.userId || '',
    user_name: person.user_name || person.userName || '',
  }));
}

function roomProperties(exp) {
  return {
    exp,
    enable_prejoin_ui: false,
    enable_screenshare: true,
    enable_chat: true,
    max_participants: 2,
    eject_at_room_exp: true,
  };
}

async function ownProfile(token, userId) {
  const profiles = await restAsUser(token, `profiles?id=eq.${userId}&select=id,role,full_name`);
  return Array.isArray(profiles) ? profiles[0] : null;
}

async function visiblePeople(token) {
  const rows = await restAsUser(token, 'rpc/get_visible_profiles', { method: 'POST', body: {} });
  return Array.isArray(rows) ? rows : [];
}

async function ensureRoom(name, exp) {
  const properties = roomProperties(exp);
  let room = await daily('rooms', { name, privacy: 'private', properties });
  if (!room.ok) room = await daily(`rooms/${name}`, { privacy: 'private', properties }, 'POST');
  if (!room.ok || !room.data?.url) {
    room = await daily(`rooms/${name}`, null, 'GET');
    if (room.ok) await daily(`rooms/${name}`, { properties }, 'POST');
  }
  return room;
}

async function meetingToken(name, exp, user, profile, owner) {
  return daily('meeting-tokens', {
    properties: {
      room_name: name,
      exp,
      is_owner: owner,
      user_id: user.id,
      user_name: profile.full_name || 'Участник',
      enable_screenshare: true,
    },
  });
}

async function presenceRooms() {
  const presence = await daily('presence', null, 'GET');
  return presence.ok && presence.data && typeof presence.data === 'object' ? presence.data : {};
}

export default async function handler(req) {
  try {
    if (!dailyKey()) return json({ error: 'Видеосвязь скоро будет подключена', code: 'not_configured' }, 503);
    const token = bearer(req);
    const user = await getUser(token);
    if (!user?.id) return json({ error: 'Сначала войдите в кабинет.' }, 401);
    const me = await ownProfile(token, user.id);
    if (!me) return json({ error: 'Профиль не найден.' }, 401);

    if (req.method === 'GET') {
      const rooms = await presenceRooms();
      const mine = compact(user.id);
      const incoming = [];
      for (const [room, info] of Object.entries(rooms)) {
        if (!room.startsWith('ngp') || room.length !== 67) continue;
        const left = room.slice(3, 35);
        const right = room.slice(35);
        if (left !== mine && right !== mine) continue;
        const people = peopleOf(info);
        const others = people.filter((person) => compact(person.user_id) && compact(person.user_id) !== mine);
        if (!others.length) continue;
        const otherCompact = left === mine ? right : left;
        const other = others.find((person) => compact(person.user_id) === otherCompact) || others[0];
        incoming.push({
          peer_id: hyphenate(otherCompact),
          name: other.user_name || 'Звонок',
        });
      }
      return json({ incoming });
    }

    if (req.method !== 'POST') return json({ error: 'Нужен POST.' }, 405);
    const body = await readJson(req);
    const peerId = String(body.peer_id || '');
    if (!/^[0-9a-f-]{36}$/i.test(peerId) || peerId === user.id) return json({ error: 'Выберите, кому звоните.' }, 400);

    const exp = Math.floor(Date.now() / 1000) + 2 * 60 * 60;
    const name = pairRoom(user.id, peerId);
    let owner = false;
    let peerName = 'Собеседник';

    if (me.role === 'student') {
      const rooms = await presenceRooms();
      const waiting = peopleOf(rooms[name]).some((person) => compact(person.user_id) === compact(peerId));
      if (!waiting) return json({ error: 'Войти можно, когда вам уже звонят. Ученик сам звонок не начинает.' }, 403);
      peerName = peopleOf(rooms[name]).find((person) => compact(person.user_id) === compact(peerId))?.user_name || 'Звонок';
    } else if (me.role === 'parent') {
      const kids = await restAsUser(token, `family_children?parent_id=eq.${user.id}&linked_student_id=eq.${peerId}&status=eq.confirmed&select=id,full_name,linked_student_id`);
      const child = Array.isArray(kids) ? kids[0] : null;
      if (!child) return json({ error: 'Позвонить можно только своему ребёнку, у которого уже есть кабинет.' }, 403);
      peerName = child.full_name || 'Ребёнок';
      owner = true;
    } else if (me.role === 'teacher' || me.role === 'admin') {
      const people = await visiblePeople(token);
      const peer = people.find((person) => person.id === peerId);
      if (!peer || !['teacher', 'admin', 'student'].includes(peer.role)) {
        return json({ error: 'Этому человеку нельзя позвонить из кабинета.' }, 403);
      }
      peerName = peer.full_name || (peer.role === 'student' ? 'Ученик' : 'Коллега');
      owner = true;
    } else {
      return json({ error: 'Звонок из кабинета для этой роли недоступен.' }, 403);
    }

    if (me.role !== 'student') {
      const room = await ensureRoom(name, exp);
      if (!room.data?.url) return json({ error: 'Не удалось открыть комнату.' }, 502);
    } else {
      const room = await daily(`rooms/${name}`, null, 'GET');
      if (!room.ok || !room.data?.url) return json({ error: 'Звонок уже закончился. Дождитесь нового.' }, 404);
    }

    const ready = await daily(`rooms/${name}`, null, 'GET');
    if (!ready.data?.url) return json({ error: 'Не удалось открыть комнату.' }, 502);
    const tokenRes = await meetingToken(name, exp, user, me, owner);
    if (!tokenRes.ok) return json({ error: tokenRes.data?.error || 'Не удалось выдать вход.' }, 502);
    return json({ room: name, url: ready.data.url, token: tokenRes.data.token, peer_name: peerName });
  } catch (error) {
    const status = error.code === 'not_configured' ? 503 : 400;
    return json({ error: error.message || 'Видеосвязь скоро будет подключена', code: error.code || 'error' }, status);
  }
}

export const config = { path: '/api/video/practice' };
