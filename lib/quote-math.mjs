import { createHash, timingSafeEqual } from 'node:crypto';

/** Стандартные пакеты школы. Свой пакет преподавателя может быть на любое число от 1 до 200. */
export const STANDARD_LESSON_COUNTS = [4, 8, 10, 12];

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

/**
 * Цена пакета = цена урока преподавателя × число занятий × (1 − скидка администратора / 100).
 * Сумму из браузера сюда не передают.
 */
export function lessonAmount(unitPrice, lessons, discountPercent = 0) {
  const unit = Number(unitPrice);
  const count = Number(lessons);
  const discount = Number(discountPercent) || 0;
  if (!Number.isFinite(unit) || unit < 0) throw new Error('Некорректная цена урока.');
  if (!Number.isInteger(count) || count < 1 || count > 200) throw new Error('Некорректное число занятий.');
  if (!(discount >= 0 && discount < 100)) throw new Error('Некорректная скидка.');
  return {
    unitPrice: roundMoney(unit),
    lessons: count,
    discountPercent: discount,
    amount: roundMoney(unit * count * (1 - discount / 100)),
  };
}

export function formatOutSum(amount) {
  return roundMoney(amount).toFixed(2);
}

export function amountFromQuote(quote) {
  const amount = Number(quote?.amount);
  const lessons = Number(quote?.lessons);
  if (!Number.isFinite(amount) || amount < 0 || !Number.isInteger(lessons)) {
    throw new Error('Сервер не смог посчитать стоимость.');
  }
  return { amount: roundMoney(amount), lessons, unitPrice: roundMoney(quote.unit_price), discountPercent: Number(quote.discount_percent) || 0 };
}

export function shpTail(shp = {}) {
  return Object.keys(shp)
    .filter((key) => key.startsWith('Shp_'))
    .sort()
    .map((key) => `${key}=${shp[key]}`);
}

export function digest(value, algorithm = 'md5') {
  const allowed = { md5: 'md5', sha256: 'sha256', sha512: 'sha512' };
  const name = allowed[String(algorithm || 'md5').toLowerCase()] || 'md5';
  return createHash(name).update(String(value), 'utf8').digest('hex');
}

export function paymentSignature({ login, outSum, invId, password1, shp, algorithm }) {
  return digest([login, outSum, invId, password1, ...shpTail(shp)].join(':'), algorithm);
}

export function resultSignature({ outSum, invId, password2, shp, algorithm }) {
  return digest([outSum, invId, password2, ...shpTail(shp)].join(':'), algorithm);
}

export function signaturesMatch(left, right) {
  const a = Buffer.from(String(left || '').toLowerCase(), 'utf8');
  const b = Buffer.from(String(right || '').toLowerCase(), 'utf8');
  if (!a.length || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
