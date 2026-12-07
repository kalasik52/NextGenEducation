import { resultSignature, signaturesMatch } from '../robokassa-init/quote-math.mjs';
import { env, hashAlgorithm, readParams, rest } from '../robokassa-init/supabase-rest.mjs';

function text(body, status = 200) {
  return new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

export default async function handler(req) {
  if (!['GET', 'POST'].includes(req.method)) return text('method', 405);
  try {
    const password2 = env('ROBOKASSA_PASSWORD2');
    if (!password2 || !env('SUPABASE_SERVICE_ROLE_KEY')) return text('not configured', 503);
    const params = await readParams(req);
    const outSum = params.get('OutSum') || '';
    const invId = params.get('InvId') || '';
    const signature = params.get('SignatureValue') || '';
    const shp = {};
    for (const [key, value] of params) if (key.startsWith('Shp_')) shp[key] = value;
    const expected = resultSignature({ outSum, invId, password2, shp, algorithm: hashAlgorithm() });
    if (!signaturesMatch(expected, signature)) return text('bad sign', 400);
    const raw = await rest('rpc/ng_finalize_robokassa_payment', {
      method: 'POST',
      body: { p_invoice_id: Number(invId), p_amount: Number(outSum) },
    });
    const result = String(raw || '').replace(/^"|"$/g, '');
    if (result === 'credited' || result === 'already') return text(`OK${invId}`);
    return text(result || 'error', 400);
  } catch (error) {
    return text(error.message || 'error', 500);
  }
}

export const config = { path: '/api/robokassa/result', method: ['GET', 'POST'] };
