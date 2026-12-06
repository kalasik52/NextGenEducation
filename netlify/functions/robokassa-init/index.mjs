import { assertPackageAudience, loadPackage, resolveBuyer } from './audience.mjs';
import { amountFromQuote, formatOutSum, paymentSignature } from './quote-math.mjs';
import { bearer, env, getUser, hashAlgorithm, json, paymentsEnabled, readJson, rest, testMode } from './supabase-rest.mjs';

export default async function handler(req) {
  if (req.method !== 'POST') return json({ error: 'Нужен POST.' }, 405);
  try {
    if (!paymentsEnabled()) {
      return json({ error: 'Оплата ещё не включена. Идут технические работы.' }, 503);
    }
    const mode = testMode();
    if (!mode) return json({ error: 'Укажите ROBOKASSA_IS_TEST: 1 для проверки или 0 для боевых платежей.' }, 503);
    const login = env('ROBOKASSA_MERCHANT_LOGIN');
    const password1 = env('ROBOKASSA_PASSWORD1');
    if (!login || !password1 || !env('SUPABASE_SERVICE_ROLE_KEY')) {
      return json({ error: 'Платёж не настроен: не хватает секретов на сервере.' }, 503);
    }

    const user = await getUser(bearer(req));
    if (!user?.id) return json({ error: 'Сначала войдите в кабинет.' }, 401);
    const body = await readJson(req);
    if (body.offer_accepted !== true) return json({ error: 'Нужно принять договор-оферту.' }, 400);

    const teacherId = String(body.teacher_id || '');
    const subjectId = body.subject_id || null;
    const packageId = body.package_id || null;
    if (!teacherId) return json({ error: 'Выберите преподавателя.' }, 400);

    const buyer = await resolveBuyer(user.id, { studentId: body.student_id || null, childId: body.child_id || null });
    const pkg = await loadPackage(packageId);
    assertPackageAudience(pkg, buyer, teacherId);

    const quote = await rest('rpc/ng_quote_package', {
      method: 'POST',
      body: {
        p_teacher_id: teacherId,
        p_subject_id: pkg?.subject_id || subjectId,
        p_lessons: pkg ? pkg.lessons_count : Number(body.lessons_count),
        p_package_id: packageId,
      },
    });
    if (quote?.error) return json({ error: quote.error }, 400);
    const priced = amountFromQuote(quote);
    const snapshot = {
      unit_price_rub: priced.unitPrice,
      lessons: priced.lessons,
      discount_percent: priced.discountPercent,
      amount: priced.amount,
      teacher_id: teacherId,
      subject_id: quote.subject_id || null,
      package_id: packageId,
      formula: 'цена урока × число занятий × (1 − скидка / 100)',
      quoted_at: new Date().toISOString(),
    };

    const orders = await rest('ng_payment_orders', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        product_name: quote.title || `${priced.lessons} занятий`,
        product_type: packageId ? 'teacher_package' : 'standard_package',
        buyer_id: user.id,
        student_id: buyer.studentId,
        child_id: buyer.childId,
        lessons_count: priced.lessons,
        amount_rub: priced.amount,
        unit_price_rub: priced.unitPrice,
        package_discount_percent: priced.discountPercent,
        package_id: packageId,
        price_snapshot: snapshot,
        payment_method: 'robokassa',
        status: 'pending',
        subject_id: quote.subject_id || null,
        teacher_id: teacherId,
      },
    });
    const order = Array.isArray(orders) ? orders[0] : orders;
    const outSum = formatOutSum(order.amount_rub);
    const shp = { Shp_order: order.id };
    const signature = paymentSignature({
      login,
      outSum,
      invId: order.invoice_id,
      password1,
      shp,
      algorithm: hashAlgorithm(),
    });
    const link = new URL('https://auth.robokassa.ru/Merchant/Index.aspx');
    link.searchParams.set('MerchantLogin', login);
    link.searchParams.set('OutSum', outSum);
    link.searchParams.set('InvId', String(order.invoice_id));
    link.searchParams.set('Description', `NG Education: ${priced.lessons} занятий`.slice(0, 100));
    link.searchParams.set('SignatureValue', signature);
    link.searchParams.set('Culture', 'ru');
    link.searchParams.set('Encoding', 'utf-8');
    link.searchParams.set('Shp_order', order.id);
    if (mode === '1') link.searchParams.set('IsTest', '1');
    const origin = new URL(req.url).origin;
    link.searchParams.set('SuccessURL', `${origin}/payment-success.html`);
    link.searchParams.set('FailURL', `${origin}/payment-fail.html`);
    return json({
      payment_url: link.toString(),
      invoice_id: order.invoice_id,
      amount_rub: Number(order.amount_rub),
      out_sum: outSum,
      lessons: priced.lessons,
      title: quote.title,
    });
  } catch (error) {
    return json({ error: error.message || 'Не удалось подготовить оплату.' }, 400);
  }
}

export const config = { path: '/api/robokassa/init', method: 'POST' };
