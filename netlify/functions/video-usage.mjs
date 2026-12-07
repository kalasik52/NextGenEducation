import { bearer, getUser, json } from './robokassa-init/supabase-rest.mjs';
import { agoraReady, restAsUser } from './agora-call.mjs';

const FREE_MINUTES = 10000;

export default async function handler(req) {
  if (req.method !== 'GET') return json({ error: 'Нужен GET.' }, 405);
  const token = bearer(req);
  const user = await getUser(token);
  if (!user?.id) return json({ error: 'Сначала войдите в кабинет.' }, 401);
  const profiles = await restAsUser(token, `profiles?id=eq.${user.id}&select=role`);
  if (!profiles.ok) return json({ error: 'Профиль не открылся.' }, profiles.status || 401);
  if (profiles.data?.[0]?.role !== 'admin') return json({ error: 'Это видит только администратор.' }, 403);
  if (!agoraReady()) return json({ connected: false, managed: 'agora', used: null, free: FREE_MINUTES, remaining: null });
  return json({
    connected: true,
    managed: 'agora',
    used: null,
    free: FREE_MINUTES,
    remaining: null,
    note: 'Минуты считает Agora: 10 000 бесплатных в месяц. Точную цифру смотрите в кабинете Agora.',
  });
}

export const config = { path: '/api/video/usage', method: 'GET' };
