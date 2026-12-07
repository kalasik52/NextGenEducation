const PUBLIC_URL = 'https://baebdilvahoqozaqwbxu.supabase.co';
const PUBLIC_ANON = 'sb_publishable_-k73a2Y2aK1Zg0_SuorOsw_YU0zqa23';

export function env(name) {
  const fromNetlify = typeof Netlify !== 'undefined' && Netlify.env ? Netlify.env.get(name) : '';
  return fromNetlify || process.env[name] || '';
}

export function supabaseUrl() {
  return env('SUPABASE_URL') || PUBLIC_URL;
}

export function anonKey() {
  return env('SUPABASE_ANON_KEY') || PUBLIC_ANON;
}

export function serviceKey() {
  return env('SUPABASE_SERVICE_ROLE_KEY');
}

export function hashAlgorithm() {
  return (env('ROBOKASSA_HASH') || 'md5').toLowerCase();
}

export function paymentsEnabled() {
  return env('PAYMENTS_ENABLED').trim().toLowerCase() === 'true';
}

export function testMode() {
  const raw = env('ROBOKASSA_IS_TEST').trim().toLowerCase();
  if (['1', 'true', 'yes', 'test'].includes(raw)) return '1';
  if (['0', 'false', 'no', 'live'].includes(raw)) return '0';
  return '';
}

export async function readJson(req) {
  const text = await req.text();
  if (!text) return {};
  return JSON.parse(text);
}

export async function readParams(req) {
  const params = new Map();
  const url = new URL(req.url);
  for (const [key, value] of url.searchParams) params.set(key, value);
  if (req.method === 'POST') {
    const text = await req.text();
    const type = req.headers.get('content-type') || '';
    if (type.includes('application/json')) {
      const json = JSON.parse(text || '{}');
      for (const [key, value] of Object.entries(json)) params.set(key, value == null ? '' : String(value));
    } else {
      const form = new URLSearchParams(text);
      for (const [key, value] of form) params.set(key, value);
    }
  }
  return params;
}

function headers(key, prefer) {
  return {
    apikey: key,
    authorization: `Bearer ${key}`,
    'content-type': 'application/json',
    ...(prefer ? { prefer } : {}),
  };
}

export async function getUser(token) {
  const response = await fetch(`${supabaseUrl()}/auth/v1/user`, {
    headers: { apikey: anonKey(), authorization: `Bearer ${token}` },
  });
  if (!response.ok) return null;
  return response.json();
}

export function bearer(req) {
  const header = req.headers.get('authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1] : '';
}

export async function rest(path, { method = 'GET', body, prefer } = {}) {
  const key = serviceKey();
  if (!key) throw new Error('Не задан SUPABASE_SERVICE_ROLE_KEY.');
  const response = await fetch(`${supabaseUrl()}/rest/v1/${path}`, {
    method,
    headers: headers(key, prefer),
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const message = data?.message || data?.error || text || 'Ошибка базы.';
    throw new Error(message);
  }
  return data;
}

export function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}
