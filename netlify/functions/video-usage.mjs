import { anonKey, bearer, getUser, json, supabaseUrl } from './robokassa-init/supabase-rest.mjs';

const FREE_MINUTES = 10000;
const cache = { key: '', at: 0, body: null };

function dailyKey() {
  return process.env.DAILY_API_KEY || (typeof Netlify !== 'undefined' && Netlify.env ? Netlify.env.get('DAILY_API_KEY') : '');
}

async function restAsUser(token, path) {
  const response = await fetch(`${supabaseUrl()}/rest/v1/${path}`, {
    headers: { apikey: anonKey(), authorization: `Bearer ${token}`, accept: 'application/json' },
  });
  if (!response.ok) return null;
  return response.json();
}

function monthWindow(now = new Date()) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  return {
    key: `${year}-${month}`,
    start: Math.floor(Date.UTC(year, month, 1) / 1000),
    end: Math.floor(Date.UTC(year, month + 1, 1) / 1000),
  };
}

async function usedMinutes(window) {
  const key = dailyKey();
  let startingAfter = '';
  let seconds = 0;
  for (let page = 0; page < 40; page += 1) {
    const query = new URLSearchParams({
      timeframe_start: String(window.start),
      timeframe_end: String(window.end),
      limit: '100',
    });
    if (startingAfter) query.set('starting_after', startingAfter);
    const response = await fetch(`https://api.daily.co/v1/meetings?${query}`, {
      headers: { authorization: `Bearer ${key}` },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data?.error || 'Не удалось прочитать историю звонков.');
    const rows = Array.isArray(data?.data) ? data.data : [];
    for (const meeting of rows) {
      for (const person of meeting.participants || []) seconds += Number(person.duration) || 0;
    }
    if (rows.length < 100) break;
    startingAfter = rows[rows.length - 1]?.id || '';
    if (!startingAfter) break;
  }
  return Math.round(seconds / 60);
}

export default async function handler(req) {
  if (req.method !== 'GET') return json({ error: 'Нужен GET.' }, 405);
  const token = bearer(req);
  const user = await getUser(token);
  if (!user?.id) return json({ error: 'Сначала войдите в кабинет.' }, 401);
  const profiles = await restAsUser(token, `profiles?id=eq.${user.id}&select=role`);
  if (profiles?.[0]?.role !== 'admin') return json({ error: 'Это видит только администратор.' }, 403);
  if (!dailyKey()) return json({ connected: false, used: null, free: FREE_MINUTES, remaining: null });
  const window = monthWindow();
  if (cache.key === window.key && cache.body && Date.now() - cache.at < 5 * 60 * 1000) return json(cache.body);
  try {
    const used = await usedMinutes(window);
    const remaining = Math.max(0, FREE_MINUTES - used);
    cache.key = window.key;
    cache.at = Date.now();
    cache.body = { connected: true, used, free: FREE_MINUTES, remaining };
    return json(cache.body);
  } catch (error) {
    return json({ error: error.message || 'Не удалось прочитать историю звонков.' }, 502);
  }
}

export const config = { path: '/api/video/usage', method: 'GET' };
