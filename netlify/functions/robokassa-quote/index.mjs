import { bearer, getUser, json, readJson, rest } from '../robokassa-init/supabase-rest.mjs';

export default async function handler(req) {
  if (req.method !== 'POST') return json({ error: 'Нужен POST.' }, 405);
  try {
    const user = await getUser(bearer(req));
    if (!user?.id) return json({ error: 'Сначала войдите в кабинет.' }, 401);
    const body = await readJson(req);
    const quote = await rest('rpc/ng_quote_package', {
      method: 'POST',
      body: {
        p_teacher_id: body.teacher_id,
        p_subject_id: body.subject_id || null,
        p_lessons: body.lessons_count == null ? null : Number(body.lessons_count),
        p_package_id: body.package_id || null,
      },
    });
    if (quote?.error) return json({ error: quote.error }, 400);
    return json(quote);
  } catch (error) {
    return json({ error: error.message || 'Не удалось посчитать стоимость.' }, 400);
  }
}

export const config = { path: '/api/robokassa/quote', method: 'POST' };
