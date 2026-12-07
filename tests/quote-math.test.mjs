import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STANDARD_LESSON_COUNTS,
  amountFromQuote,
  digest,
  formatOutSum,
  lessonAmount,
  paymentSignature,
  resultSignature,
  signaturesMatch,
} from '../lib/quote-math.mjs';

test('стандартные пакеты включают 4, 8, 10 и 12', () => {
  assert.deepEqual(STANDARD_LESSON_COUNTS, [4, 8, 10, 12]);
});

test('цена пакета считается только из цены урока, числа и скидки', () => {
  assert.equal(lessonAmount(1500, 4, 0).amount, 6000);
  assert.equal(lessonAmount(1500, 8, 0).amount, 12000);
  assert.equal(lessonAmount(1500, 10, 0).amount, 15000);
  assert.equal(lessonAmount(1500, 12, 10).amount, 16200);
  assert.equal(lessonAmount(1000, 7, 0).amount, 7000);
});

test('сумма заказа берётся из расчёта сервера, а не из присланной цифры', () => {
  const quote = { amount: 15000, lessons: 10, unit_price: 1500, discount_percent: 0, clientAmount: 1 };
  assert.deepEqual(amountFromQuote(quote), { amount: 15000, lessons: 10, unitPrice: 1500, discountPercent: 0 });
  assert.throws(() => amountFromQuote({ amount: 'бесплатно', lessons: 10 }));
});

test('подпись Robokassa собирается в нужном порядке и сверяется без учёта регистра', () => {
  assert.equal(digest('abc', 'md5'), '900150983cd24fb0d6963f7d28e17f72');
  const payment = paymentSignature({
    login: 'demo',
    outSum: '15000.00',
    invId: '15',
    password1: 'pass1',
    shp: { Shp_order: 'abc' },
  });
  assert.equal(payment, digest('demo:15000.00:15:pass1:Shp_order=abc', 'md5'));
  const result = resultSignature({ outSum: '15000.00', invId: '15', password2: 'pass2', shp: { Shp_order: 'abc' } });
  assert.equal(result, digest('15000.00:15:pass2:Shp_order=abc', 'md5'));
  assert.equal(signaturesMatch(result, result.toUpperCase()), true);
  assert.equal(signaturesMatch(result, 'nope'), false);
  assert.equal(formatOutSum(15000), '15000.00');
});
